import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, List, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { usePrefs, useSim } from './store.jsx';
import { onSpeaking, speak, stopSpeaking, support } from './services/feedback.js';
import { I } from './components/ui.jsx';

// Chapters are data: where to go, what to set in the shared simulation, and what to say.
export const CHAPTERS = [
  { title: 'Welcome to AccessRescue', route: ['overview'], set: { hazards: [], hour: 0, sky: 'day', events: [] },
    say: 'AccessRescue turns two official datasets into disability-inclusive emergency planning. The CDC Behavioral Risk Factor Surveillance System tells us how many adults report a disability, state by state. HHS emPOWER counts Medicare beneficiaries who rely on electricity-dependent medical equipment. Above the numbers sits a fictional living city where we can practise.' },
  { title: 'Meet the residents', route: ['disability'], set: { hazards: [], hour: 0, sky: 'day', selected: 'maya' },
    say: 'These are fictional residents. Six represent the six BRFSS difficulty questions: mobility, vision, hearing, cognition, self-care and independent living. Four more show needs the survey does not ask about separately, such as powered medical equipment. Each has their own home, preferences and strengths. Select a person to enter their world.' },
  { title: 'Disaster strikes: a power outage', route: ['overview'], set: { hazards: ['outage'], hour: 1.5, sky: 'night', events: [] }, play: true,
    say: 'A power outage begins. Watch the windows and streetlights go dark. Elevators stop, so Maya, Elena and Walter cannot leave their upper floors without help. Device batteries begin to fall. Every curve here is illustrative, not a prediction.' },
  { title: 'Accessible communication', route: ['preparedness', 'comms'], set: { hazards: ['outage'], hour: 4 },
    say: 'The same warning must reach everyone. Here it is as a spoken message, a large-text phone alert, a persistent visual display, a vibration pattern and step-by-step easy-read guidance. Sign language comes from professionally produced videos, never generated hand shapes.' },
  { title: 'Coordinate assistance', route: ['action-planner', 'mission'], set: { hazards: ['outage'], hour: 6 },
    say: 'Now you are the coordinator. Each request shows what the resident needs. Drag a resource onto a request, or select and assign with buttons. A wrong match is explained, and resources are limited. Nothing here contacts a real service.' },
  { title: 'Restore the city', route: ['electricity'], set: { hazards: ['outage'], hour: 8 }, restore: true, play: true,
    say: 'In the control room, generators go to Harbor Tower and the grid comes back in stages: the hospital district first. Watch the lights return and the battery levels recover.' },
  { title: 'Explore the evidence', route: ['electricity', null, 'evidence'], set: {},
    say: 'Now the real data. These maps and rankings come from the published emPOWER counts and the weighted BRFSS estimates, with their reporting periods and limitations. Select a state to focus every chart on it.' },
  { title: 'Recommendations and impact', route: ['insights'], set: { hazards: ['outage'], hour: 12 },
    say: 'Finally, preparedness actions. Switch on backup power, accessible transport, multichannel alerts and welfare checks, then compare the same emergency before and after. Each action links to a finding, and each finding states its limitation. Different abilities, equal safety.' },
];

