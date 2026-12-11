import { useEffect, useRef, useState } from 'react';
import { BeforeAfter, COMPARE_HOUR, INTERVENTIONS } from '../components/Scenes.jsx';
import { HazardPicker, Timeline } from '../components/SimControls.jsx';
import { DataChip, Section, SimChip, Switch } from '../components/ui.jsx';
import { useAnnounce, useSim } from '../store.jsx';
import { WithData } from './common.jsx';

function Studio({ on, setOn }) {
  const { state, playing, setHour } = useSim();
  const announce = useAnnounce();
  // Choosing an emergency while the clock is still at the start would show two identical calm cities.
  // Jump to an hour where every emergency has people waiting, so the comparison shows something at once.
  const key = state.hazards.join('+');
  const prev = useRef(key);
  useEffect(() => {
    if (key === prev.current) return;
    prev.current = key;
    if (key && !playing && state.hour < 2) {
      setHour(COMPARE_HOUR);
      announce(`Moved to hour ${COMPARE_HOUR} so the comparison has something to show.`);
    }
  }, [key, playing, state.hour, setHour, announce]);
  const toggle = (k, v) => { const next = new Set(on); if (v) next.add(k); else next.delete(k); setOn(next); };
  return (
    <Section title="Before and after" chips={<SimChip>Illustrative comparison</SimChip>}
      intro="Turn on preparedness interventions, then drag the divider to compare the same emergency with and without them. Each intervention links to the research finding that motivates it.">
      {!state.hazards.length && <p className="note sim">The city is calm, so there is nothing to compare yet. Choose an emergency below.</p>}
      <HazardPicker compact />
      <div className="grid g-wide" style={{ alignItems: 'start' }}>
        <div className="stack"><BeforeAfter on={on} /><Timeline /></div>
        <div className="card stack">
          <h3 className="chart-title">Interventions</h3>
          {Object.entries(INTERVENTIONS).map(([k, v]) => (
            <div key={k} className="stack" style={{ gap: 2 }}>
              <Switch label={v.label} checked={on.has(k)} onChange={(x) => toggle(k, x)} />
              <a className="xs muted" href={`#/insights?focus=finding-${slug(v.finding)}`}>Finding: {v.finding}</a>
            </div>
          ))}
          <div className="row">
            <button type="button" className="btn sm" onClick={() => setOn(new Set(Object.keys(INTERVENTIONS)))}>All on</button>
            <button type="button" className="btn sm ghost" onClick={() => setOn(new Set())}>All off</button>
          </div>
        </div>
      </div>
    </Section>
  );
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

function Findings({ findings, on }) {
  const [who, setWho] = useState('All');
  const linked = new Set([...on].map((k) => INTERVENTIONS[k].finding));
  const groups = ['All', ...new Set(findings.map((f) => f.stakeholder).filter(Boolean))];
  const shown = findings.filter((f) => who === 'All' || f.stakeholder === who);
  return (
    <Section id="evidence" title="What the research found" chips={<DataChip />} intro="Each finding comes from the saved Spark outputs, names who could act on it and states its limitation.">
      <label className="field" style={{ maxWidth: 320 }}>Stakeholder
        <select value={who} onChange={(e) => setWho(e.target.value)}>{groups.map((g) => <option key={g}>{g}</option>)}</select>
      </label>
      <div className="grid g2">
        {shown.map((f) => (
          <article key={f.title} id={`finding-${slug(f.title)}`} className="card stack" style={linked.has(f.title) ? { borderColor: 'var(--accent)' } : undefined}>
            <div className="spread"><h3 className="chart-title">{f.title}</h3>{linked.has(f.title) && <span className="chip">Linked to an active intervention</span>}</div>
            <p className="small">{f.observation}</p>
            <p className="small"><span className="muted">Action · </span>{f.action}</p>
            <p className="xs muted">{f.stakeholder ? `For ${f.stakeholder}. ` : ''}Limitation: {f.limitation}</p>
          </article>
        ))}
      </div>
    </Section>
  );
}

export default function Insights() {
  const [on, setOn] = useState(() => new Set(['backup', 'alerts']));
  return (
    <>
      <Studio on={on} setOn={setOn} />
      <WithData names={['findings']}>{(data) => <Findings findings={data.findings} on={on} />}</WithData>
    </>
  );
}
