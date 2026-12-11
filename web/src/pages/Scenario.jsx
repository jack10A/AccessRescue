import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Link2, Printer, RotateCcw } from 'lucide-react';
import { scenarioLabel, useAnnounce, useSim } from '../store.jsx';
import { HAZARDS, clockLabel } from '../sim/hazards.js';
import { decode, summary } from '../sim/share.js';
import { derive } from '../sim/engine.js';
import { RESIDENT } from '../sim/residents.js';
import { NEEDS, RESOURCES } from '../sim/resources.js';
import { Logo, Section, Stat } from '../components/ui.jsx';


// One page for the meeting: what the scenario was, what was done, who is still waiting. Printed or saved as PDF
// from the browser. It is computed from the shared scenario itself, so it is the same on every machine.
function ScenarioSheet({ state }) {
  const d = useMemo(() => derive(state), [state]);
  const done = d.log.filter((e) => e.kind === 'action' || e.kind === 'done').slice(0, 14).reverse();
  const waiting = d.requests.filter((q) => q.status === 'open').slice(0, 10);
  const moreWaiting = d.requests.filter((q) => q.status === 'open').length - waiting.length;
  const noPower = Object.entries(d.districts).filter(([, on]) => !on).map(([k]) => k);
  const when = clockLabel(d.hour);
  return (
    <>
      <div className="row no-print" style={{ justifyContent: 'space-between' }}>
        <h3 className="chart-title">Printable one-page summary</h3>
        <button type="button" className="btn" onClick={() => window.print()}><Printer size={16} strokeWidth={1.5} aria-hidden="true" /> Print or save as PDF</button>
      </div>
      <article className="card-sheet scenario-sheet" aria-label="One-page scenario summary">
        <header className="card-sheet-head">
          <div className="stack" style={{ gap: 2 }}>
            <span className="xs muted row" style={{ gap: 6 }}><Logo size={16} />AccessRescue · scenario summary</span>
            <h2>{scenarioLabel(state.hazards)} · {when}</h2>
            <span className="small text-2">Fictional training simulation. Not a prediction. No real service was contacted.</span>
          </div>
          <span className="chip sim">Simulation</span>
        </header>
        <div className="grid g4">
          <Stat label="Waiting for help" value={d.progress.open} note={`of ${d.progress.total} requests`} />
          <Stat label="Help on the way" value={d.progress.enroute} note="Support dispatched, not yet arrived" />
          <Stat label="Addressed" value={d.progress.supported} note="Support arrived" />
          <Stat label="Roads closed" value={Object.values(d.roads.edges).filter((e) => !e.open).length} note={noPower.length ? `No power: ${noPower.join(', ')}` : 'Power on in every district'} />
        </div>
        <div className="grid g2" style={{ alignItems: 'start' }}>
          <div className="stack">
            <h3>What was done</h3>
            {done.length === 0 ? <p className="small">No support dispatched or alerts sent.</p> : (
              <ul>{done.map((e, i) => <li key={i}><span className="mono xs">{clockLabel(e.hour).replace('Day ', 'D')}</span> {e.text}</li>)}</ul>
            )}
          </div>
          <div className="stack">
            <h3>Still waiting</h3>
            {waiting.length === 0 ? <p className="small">No one is waiting for help.</p> : (
              <ul>{waiting.map((q) => <li key={q.id}>{RESIDENT[q.resident].name}: {NEEDS[q.need].label}{q.urgent ? ' (urgent)' : ''}</li>)}</ul>
            )}
            {moreWaiting > 0 && <p className="small">and {moreWaiting} more.</p>}
          </div>
        </div>
        <div className="stack" style={{ gap: 4 }}>
          <h3>Resources still free</h3>
          <p className="small">{Object.entries(d.units).filter(([, u]) => u.total).map(([k, u]) => `${RESOURCES[k].short} ${u.available} of ${u.total}`).join(' · ')}</p>
        </div>
        <p className="xs muted">Generated {new Date().toLocaleDateString('en-CA')} by AccessRescue from a shared scenario link. People, places and resources are fictional. The research figures behind the simulation are historical (CDC BRFSS and HHS emPOWER, 2022–2023); see the Insights page for their limits.</p>
      </article>
    </>
  );
}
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
    <>
    <div className="no-print"><Section title="A shared scenario" intro="Someone sent you a simulation, not a prediction. The settings below are now loaded in this browser tab so you can walk the same scene." actions={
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
    </Section></div>
    <ScenarioSheet state={decoded} />
    </>
  );
}

