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

// A second, shorter story for presenting: one flood, one resident, from the first warning to a rescue.
// Walter Hughes lives on the third floor of the riverside block, uses a CPAP machine, has hearing and mobility
// disabilities and lives alone, so the flood reaches him first. Hours follow hazards.js: the warning at 6, the
// river substation at 20. Each chapter sets events: [] so stepping back and forth never stacks dispatches.
const WALTER_RESCUE = [
  { type: 'assign', resident: 'walter', resource: 'vehicle', need: 'evacuation', hour: 20 },
  { type: 'assign', resident: 'walter', resource: 'charger', need: 'power', hour: 20.5 },
  { type: 'alert', resident: 'walter', hour: 20.25 },   // the warning, in a form he can use: without it his alert request stays open
];
export const FLOOD_DEMO = [
  { title: 'A quiet day in a fictional city', route: ['overview'], set: { hazards: [], hour: 0, sky: 'day', events: [], selected: 'walter' },
    say: 'This is a fictional city on top of real research. In December 2023, at least 3.1 million Medicare beneficiaries relied on electrically powered medical equipment. That count is from HHS emPOWER, and the CDC survey tells us how many adults report a disability. The people in the street are made up, but the numbers behind them are not. Today a flood is coming, and we will follow one resident: Walter Hughes.' },
  { title: 'Meet Walter', route: ['disability'], set: { hazards: [], hour: 0, sky: 'day', events: [], selected: 'walter' },
    say: 'Walter is seventy-four. He has hearing loss and a mobility disability, he uses a CPAP breathing machine at night, and he lives alone on the third floor of the riverside block. Nothing here is a prediction about a real person. It shows what a plan has to think about.' },
  { title: 'The warning has to reach everyone', route: ['preparedness', 'comms'], set: { hazards: ['flood'], hour: 6, events: [], selected: 'walter' },
    say: 'Heavy rain is forecast. A spoken siren would never reach Walter, so the same warning also goes out as a large-text alert, a visual display, a vibration pattern and easy-read steps. Many people in the city have a request open already, because the warning is not yet in a form they can use.' },
  { title: 'The river rises', route: ['overview'], set: { hazards: ['flood'], hour: 20, events: [], selected: 'walter' }, play: false,
    say: 'Twenty hours in. The river has flooded the low roads, and the substation that powers the river district has failed. Walter now has two urgent requests: a way down from the third floor, and an evacuation route. Count the people waiting for help across the city.' },
  { title: 'Coordinate the response', route: ['action-planner', 'mission'], set: { hazards: ['flood'], hour: 20, events: [], selected: 'walter' },
    say: 'You are the coordinator. Each request says what the person needs, and each resource can meet only some needs. An accessible rescue vehicle can carry Walter out. A generator would not help him get downstairs. Resources are limited, and nothing here contacts a real service.' },
  { title: 'Help arrives', route: ['overview'], set: { hazards: ['flood'], hour: 20, events: [], selected: 'walter' }, add: WALTER_RESCUE, play: true,
    say: 'A rescue vehicle and a portable charger are dispatched to Walter, and he is sent the warning in a form he can use. Watch the van cross the city. When it arrives, Walter walks to the accessible shelter, and everything he asked for turns green.' },
  { title: 'What would have changed this?', route: ['insights'], set: { hazards: ['flood'], hour: 24, events: [], selected: 'walter' },
    say: 'Now compare the same flood with and without preparedness. Backup power and multichannel alerts mean fewer people are left waiting at this hour. The difference is illustrative, not a measured result.' },
  { title: 'What the numbers can and cannot say', route: ['insights', null, 'evidence'], set: { hazards: ['flood'], hour: 24, events: [], selected: 'walter' },
    say: 'The research is historical and covers Medicare beneficiaries only, so every figure is a floor. The simulation is a teaching model and is labelled as one everywhere. Different abilities, equal safety. Thank you.' },
];

export function Tour({ go, onExit, chapters = CHAPTERS, label = 'Experience AccessRescue, guided presentation' }) {
  const sim = useSim();
  const { prefs } = usePrefs();
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(false);
  const [narrate, setNarrate] = useState(support.speech);
  const [speaking, setSpeaking] = useState(false);
  const [list, setList] = useState(false);
  const saved = useRef(null);
  const ref = useRef(null);
  const ch = chapters[i];

  useEffect(() => { saved.current = sim.snapshot(); ref.current?.focus(); return () => { stopSpeaking(); }; }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onSpeaking(setSpeaking), []);

  const apply = useCallback((idx) => {
    const c = chapters[idx];
    const base = sim.snapshot();
    const next = { ...base, ...c.set };
    if (c.restore) next.events = [...base.events, { id: base.seq + 1, type: 'deploy', building: 'tower', hour: c.set.hour ?? base.hour },
      ...['north', 'center', 'hill', 'river'].map((dist, k) => ({ id: base.seq + 2 + k, type: 'grid', district: dist, on: true, hour: (c.set.hour ?? base.hour) + 0.5 + k }))];
    if (c.add) next.events = [...(next.events || []), ...c.add.map((e, k) => ({ id: base.seq + 100 + k, ...e }))];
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
    const t = setTimeout(() => setI((x) => (x < chapters.length - 1 ? x + 1 : x)), narrate ? 2500 : 22000);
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
      if (e.key === 'PageDown' || (e.key === 'ArrowRight' && e.altKey)) setI((x) => Math.min(chapters.length - 1, x + 1));
      if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && e.altKey)) setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section className="tour" ref={ref} tabIndex={-1} aria-label={label} aria-roledescription="presentation">
      <div className="spread">
        <div className="stack" style={{ gap: 2 }}>
          <span className="xs muted">Chapter {i + 1} of {chapters.length}</span>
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
          {chapters.map((c, k) => <li key={c.title}><button type="button" className="btn sm ghost" aria-current={k === i ? 'step' : undefined} onClick={() => { setI(k); setList(false); }}>{c.title}</button></li>)}
        </ol>
      )}
      {prefs.captions && <p className="caption-bar">{ch.say}</p>}
      <div className="tour-steps" role="group" aria-label="Progress">
        {chapters.map((c, k) => <button key={c.title} type="button" aria-label={`Chapter ${k + 1}: ${c.title}`} aria-current={k === i ? 'step' : undefined} className={k < i ? 'done' : ''} onClick={() => setI(k)} />)}
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <button type="button" className="btn sm" onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0}>{I(ChevronLeft)}Previous</button>
          <button type="button" className="btn sm primary" onClick={() => (i === chapters.length - 1 ? exit() : setI(i + 1))}>{i === chapters.length - 1 ? 'Finish' : 'Next'}{I(ChevronRight)}</button>
          <button type="button" className="btn sm" onClick={() => { if (auto || sim.playing) { setAuto(false); sim.pause(); stopSpeaking(); } else { setAuto(true); if (chapters[i].play) sim.play(); } }}>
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

