import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Link2, RotateCcw } from 'lucide-react';
import { useAnnounce, useSim } from '../store.jsx';
import { HAZARDS, clockLabel } from '../sim/hazards.js';
import { decode, summary } from '../sim/share.js';
import { Section, Stat } from '../components/ui.jsx';

export default function Scenario({ go, params }) {
  const sim = useSim();
  const announce = useAnnounce();
  const decoded = useMemo(() => decode(params?.s), [params?.s]);
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    if (!decoded || applied) return;
    sim.replace(decoded);
    setApplied(true);
    announce('Shared scenario loaded into the simulation.');
    // replace is stable; applying once per token keeps a re-render from stomping later edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decoded, applied]);

  const s = decoded ? summary(decoded) : null;

  if (!decoded) {
    return (
      <Section title="This scenario link did not load" intro="A scenario link carries the simulation's own settings. This one is incomplete, from an older version, or was cut short when it was copied.">
        <div className="card stack">
          <p className="chart-finding">Nothing was changed in your browser.</p>
          <p className="small text-2">Build a scenario on the Action planner or the grid control room, then use <b>Share scenario</b> to copy a fresh link. Links from an older version of the project do not open, because the simulation rules have changed.</p>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => go('overview')}>Open the overview <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" /></button>
            <button type="button" className="btn ghost" onClick={() => go('action-planner', 'mission')}>Build a scenario</button>
          </div>
        </div>
      </Section>
    );
  }

  const hazardNames = s.hazards.length ? s.hazards.map((h) => HAZARDS[h]?.name ?? h) : ['Calm day'];

  return (
    <Section title="A shared scenario" intro="Someone sent you a simulation, not a prediction. The settings below are now loaded in this browser tab so you can walk the same scene." actions={
      <button type="button" className="btn sm ghost" onClick={() => { sim.reset(); announce('Simulation reset to a calm day.'); }}><RotateCcw size={15} strokeWidth={1.5} aria-hidden="true" /> Reset simulation</button>
    }>
      <div className="grid g4">
        <Stat label="Emergencies" value={hazardNames.length > 2 ? `${hazardNames.length} combined` : hazardNames.join(' + ')} note="Combined by rule, never summed into a risk score" />
        <Stat label="Clock" value={clockLabel(s.hour)} note="Simulated time, not real time" />
        <Stat label="Your actions in the scene" value={s.actions} note="Alerts, calls, assignments and grid changes" />
        <Stat label="Hospital backup" value={s.hospitalBackup ? 'On' : 'Off'} note={`${s.batteries} device batteries set by hand`} />
      </div>

      <div className="card stack">
        <p className="chart-finding">{s.hazards.length ? `${hazardNames.join(' plus ')} at ${clockLabel(s.hour).toLowerCase()}, with ${s.actions} recorded action${s.actions === 1 ? '' : 's'}.` : 'A calm day, with no emergency in the simulation.'}</p>
        <p className="small text-2">
          The link contains only the scenario: hazards, time, battery starting charges and the actions taken in the simulation.
          It contains no name, account, location or survey answer. Opening it replaced whatever simulation was running in this tab; your display preferences and filters were not touched.
        </p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn primary" onClick={() => go('action-planner', 'mission')}>Walk the scene <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" /></button>
          <button type="button" className="btn" onClick={() => go('electricity')}>Grid control room</button>
          <button type="button" className="btn ghost" onClick={() => go('decision', 'coverage')}><Link2 size={15} strokeWidth={1.5} aria-hidden="true" /> The decision behind it</button>
        </div>
      </div>
    </Section>
  );
}
