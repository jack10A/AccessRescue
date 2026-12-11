import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { derive, initialState, validate } from './sim/engine.js';
import { HAZARDS, HORIZON } from './sim/hazards.js';
import { cue, setAmbient, speak, stopSpeaking } from './services/feedback.js';

// ---- preferences (localStorage, applied to <html>) -------------------------------------------------------------
const PREFS_KEY = 'accessrescue-prefs';
const systemReduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const DEFAULT_PREFS = {
  theme: 'dark', contrast: false, textScale: 1, reduceMotion: !!systemReduce, calm: false, easy: false,
  sound: false, ambient: false, volume: 0.5, captions: true, haptics: false, readAloud: false, speechRate: 1, speechVolume: 1,
};

function loadPrefs() {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; } catch { return DEFAULT_PREFS; }
}

const PrefsCtx = createContext(null);
export function PrefsProvider({ children }) {
  const [prefs, setPrefs] = useState(loadPrefs);
  useEffect(() => {
    const d = document.documentElement;
    d.dataset.theme = prefs.theme;
    d.dataset.contrast = prefs.contrast ? 'high' : 'normal';
    d.dataset.motion = prefs.reduceMotion || prefs.calm ? 'reduce' : 'full';
    d.dataset.calm = prefs.calm ? 'on' : 'off';
    d.dataset.easy = prefs.easy ? 'on' : 'off';
    d.style.fontSize = `${Math.round(prefs.textScale * 100)}%`;
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* storage blocked: preferences last for this visit */ }
    if (!prefs.sound) setAmbient([], prefs);
  }, [prefs]);
  const set = useCallback((patch) => setPrefs((p) => ({ ...p, ...patch })), []);
  const reset = useCallback(() => setPrefs({ ...DEFAULT_PREFS }), []);
  const value = useMemo(() => ({ prefs, set, reset }), [prefs, set, reset]);
  return <PrefsCtx.Provider value={value}>{children}</PrefsCtx.Provider>;
}
export const usePrefs = () => useContext(PrefsCtx);

