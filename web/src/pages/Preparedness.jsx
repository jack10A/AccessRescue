import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, RotateCcw } from 'lucide-react';
import { useAnnounce, useFilters, usePrefs, useSim } from '../store.jsx';
import { RESIDENT } from '../sim/residents.js';
import { cue } from '../services/feedback.js';
import { fmt, ranking } from '../data/stats.js';
import { BarRank, ChartFrame } from '../components/charts.jsx';
import { CommsLab } from '../components/CommsLab.jsx';
import { EvacMap } from '../components/EvacMap.jsx';
import { HazardNetwork } from '../components/Scenes.jsx';
import { DataChip, Figure, I, Section, Seg, SimChip, Tabs } from '../components/ui.jsx';
import { WithData } from './common.jsx';

const TABS = [
  { id: 'challenges', label: 'Scenario challenges' }, { id: 'comms', label: 'Communication lab' }, { id: 'routes', label: 'Evacuation routes' },
  { id: 'order', label: 'Plan the sequence' }, { id: 'compound', label: 'Compound emergencies' }, { id: 'context', label: 'Crisis context' },
];

// Each challenge has one best answer; every option explains itself, right or wrong.
const CHALLENGES = [
  { resident: 'maya', hazard: 'Power outage', q: 'The elevator in Harbor Tower has stopped. Maya is on the fourth floor in her power wheelchair. What helps first?',
    options: [
      ['Tell her to take the stairs', 'Stairs are not an option for a power wheelchair user. This advice excludes her.'],
      ['Send a two-person team with an evacuation chair, and ask how she wants to be moved', 'Right. Trained helpers and her consent come first, and her chair needs a plan too, because it is her mobility.', true],
      ['Wait for power to return', 'Waiting can work for a short outage, but she asked for a step-free way out. Check how long the outage will last and keep in contact.'],
    ] },
  { resident: 'aisha', hazard: 'Fire', q: 'A fire alarm sounds in Aisha’s building. She is Deaf. How should the warning reach her?',
    options: [
      ['A louder siren', 'A louder sound does not reach someone who cannot hear it.'],
      ['Flashing strobe plus a text alert with what to do', 'Right. Visual and text channels together, with a clear action, reach her quickly.', true],
      ['A phone call', 'Voice calls fail for many Deaf people. Text relay works, but a direct text is faster.'],
    ] },
  { resident: 'tom', hazard: 'Flood', q: 'Tom has memory difficulties and lives alone. A flood warning is issued. Which message works best?',
    options: [
      ['A long bulletin with all road closures', 'Long lists overload working memory. Key actions get lost.'],
      ['One short step at a time, with a picture, and a call from someone he knows', 'Right. Easy-read steps and a trusted contact help him act and remember.', true],
      ['“Evacuate immediately”', 'Urgent but unclear: where to, how, and what to bring?'],
    ] },
  { resident: 'elena', hazard: 'Power outage', q: 'Elena uses an oxygen concentrator. The outage may last 12 hours. What matters most?',
    options: [
      ['Battery runtime and a place to recharge', 'Right. Her equipment runs on power. Check her battery hours, then plan a generator, a charging point or a move to a powered building.', true],
      ['A blanket', 'Comfort matters, but it does not keep the concentrator running.'],
      ['A text in an hour', 'Too late if her battery is short. Ask about runtime first.'],
    ] },
  { resident: 'samuel', hazard: 'Power outage', q: 'Samuel lives alone. His fridge is off and his insulin needs to stay cold. Buses have stopped. What helps?',
    options: [
      ['A welfare call and a delivery of cool storage or replacement medicine', 'Right. A check-in finds the need, and supplies keep his medicine safe without him travelling.', true],
      ['Tell him to go to the pharmacy', 'The buses he relies on have stopped, so this leaves him stuck.'],
      ['Nothing; he can manage alone', 'Living independently does not mean no support is needed in an emergency.'],
    ] },
  { resident: 'priya', hazard: 'Evacuation', q: 'Priya has sensory sensitivities. The shelter is loud and bright. What can planners do?',
    options: [
      ['Nothing; shelters are for safety only', 'Overwhelming spaces can make people leave a shelter. Access includes the sensory environment.'],
      ['Offer a quiet area, ear defenders, and explain what will happen next', 'Right. A quiet space and predictable information make the shelter usable.', true],
      ['Ask her to stay home', 'Staying home may not be safe. Adapt the shelter instead.'],
    ] },
];

