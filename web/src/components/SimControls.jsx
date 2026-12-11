import { useState } from 'react';
import { Check, CloudSnow, Droplets, Flame, Pause, Play, RotateCcw, Share2, SkipBack, SkipForward, Sun, Trees, Zap } from 'lucide-react';
import { useAnnounce, usePrefs, useSim } from '../store.jsx';
import { cue, PATTERNS, vibrate } from '../services/feedback.js';
import { HAZARDS, HAZARD_IDS, HORIZON, clockLabel } from '../sim/hazards.js';
import { hazardMarkers } from '../sim/engine.js';
import { scenarioLink } from '../sim/share.js';
import { I, SimChip } from './ui.jsx';

export const HAZARD_ICON = { outage: Zap, fire: Flame, flood: Droplets, wildfire: Trees, winter: CloudSnow, heat: Sun };

export function HazardPicker({ compact }) {
  const { state, toggleHazard, setHazards } = useSim();
  const { prefs } = usePrefs();
  const announce = useAnnounce();
  const toggle = (id) => {
    const on = !state.hazards.includes(id);
    toggleHazard(id);
    if (on) { cue('alert', prefs); vibrate(PATTERNS[id], prefs); }
    announce(`${HAZARDS[id].name} ${on ? 'added to' : 'removed from'} the simulation. ${on ? HAZARDS[id].summary : ''}`);
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" role="group" aria-label="Emergencies in the simulation. Select several for a compound emergency.">
        <button type="button" className="btn sm" aria-pressed={state.hazards.length === 0}
          onClick={() => { setHazards([]); announce('Calm day: no emergency in the simulation.'); }}>Calm day</button>
        {HAZARD_IDS.map((id) => (
          <button key={id} type="button" className="btn sm" aria-pressed={state.hazards.includes(id)} onClick={() => toggle(id)}
            title={HAZARDS[id].summary}>
            {I(HAZARD_ICON[id])}{compact ? HAZARDS[id].short : HAZARDS[id].name}
          </button>
        ))}
      </div>
      {state.hazards.length > 1 && <p className="xs muted">Compound emergency: effects combine by rule (closed roads add up, power is off if any cause applies). Risk is not summed into a score.</p>}
    </div>
  );
}

export function Timeline() {
  const { state, d, playing, play, pause, setHour, step, setSpeed, reset, snapshot } = useSim();
  const announce = useAnnounce();
  const [copied, setCopied] = useState(false);
  const markers = hazardMarkers(state);
  const actions = state.events.map((e) => ({ hour: e.hour, text: e.type }));
  const share = async () => {
    const url = scenarioLink(snapshot());
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch { /* clipboard blocked: offer the link */ }
    if (!ok) window.prompt('Copy this scenario link', url);
    setCopied(ok);
    announce(ok ? 'Scenario link copied. Anyone with it opens the same emergency and clock.' : 'Scenario link ready to copy.', 'info');
    setTimeout(() => setCopied(false), 2200);
  };
  return (
    <div className="timeline" role="group" aria-label="Simulation timeline">
      <div className="timeline-row">
        <button type="button" className="btn icon sm" onClick={() => step(-1)} aria-label="Back one hour">{I(SkipBack)}</button>
        {playing
          ? <button type="button" className="btn sm primary" onClick={pause} aria-label="Pause simulation">{I(Pause)}Pause</button>
          : <button type="button" className="btn sm primary" onClick={play} aria-label="Play simulation">{I(Play)}Play</button>}
        <button type="button" className="btn icon sm" onClick={() => step(1)} aria-label="Forward one hour">{I(SkipForward)}</button>
        <span className="clock mono" aria-live="off">{clockLabel(state.hour)}</span>
        <div className="track">
          <input type="range" min={0} max={HORIZON} step={0.25} value={state.hour} onChange={(e) => setHour(Number(e.target.value))}
            aria-label="Simulated time" aria-valuetext={`${clockLabel(state.hour)}, hour ${Math.floor(state.hour)} of ${HORIZON}`} />
          {markers.map((m, i) => (
            <span key={i} className="marker" style={{ left: `${(m.hour / HORIZON) * 100}%`, background: HAZARDS[m.hazard].color }} title={`Hour ${m.hour}: ${m.text}`} />
          ))}
          {actions.map((m, i) => <span key={`a${i}`} className="marker" style={{ left: `${(m.hour / HORIZON) * 100}%`, background: 'var(--text)', top: 30 }} title={`Hour ${m.hour.toFixed(1)}: your action`} />)}
        </div>
        <label className="row xs muted" style={{ gap: 6 }}>Speed
          <select className="input" style={{ height: 30 }} value={state.speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {[0.5, 1, 2, 4].map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
        </label>
        <button type="button" className="btn sm ghost" onClick={() => setHour(0)}>Restart</button>
        <button type="button" className="btn sm ghost" onClick={reset} title="Clears emergencies, actions and time">{I(RotateCcw)}Reset</button>
        <button type="button" className="btn sm ghost" onClick={share} title="Copy a link that opens this exact scenario">
          {copied ? I(Check) : I(Share2)}{copied ? 'Copied' : 'Share scenario'}
        </button>
      </div>
      <div className="row xs muted" style={{ justifyContent: 'space-between' }}>
        <span className="row" style={{ gap: 6 }}><SimChip>Educational simulation</SimChip>Progressions are illustrative, not predictions. One hour every 1.2 s at 1×.</span>
        <span className="num">{d.temp} °C (simulated) · {d.progress.open} open · {d.progress.enroute} on the way · {d.progress.supported} addressed</span>
      </div>
    </div>
  );
}

export function ActivityFeed({ max = 30 }) {
  const { d } = useSim();
  const items = d.log.slice(0, max);
  return (
    <div className="feed" aria-label="Simulation activity" tabIndex={0}>
      {!items.length && <p className="small muted">No activity yet. Choose an emergency and press play.</p>}
      {items.map((e, i) => (
        <div key={i} className="feed-item">
          <time className="num">{clockLabel(e.hour).replace('Day ', 'D').replace(', ', ' ')}</time>
          <span><i className="dot" aria-hidden="true" style={{ marginRight: 6, background: e.kind === 'hazard' ? (HAZARDS[e.hazard]?.color || 'var(--amber)') : e.kind === 'request' ? 'var(--coral)' : e.kind === 'done' ? 'var(--accent)' : 'var(--text-2)' }} />{e.text}</span>
        </div>
      ))}
    </div>
  );
}