// ---- announcements (aria-live + toasts) -------------------------------------------------------------------------
const AnnounceCtx = createContext(() => {});
export function AnnounceProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [live, setLive] = useState('');
  const { prefs } = usePrefs();
  const announce = useCallback((text, kind = 'info', { speakIt = false } = {}) => {
    const id = Math.random().toString(36).slice(2);
    setLive(text);
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'warn' ? 7000 : 4000);
    if (speakIt && prefs.readAloud) speak(text, { rate: prefs.speechRate, volume: prefs.speechVolume });
  }, [prefs.readAloud, prefs.speechRate, prefs.speechVolume]);
  return (
    <AnnounceCtx.Provider value={announce}>
      {children}
      <div className="sr-only" aria-live="polite" role="status">{live}</div>
      <div className="toast-zone" aria-hidden="true">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind === 'warn' ? 'warn' : ''}`}>{t.text}</div>)}
      </div>
    </AnnounceCtx.Provider>
  );
}
export const useAnnounce = () => useContext(AnnounceCtx);

// ---- filters (sessionStorage) -----------------------------------------------------------------------------------
const FILTER_KEY = 'accessrescue-filters';
const DEFAULT_FILTERS = { year: 2023, state: 'All', age: 'All', income: 'All', month: 12 };
const FiltersCtx = createContext(null);
export function FiltersProvider({ children }) {
  const [filters, setFilters] = useState(() => {
    try { return { ...DEFAULT_FILTERS, ...JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}') }; } catch { return DEFAULT_FILTERS; }
  });
  useEffect(() => { try { sessionStorage.setItem(FILTER_KEY, JSON.stringify(filters)); } catch { /* ignore */ } }, [filters]);
  const set = useCallback((patch) => setFilters((f) => ({ ...f, ...patch })), []);
  const value = useMemo(() => ({ filters, set }), [filters, set]);
  return <FiltersCtx.Provider value={value}>{children}</FiltersCtx.Provider>;
}
export const useFilters = () => useContext(FiltersCtx);

// ---- simulation (sessionStorage, versioned) ---------------------------------------------------------------------
const SIM_KEY = 'accessrescue-sim';

function reducer(state, a) {
  switch (a.type) {
    case 'toggleHazard': {
      const on = state.hazards.includes(a.id);
      return { ...state, hazards: on ? state.hazards.filter((h) => h !== a.id) : [...state.hazards, a.id] };
    }
    case 'setHazards': return { ...state, hazards: a.ids };
    case 'hour': return { ...state, hour: Math.min(HORIZON, Math.max(0, a.hour)) };
    case 'speed': return { ...state, speed: a.speed };
    case 'sky': return { ...state, sky: a.sky };
    case 'select': return { ...state, selected: a.id };
    case 'event': return { ...state, seq: state.seq + 1, events: [...state.events, { ...a.event, id: state.seq + 1, hour: a.event.hour ?? state.hour }] };
    case 'removeEvent': return { ...state, events: state.events.filter((e) => e.id !== a.id) };
    case 'config': return { ...state, config: { ...state.config, ...a.patch, battery: { ...state.config.battery, ...(a.patch.battery || {}) } } };
    case 'replace': return validate(a.state) || initialState();
    case 'reset': return initialState();
    default: return state;
  }
}

function loadSim() {
  try { return validate(JSON.parse(sessionStorage.getItem(SIM_KEY) || 'null')) || initialState(); } catch { return initialState(); }
}

const SimCtx = createContext(null);
const HOUR_MS = 1200;   // one simulated hour per 1.2 s at speed 1

export function SimProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadSim);
  const [playing, setPlayingState] = useState(false);   // never persisted: a reload never starts an unseen simulation
  const { prefs } = usePrefs();
  const stateRef = useRef(state);
  stateRef.current = state;
  // The clock loop must stop the instant pause() or reset() is called, not at the next render. Otherwise a
  // frame that was already queued runs after a jump (a tour chapter, Reset) and overwrites the new hour with
  // one computed from the old hour.
  const playingRef = useRef(false);
  const setPlaying = useCallback((v) => { playingRef.current = v; setPlayingState(v); }, []);

  useEffect(() => { try { sessionStorage.setItem(SIM_KEY, JSON.stringify(state)); } catch { /* ignore */ } }, [state]);

  useEffect(() => {
    if (!playing) return undefined;
    let raf;
    let last = performance.now();
    const tick = (now) => {
      if (!playingRef.current) return;
      // Re-render about 12 times a second, not 60: every page derives from this state.
      if (now - last < 80) { raf = requestAnimationFrame(tick); return; }
      const dt = Math.min(250, now - last);
      last = now;
      const s = stateRef.current;
      const next = s.hour + (dt / HOUR_MS) * s.speed;
      if (next >= HORIZON) { dispatch({ type: 'hour', hour: HORIZON }); setPlaying(false); return; }
      dispatch({ type: 'hour', hour: next });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, setPlaying]);

  const d = useMemo(() => derive(state), [state]);

  // ambient weather sound follows the scene
  useEffect(() => {
    const kinds = [];
    if (state.hazards.includes('flood')) kinds.push('rain');
    if (state.hazards.includes('winter') || state.hazards.includes('wildfire')) kinds.push('wind');
    setAmbient(kinds, prefs);
  }, [state.hazards, prefs]);

  // sound cue when the grid fails or returns
  const prevGrid = useRef(d.gridAll);
  useEffect(() => {
    if (prevGrid.current && !d.gridAll) cue('shutdown', prefs);
    prevGrid.current = d.gridAll;
  }, [d.gridAll, prefs]);

  const api = useMemo(() => ({
    toggleHazard: (id) => dispatch({ type: 'toggleHazard', id }),
    setHazards: (ids) => dispatch({ type: 'setHazards', ids }),
    setHour: (hour) => dispatch({ type: 'hour', hour }),
    step: (dh) => dispatch({ type: 'hour', hour: stateRef.current.hour + dh }),
    setSpeed: (speed) => dispatch({ type: 'speed', speed }),
    setSky: (sky) => dispatch({ type: 'sky', sky }),
    select: (id) => dispatch({ type: 'select', id }),
    addEvent: (event) => dispatch({ type: 'event', event }),
    removeEvent: (id) => dispatch({ type: 'removeEvent', id }),
    config: (patch) => dispatch({ type: 'config', patch }),
    replace: (s) => dispatch({ type: 'replace', state: s }),
    reset: () => { setPlaying(false); stopSpeaking(); dispatch({ type: 'reset' }); },
    play: () => { if (stateRef.current.hour >= HORIZON) dispatch({ type: 'hour', hour: 0 }); setPlaying(true); },
    pause: () => setPlaying(false),
    snapshot: () => JSON.parse(JSON.stringify(stateRef.current)),
  }), []);

  const value = useMemo(() => ({ state, d, playing, ...api }), [state, d, playing, api]);
  return <SimCtx.Provider value={value}>{children}</SimCtx.Provider>;
}
export const useSim = () => useContext(SimCtx);

export function scenarioLabel(hazards) {
  if (!hazards.length) return 'Calm day';
  return hazards.map((h) => HAZARDS[h].short).join(' + ');
}