function Challenges() {
  const { prefs } = usePrefs();
  const announce = useAnnounce();
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState({});
  const c = CHALLENGES[i];
  const r = RESIDENT[c.resident];
  const answer = picked[i];
  const score = Object.entries(picked).filter(([k, v]) => CHALLENGES[k].options[v][2]).length;
  const choose = (k) => {
    if (answer !== undefined) return;
    setPicked({ ...picked, [i]: k });
    const ok = c.options[k][2];
    cue(ok ? 'confirm' : 'error', prefs);
    announce(`${ok ? 'Correct.' : 'Not the best choice.'} ${c.options[k][1]}`, ok ? 'info' : 'warn');
  };
  return (
    <Section title="Scenario challenges" chips={<SimChip>Training</SimChip>} intro={`Challenge ${i + 1} of ${CHALLENGES.length} · ${score} best answers so far. Each answer explains why.`}>
      <div className="grid g-wide" style={{ alignItems: 'start' }}>
        <article className="card stack">
          <span className="xs muted">{c.hazard} · {r.name}</span>
          <h3 style={{ fontSize: '1.125rem', fontWeight: 500 }}>{c.q}</h3>
          <div className="stack" role="group" aria-label="Answers">
            {c.options.map(([text, why, ok], k) => (
              <button key={text} type="button" className="btn" style={{ justifyContent: 'flex-start', textAlign: 'left', height: 'auto', padding: '10px 12px', borderColor: answer === k ? (ok ? 'var(--accent)' : 'var(--coral)') : undefined }}
                aria-pressed={answer === k} disabled={answer !== undefined && answer !== k && !ok} onClick={() => choose(k)}>
                {answer !== undefined && ok && I(Check)}{text}
              </button>
            ))}
          </div>
          {answer !== undefined && <p className={`note ${c.options[answer][2] ? 'data' : ''}`} role="status">{c.options[answer][1]}</p>}
          <div className="row">
            <button type="button" className="btn" disabled={i === 0} onClick={() => setI(i - 1)}>Previous</button>
            <button type="button" className="btn primary" disabled={i === CHALLENGES.length - 1} onClick={() => setI(i + 1)}>Next challenge</button>
            <button type="button" className="btn ghost" onClick={() => { setPicked({}); setI(0); }}>{I(RotateCcw)}Start again</button>
          </div>
        </article>
        <div className="card stack" style={{ alignItems: 'center' }}>
          <Figure kind={r.figure} height={180} title={r.name} />
          <p className="small text-2">{r.prefers}</p>
        </div>
      </div>
    </Section>
  );
}

const STEPS = [
  'Check who in the area relies on powered equipment',
  'Send an accessible alert in several formats',
  'Confirm each person’s needs and preferences',
  'Dispatch matched support: transport, power or care',
  'Check in again until power and services return',
];
const shuffled = [2, 4, 0, 3, 1];

