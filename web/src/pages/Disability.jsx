import { useMemo, useState } from 'react';
import { useFilters, useSim } from '../store.jsx';
import { BRFSS, RESIDENT, RESIDENTS, categoryLabel } from '../sim/residents.js';
import { NEEDS } from '../sim/resources.js';
import { helpReceived } from '../sim/engine.js';
import { DIFFICULTIES, fmt, ranking, surveyBy, surveyTotals } from '../data/stats.js';
import { BarRank, Bars, ChartFrame, Heatmap } from '../components/charts.jsx';
import { ResidentHome } from '../components/ResidentHome.jsx';
import { HazardPicker } from '../components/SimControls.jsx';
import { DataChip, Figure, Section, Seg, SimChip, Stat, StatusDot, residentStatus } from '../components/ui.jsx';
import { LABELS, WithData, delta, scopeLabel } from './common.jsx';

// "What helped me": only shows once the simulation has done something for this person.
function HelpLine({ d, state, id }) {
  const h = helpReceived(d, state, id);
  if (!h.done.length && !h.coming.length) return null;
  const list = (xs) => xs.map((x) => x.toLowerCase()).join(', ');
  return (
    <span className="xs help-line">
      {h.done.length > 0 && <span><b>What helped:</b> {list(h.done)}</span>}
      {h.coming.length > 0 && <span><b>On the way:</b> {list(h.coming)}</span>}
    </span>
  );
}

function Gallery() {
  const sim = useSim();
  const { d, state } = sim;
  const sel = state.selected || 'maya';
  return (
    <Section id="home" title="Residents and their homes" chips={<SimChip>Fictional people</SimChip>}
      intro="Six residents stand for the six BRFSS difficulty questions. Four more show needs the survey does not ask about separately. Select a person, then select objects in their home.">
      <div className="people" role="group" aria-label="Choose a resident">
        {RESIDENTS.map((r, i) => (
          <button key={r.id} type="button" className="person" aria-pressed={sel === r.id} onClick={() => sim.select(r.id)}>
            <span className="figbox" style={{ '--i': i }}><Figure kind={r.figure} /></span>
            <span className="person-name">{r.name}</span>
            <span className="xs muted">{categoryLabel(r)}</span>
            <StatusDot status={residentStatus(d, r.id)} />
            <HelpLine d={d} state={state} id={r.id} />
          </button>
        ))}
      </div>
      <ResidentStory id={sel} />
    </Section>
  );
}

function ResidentStory({ id }) {
  const r = RESIDENT[id];
  const { d } = useSim();
  const needs = d.residents[id].needs;
  return (
    <div className="grid g-wide" style={{ alignItems: 'start' }}>
      <ResidentHomeBound id={id} />
      <article className="card stack">
        <div className="row"><h3 className="chart-title">{r.name}, {r.age}</h3></div>
        <p className="small text-2">{r.role}</p>
        <p className="small">{r.story}</p>
        <dl className="stack small" style={{ gap: 8, margin: 0 }}>
          <div><dt className="muted xs">Category</dt><dd style={{ margin: 0 }}>{r.brfss.length ? r.brfss.map((b) => `BRFSS: ${BRFSS[b].question}`).join('; ') : 'Simulation profile, not a BRFSS category'}</dd></div>
          <div><dt className="muted xs">Strengths</dt><dd style={{ margin: 0 }}>{r.strengths}</dd></div>
          <div><dt className="muted xs">Prefers</dt><dd style={{ margin: 0 }}>{r.prefers}</dd></div>
          <div><dt className="muted xs">Current needs</dt><dd style={{ margin: 0 }}>
            {needs.length ? <span className="row" style={{ gap: 4 }}>{needs.map((n) => <span key={n} className="chip">{NEEDS[n].label}</span>)}</span> : 'None right now'}
          </dd></div>
        </dl>
      </article>
    </div>
  );
}

function ResidentHomeBound({ id }) {
  // routes and comms live on other pages; the home links there through the hash router
  return <ResidentHome id={id} onRoute={() => { window.location.hash = '#/action-planner?tab=map'; }} onComms={() => { window.location.hash = '#/preparedness?tab=comms'; }} />;
}