export function Tour({ go, onExit }) {
  const sim = useSim();
  const { prefs } = usePrefs();
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(false);
  const [narrate, setNarrate] = useState(support.speech);
  const [speaking, setSpeaking] = useState(false);
  const [list, setList] = useState(false);
  const saved = useRef(null);
  const ref = useRef(null);
  const ch = CHAPTERS[i];

  useEffect(() => { saved.current = sim.snapshot(); ref.current?.focus(); return () => { stopSpeaking(); }; }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onSpeaking(setSpeaking), []);

  const apply = useCallback((idx) => {
    const c = CHAPTERS[idx];
    const base = sim.snapshot();
    const next = { ...base, ...c.set };
    if (c.restore) next.events = [...base.events, { id: base.seq + 1, type: 'deploy', building: 'tower', hour: c.set.hour ?? base.hour },
      ...['north', 'center', 'hill', 'river'].map((dist, k) => ({ id: base.seq + 2 + k, type: 'grid', district: dist, on: true, hour: (c.set.hour ?? base.hour) + 0.5 + k }))];
    next.seq = (next.events || []).reduce((m, e) => Math.max(m, e.id), base.seq);
    sim.pause();
    sim.replace(next);
    go(...c.route);
    if (c.play && !prefs.reduceMotion) setTimeout(() => sim.play(), 400);
    if (narrate) speak(c.say, { rate: prefs.speechRate, volume: prefs.speechVolume });
  }, [go, narrate, prefs.reduceMotion, prefs.speechRate, prefs.speechVolume, sim]);

  useEffect(() => { apply(i); }, [i]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-advance: wait for narration to finish (or 22 s without it), never cut a sentence off.
  useEffect(() => {
    if (!auto || speaking) return undefined;
    const t = setTimeout(() => setI((x) => (x < CHAPTERS.length - 1 ? x + 1 : x)), narrate ? 2500 : 22000);
    return () => clearTimeout(t);
  }, [auto, speaking, i, narrate]);

  const exit = () => {
    stopSpeaking();
    sim.pause();
    if (saved.current) sim.replace(saved.current);
    if (document.fullscreenElement) document.exitFullscreen?.();
    onExit();
  };
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') exit();
      if (e.target.closest?.('input, select, textarea')) return;
      if (e.key === 'PageDown' || (e.key === 'ArrowRight' && e.altKey)) setI((x) => Math.min(CHAPTERS.length - 1, x + 1));
      if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && e.altKey)) setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section className="tour" ref={ref} tabIndex={-1} aria-label="Experience AccessRescue, guided presentation" aria-roledescription="presentation">
      <div className="spread">
        <div className="stack" style={{ gap: 2 }}>
          <span className="xs muted">Chapter {i + 1} of {CHAPTERS.length}</span>
          <h2 style={{ fontSize: '1.125rem' }} aria-live="polite">{ch.title}</h2>
        </div>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <button type="button" className="btn sm ghost icon" onClick={() => setList((v) => !v)} aria-pressed={list} aria-label="Chapter list">{I(List)}</button>
          {support.fullscreen && <button type="button" className="btn sm ghost icon" aria-label="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>{I(Expand)}</button>}
          <button type="button" className="btn sm ghost icon" onClick={exit} aria-label="Exit presentation">{I(X)}</button>
        </div>
      </div>
      {list && (
        <ol className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 2 }}>
          {CHAPTERS.map((c, k) => <li key={c.title}><button type="button" className="btn sm ghost" aria-current={k === i ? 'step' : undefined} onClick={() => { setI(k); setList(false); }}>{c.title}</button></li>)}
        </ol>
      )}
      {prefs.captions && <p className="caption-bar">{ch.say}</p>}
      <div className="tour-steps" role="group" aria-label="Progress">
        {CHAPTERS.map((c, k) => <button key={c.title} type="button" aria-label={`Chapter ${k + 1}: ${c.title}`} aria-current={k === i ? 'step' : undefined} className={k < i ? 'done' : ''} onClick={() => setI(k)} />)}
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <button type="button" className="btn sm" onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0}>{I(ChevronLeft)}Previous</button>
          <button type="button" className="btn sm primary" onClick={() => (i === CHAPTERS.length - 1 ? exit() : setI(i + 1))}>{i === CHAPTERS.length - 1 ? 'Finish' : 'Next'}{I(ChevronRight)}</button>
          <button type="button" className="btn sm" onClick={() => { if (auto || sim.playing) { setAuto(false); sim.pause(); stopSpeaking(); } else { setAuto(true); if (CHAPTERS[i].play) sim.play(); } }}>
            {auto || sim.playing ? <>{I(Pause)}Pause</> : <>{I(Play)}Auto-play</>}</button>
          <button type="button" className="btn sm ghost" onClick={() => { setI(0); apply(0); }}>{I(RotateCcw)}Restart</button>
        </div>
        <div className="row">
          {support.speech && (
            <>
              <button type="button" className="btn sm ghost" aria-pressed={narrate} onClick={() => { if (narrate) stopSpeaking(); setNarrate(!narrate); }}>{I(narrate ? Volume2 : VolumeX)}Narration</button>
              <button type="button" className="btn sm ghost" onClick={() => speak(ch.say, { rate: prefs.speechRate, volume: prefs.speechVolume })}>Replay</button>
            </>
          )}
          <span className="xs muted">Page Up / Page Down to move · Esc to exit</span>
        </div>
      </div>
    </section>
  );
}