function Order() {
  const announce = useAnnounce();
  const [order, setOrder] = useState(shuffled);
  const [checked, setChecked] = useState(false);
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next); setChecked(false);
    announce(`Moved “${STEPS[order[i]]}” to position ${j + 1}.`);
  };
  const right = order.every((s, i) => s === i);
  return (
    <Section title="Plan the sequence" chips={<SimChip>Training</SimChip>} intro="Put the response steps in a sensible order using the up and down buttons, then check your plan. Real plans can overlap steps; this exercise shows one reasonable order.">
      <ol className="stack" style={{ listStyle: 'none', padding: 0, margin: 0, gap: 8 }}>
        {order.map((s, i) => (
          <li key={s} className="req" style={{ gridTemplateColumns: 'auto 1fr auto' }}>
            <span className="num muted">{i + 1}</span>
            <span className="small">{STEPS[s]}</span>
            <span className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
              <button type="button" className="btn sm ghost icon" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move “${STEPS[s]}” up`}>{I(ArrowUp)}</button>
              <button type="button" className="btn sm ghost icon" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label={`Move “${STEPS[s]}” down`}>{I(ArrowDown)}</button>
            </span>
          </li>
        ))}
      </ol>
      <div className="row">
        <button type="button" className="btn primary" onClick={() => { setChecked(true); announce(right ? 'Your plan matches the suggested order.' : 'Not yet. Knowing who needs support comes before alerts, and dispatch follows confirmed needs.', right ? 'info' : 'warn'); }}>Check my plan</button>
        <button type="button" className="btn ghost" onClick={() => { setOrder(shuffled); setChecked(false); }}>{I(RotateCcw)}Shuffle again</button>
      </div>
      {checked && <p className={`note ${right ? 'data' : ''}`} role="status">{right ? 'Matches the suggested order: know who needs support, warn them accessibly, confirm needs, send matched help, then keep checking in.' : 'Not yet. Knowing who needs support comes before alerts, and dispatch follows confirmed needs.'}</p>}
    </Section>
  );
}

const KIT = ['Two weeks of medication and a written list of doses', 'Backup battery or charging plan for each powered device', 'Copies of key documents and support contacts',
  'Communication card stating how I prefer to receive information', 'Mobility aids, spare parts and a plan for moving them', 'Water, food and items for a service animal', 'A named person who will check on me'];

function Kit() {
  const [done, setDone] = useState(() => { try { return JSON.parse(localStorage.getItem('accessrescue-kit') || '[]'); } catch { return []; } });
  useEffect(() => { try { localStorage.setItem('accessrescue-kit', JSON.stringify(done)); } catch { /* ignore */ } }, [done]);
  return (
    <div className="card stack">
      <h3 className="chart-title">Personal preparedness checklist</h3>
      <p className="xs muted">{done.length} of {KIT.length} ready · saved in this browser only</p>
      {KIT.map((k, i) => (
        <label key={k} className="switch"><input type="checkbox" checked={done.includes(i)} onChange={(e) => setDone(e.target.checked ? [...done, i] : done.filter((x) => x !== i))} /><span className="small">{k}</span></label>
      ))}
      <p className="xs muted">Adapted from general disability preparedness guidance such as Ready.gov. It is a starting point, not a complete plan.</p>
    </div>
  );
}

const CONTEXTS = {
  'Power outage': [['dependency_rate'], 'Review backup power and equipment support with utilities and medical providers.'],
  Flood: [['mobility_pct', 'independent_living_pct'], 'Review accessible transport and evacuation assistance with disability-led organizations.'],
  Fire: [['mobility_pct', 'hearing_pct', 'vision_pct'], 'Test accessible evacuation and warnings in visual, audio and other formats.'],
  'Communication disruption': [['hearing_pct', 'vision_pct', 'cognitive_pct'], 'Test alternate communications with plain-language, visual and audio channels.'],
  'Healthcare service disruption': [['cost_barrier_pct', 'independent_living_pct', 'dependency_rate'], 'Coordinate care navigation, continuity of medication, and equipment support.'],
};
const IND = { dependency_rate: 'Equipment dependency rate', mobility_pct: 'Mobility', independent_living_pct: 'Independent living', hearing_pct: 'Hearing', vision_pct: 'Vision', cognitive_pct: 'Cognitive', cost_barrier_pct: 'Cost barrier' };

function Context({ data }) {
  const { filters, set } = useFilters();
  const [ctx, setCtx] = useState('Power outage');
  const rows = data.tables.integrated.filter((r) => r.year === filters.year);
  const [inds, action] = CONTEXTS[ctx];
  const pick = (code) => set({ state: code === filters.state ? 'All' : code });
  return (
    <Section title="Crisis context explorer" chips={<DataChip />} intro="Each kind of crisis depends on different indicators. Choose a crisis to rank states by the indicators that matter for it.">
      <Seg label="Crisis" value={ctx} onChange={setCtx} options={Object.keys(CONTEXTS)} />
      <p className="readout">{action}</p>
      <div className={`grid ${inds.length > 1 ? (inds.length > 2 ? 'g3' : 'g2') : ''}`}>
        {inds.map((k) => {
          const f = k === 'dependency_rate' ? fmt.pct2 : fmt.pct1;
          const rk = ranking(rows, 'state', k, filters.state, 10, f);
          return (
            <ChartFrame key={k} title={IND[k]} finding={rk.finding} source={k === 'dependency_rate' ? 'HHS emPOWER December' : 'CDC BRFSS'} period={`${filters.year}`}
              rows={rows} columns={[{ key: 'state', label: 'State' }, { key: k, label: IND[k], num: true, format: f }]} selected={filters.state} selKey="state">
              <BarRank rows={rk.shown} x="state" y={k} label={IND[k]} format={f} selected={filters.state} onPick={pick} />
            </ChartFrame>
          );
        })}
      </div>
    </Section>
  );
}

export default function Preparedness({ go, params }) {
  const tab = TABS.some((t) => t.id === params.tab) ? params.tab : 'challenges';
  const { state } = useSim();
  return (
    <>
      <Tabs label="Training sections" tabs={TABS} value={tab} onChange={(id) => go('preparedness', id)} />
      {tab === 'challenges' && <><Challenges /><Kit /></>}
      {tab === 'comms' && (
        <Section title="Multisensory communication lab" chips={<SimChip />} intro="Send one warning through every channel and compare. Sounds and vibration stay off until you turn them on in the accessibility dock.">
          <CommsLab />
        </Section>
      )}
      {tab === 'routes' && (
        <Section title="Evacuation route exercise" chips={<SimChip />} intro="Pick a resident and compare route preferences. Notice when the fastest route uses stairs or a flooded road.">
          <EvacMap initialResident={state.selected || 'elena'} />
        </Section>
      )}
      {tab === 'order' && <Order />}
      {tab === 'compound' && (
        <Section title="When emergencies combine" chips={<SimChip>Illustrative relationships</SimChip>} intro="Turn hazards on to see how they connect to infrastructure, services and people. The links show plausible dependencies, not measured risks, and risk scores are never added together.">
          <HazardNetwork />
        </Section>
      )}
      {tab === 'context' && <WithData names={['tables']}>{(data) => <Context data={data} />}</WithData>}
    </>
  );
}