function Compare() {
  const sim = useSim();
  const { d, state } = sim;
  const hz = state.hazards[0] || 'calm';
  return (
    <Section title="One emergency, ten experiences" chips={<SimChip />} intro="The same event affects each person differently. Choose an emergency to compare what each resident says and needs.">
      <HazardPicker compact />
      <div className="table-wrap" role="region" aria-label="Residents compared by emergency" tabIndex={0}>
        <table className="table">
          <thead><tr><th scope="col">Resident</th><th scope="col">Status</th><th scope="col">In their words</th><th scope="col">Needs now</th></tr></thead>
          <tbody>
            {RESIDENTS.map((r) => (
              <tr key={r.id} className={state.selected === r.id ? 'sel' : ''}>
                <td><button type="button" className="btn sm ghost" onClick={() => sim.select(r.id)}>{r.name}</button><div className="xs muted">{categoryLabel(r)}</div></td>
                <td><StatusDot status={residentStatus(d, r.id)} /></td>
                <td className="small">{r.reactions[hz]}</td>
                <td className="small">{d.residents[r.id].needs.map((n) => NEEDS[n].label).join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function Evidence({ data }) {
  const { filters, set } = useFilters();
  const { survey, tables, meta } = data;
  const { year, state, age, income } = filters;
  const [need, setNeed] = useState('mobility');
  const scope = { state, age, income };
  const s = useMemo(() => surveyTotals(survey.rows, year, state, age, income), [survey, year, state, age, income]);
  const prev = useMemo(() => (year === 2023 ? surveyTotals(survey.rows, 2022, state, age, income) : null), [survey, year, state, age, income]);
  const byState = useMemo(() => surveyBy(survey.rows, year, 'state', { age, income }), [survey, year, age, income]);
  const byAge = useMemo(() => surveyBy(survey.rows, year, 'age_group', { state, income }), [survey, year, state, income]);
  const byIncome = useMemo(() => surveyBy(survey.rows, year, 'income_group', { state, age }), [survey, year, state, age]);
  const brfss = meta.periods.brfss[String(year)];
  const pick = (code) => set({ state: code === state ? 'All' : code });
  const diffRows = DIFFICULTIES.map((m) => ({ difficulty: LABELS[m], pct: s[`${m}_pct`], n: s[`${m}_n`] }));
  const ageRows = byAge.flatMap((g) => ['mobility', 'cognitive', 'hearing', 'vision'].map((m) => ({ age: g.age_group, difficulty: LABELS[m], pct: g[`${m}_pct`] })));
  const ageOrder = survey.age.filter((a) => byAge.some((g) => g.age_group === a));
  const incOrder = survey.income.filter((a) => byIncome.some((g) => g.income_group === a));
  const needRank = ranking(byState, 'state', `${need}_pct`, state, 15, fmt.pct1);
  const multiRank = ranking(byState, 'state', 'multiple_pct', state, 15, fmt.pct1);
  const top15 = [...byState].sort((a, b) => (b.any_disability_pct ?? 0) - (a.any_disability_pct ?? 0)).slice(0, 15);
  const sex = tables.q06.filter((r) => r.year === year && r.indicator === (need === 'any' ? 'any_disability' : need));
  const sexRows = sex.length ? sex : tables.q06.filter((r) => r.year === year && r.indicator === 'any_disability');
  const cols = (key, label, f = fmt.pct1) => [{ key: 'state', label: 'State' }, { key, label, num: true, format: f }];
  return (
    <Section id="evidence" title="What the survey shows" chips={<DataChip />} intro={`${scopeLabel(filters)} · BRFSS ${year}, weighted estimates of adults.`}>
      <div className="grid g3">
        {DIFFICULTIES.map((m) => <Stat key={m} label={`${LABELS[m]}: ${BRFSS[m].short.toLowerCase()}`} value={fmt.pct1(s[`${m}_pct`])} note={prev ? delta(s[`${m}_pct`], prev[`${m}_pct`]) : `${fmt.int(s[`${m}_n`])} responses`} />)}
      </div>
      <ChartFrame title="Prevalence by difficulty" finding={`${[...diffRows].sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))[0].difficulty} is the most reported difficulty`} source="CDC BRFSS" period={brfss}
        rows={diffRows} columns={[{ key: 'difficulty', label: 'Difficulty' }, { key: 'pct', label: 'Weighted %', num: true, format: fmt.pct1 }, { key: 'n', label: 'Responses', num: true, format: fmt.int }]}
        explain="Each bar is the weighted share of adults answering yes to that question. One person can answer yes to several, so the bars do not add up to the any-disability figure.">
        <Bars rows={diffRows} x="difficulty" y="pct" label="Weighted share" format={fmt.pct1} highlight={LABELS[need]} />
      </ChartFrame>
      <div className="row"><span className="small text-2">Focus difficulty</span>
        <Seg label="Focus difficulty" value={need} onChange={setNeed} options={DIFFICULTIES.map((m) => ({ value: m, label: LABELS[m] }))} /></div>
      <div className="grid g2">
        <ChartFrame title={`${LABELS[need]} by state`} finding={needRank.finding} source="CDC BRFSS" period={brfss} rows={byState} columns={cols(`${need}_pct`, `${LABELS[need]} %`)} selected={state} selKey="state">
          <BarRank rows={needRank.shown} x="state" y={`${need}_pct`} selected={state} onPick={pick} label={LABELS[need]} format={fmt.pct1} />
        </ChartFrame>
        <ChartFrame title="Two or more difficulties by state" finding={multiRank.finding} source="CDC BRFSS" period={brfss} rows={byState} columns={cols('multiple_pct', 'Two or more %')} selected={state} selKey="state">
          <BarRank rows={multiRank.shown} x="state" y="multiple_pct" selected={state} onPick={pick} label="Two or more difficulties" format={fmt.pct1} />
        </ChartFrame>
      </div>
      <div className="grid g2">
        <ChartFrame title="Difficulties by age group" finding="Mobility rises most steeply with age" source="CDC BRFSS" period={brfss}
          rows={ageRows} columns={[{ key: 'age', label: 'Age' }, { key: 'difficulty', label: 'Difficulty' }, { key: 'pct', label: '%', num: true, format: fmt.pct1 }]}>
          <Bars rows={ageRows} x="age" y="pct" series="difficulty" order={ageOrder} label="Weighted share" format={fmt.pct1} />
        </ChartFrame>
        <ChartFrame title={`${LABELS[need]} by household income`} finding={byIncome.length ? `${fmt.pct1(byIncome.find((g) => g.income_group === incOrder[0])?.[`${need}_pct`])} in the lowest band against ${fmt.pct1(byIncome.find((g) => g.income_group === incOrder[incOrder.length - 1])?.[`${need}_pct`])} in the highest` : ''}
          source="CDC BRFSS" period={brfss} rows={byIncome} columns={[{ key: 'income_group', label: 'Income' }, { key: `${need}_pct`, label: '%', num: true, format: fmt.pct1 }]}>
          <Bars rows={byIncome} x="income_group" y={`${need}_pct`} order={incOrder} label={LABELS[need]} format={fmt.pct1} />
        </ChartFrame>
      </div>
      <ChartFrame title="Difficulty profile of the 15 highest-prevalence places" finding="Darker cells are higher within this table" source="CDC BRFSS" period={brfss}
        rows={top15} columns={[{ key: 'state', label: 'State' }, ...DIFFICULTIES.map((m) => ({ key: `${m}_pct`, label: LABELS[m], num: true, format: fmt.pct1 }))]}>
        <Heatmap rows={top15} cols={DIFFICULTIES} cell={(r, c) => r[`${c}_pct`]} rowLabel="state" colLabels={DIFFICULTIES.map((m) => LABELS[m])} format={fmt.pct1} onPickRow={pick} selectedRow={state} />
      </ChartFrame>
      <ChartFrame title={`${LABELS[sex.length ? need : 'any_disability']} by sex`} finding="Saved Spark query q06, all states" source="CDC BRFSS" period={brfss}
        rows={sexRows} columns={[{ key: 'segment', label: 'Sex' }, { key: 'prevalence_pct', label: '%', num: true, format: fmt.pct1 }, { key: 'valid_responses', label: 'Responses', num: true, format: fmt.int }]}>
        <Bars rows={sexRows} x="segment" y="prevalence_pct" label="Weighted share" format={fmt.pct1} />
      </ChartFrame>
    </Section>
  );
}

export default function Disability() {
  return (
    <>
      <Gallery />
      <Compare />
      <WithData names={['survey', 'tables', 'meta']}>{(data) => <Evidence data={data} />}</WithData>
    </>
  );
}
