import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { useFilters, useSim } from '../store.jsx';
import { RESIDENTS } from '../sim/residents.js';
import { categoryLabel } from '../sim/residents.js';
import { fmt, powerTotals, powerTrend, ranking, surveyBy, surveyTotals } from '../data/stats.js';
import { BarRank, ChartFrame, DataTable, LineChart, StateMap } from '../components/charts.jsx';
import { HazardPicker, Timeline, ActivityFeed } from '../components/SimControls.jsx';
import { DataChip, Figure, I, Section, SimChip, Stat, StatusDot, residentStatus } from '../components/ui.jsx';
import { CityStage, LABELS, MONTHS, WithData, delta, scopeLabel } from './common.jsx';

function Situation({ go }) {
  const { d, state } = useSim();
  const open = d.requests.filter((q) => q.status === 'open');
  const urgent = open.filter((q) => q.urgent).length;
  const dark = Object.values(d.districts).filter((v) => !v).length;
  const closed = Object.values(d.roads.edges || {}).filter((e) => !e.open).length;
  return (
    <Section title="The city right now" chips={<SimChip />} intro="Choose an emergency, then play the timeline. Select a resident or a building in the scene to learn more."
      actions={<button type="button" className="btn primary" onClick={() => go('action-planner', 'mission')}>Coordinate the response{I(ArrowRight)}</button>}>
      <div className="grid g-wide" style={{ alignItems: 'start' }}>
        <div className="stack">
          <HazardPicker />
          <CityStage onResident={() => {}} />
          <Timeline />
        </div>
        <div className="stack">
          <div className="grid g2">
            <Stat label="Open requests" value={open.length} note={urgent ? `${urgent} urgent` : 'None urgent'} />
            <Stat label="Supported" value={`${d.progress.supported} of ${d.progress.total}`} note={`${d.progress.enroute} on the way`} />
            <Stat label="Districts without power" value={`${dark} of 4`} note={d.gridAll ? 'Grid fully on' : 'Generators and batteries in use'} />
            <Stat label="Roads closed" value={closed} note={state.hazards.length ? 'From active hazards' : 'Calm day'} />
          </div>
          <div className="card stack" style={{ padding: 16 }}>
            <h3 className="chart-title">Activity</h3>
            <ActivityFeed max={10} />
          </div>
        </div>
      </div>
    </Section>
  );
}

function Residents({ go }) {
  const sim = useSim();
  return (
    <Section title="Residents" chips={<SimChip>Fictional people</SimChip>} intro="Ten composite residents written for training. Select one to see their needs, or enter their home on the Disability page.">
      <div className="people">
        {RESIDENTS.map((r) => (
          <button key={r.id} type="button" className="person" aria-pressed={sim.state.selected === r.id}
            onClick={() => { sim.select(r.id); go('disability', null, 'home'); }}>
            <span className="figbox"><Figure kind={r.figure} /></span>
            <span className="person-name">{r.name}</span>
            <span className="xs muted">{categoryLabel(r)}</span>
            <StatusDot status={residentStatus(sim.d, r.id)} />
          </button>
        ))}
      </div>
    </Section>
  );
}

function Evidence({ data, go }) {
  const { filters, set } = useFilters();
  const { survey, power_state: power, tables, findings, meta } = data;
  const { year, state, age, income, month } = filters;
  const s = useMemo(() => surveyTotals(survey.rows, year, state, age, income), [survey, year, state, age, income]);
  const prev = useMemo(() => (year === 2023 ? surveyTotals(survey.rows, 2022, state, age, income) : null), [survey, year, state, age, income]);
  const p = useMemo(() => powerTotals(power.month, power.annual, year, month, state), [power, year, month, state]);
  const pPrev = useMemo(() => (year === 2023 ? powerTotals(power.month, power.annual, 2022, month, state) : null), [power, year, month, state]);
  const byState = useMemo(() => surveyBy(survey.rows, year, 'state', { age, income }), [survey, year, age, income]);
  const trend = useMemo(() => powerTrend(power.month, year, state), [power, year, state]);
  const rank = ranking(byState, 'state', 'any_disability_pct', state, 15, fmt.pct1);
  const q18 = tables.q18.filter((r) => r.year === year).sort((a, b) => b.dependency_rate - a.dependency_rate);
  const pick = (code) => set({ state: code === state ? 'All' : code });
  const brfss = meta.periods.brfss[String(year)];
  const depDelta = pPrev && p.dependent != null && pPrev.dependent ? `${fmt.signed((100 * (p.dependent - pPrev.dependent)) / pPrev.dependent)} vs ${MONTHS[month - 1]} 2022` : null;
  return (
    <>
      <Section id="evidence" title="The research evidence" chips={<DataChip />}
        intro={`${scopeLabel(filters)} · BRFSS ${year} · emPOWER ${MONTHS[month - 1]} ${year}. Filters in the sidebar change these figures and never the simulation.`}>
        <div className="lead-strip card" style={{ padding: 0 }}>
          <div>
            <span className="stat-label">Adults reporting any disability</span>
            <span className="lead-figure">{fmt.pct1(s.any_disability_pct)}</span>
            <span className="stat-note">{prev ? delta(s.any_disability_pct, prev.any_disability_pct) : 'First release year in scope'} · {fmt.int(s.any_disability_n)} usable responses</span>
          </div>
          <div>
            <span className="stat-label">Medicare beneficiaries using electricity-dependent equipment</span>
            <span className="stat-value num">{fmt.int(p.dependent)}</span>
            <span className="stat-note">{depDelta || `${p.reporting} states and territories reporting`}</span>
          </div>
          <div>
            <span className="stat-label">Share of Medicare beneficiaries</span>
            <span className="stat-value num">{fmt.pct2(p.rate)}</span>
            <span className="stat-note">Where both counts are published</span>
          </div>
          <div>
            <span className="stat-label">Change since previous December</span>
            <span className="stat-value num">{fmt.signed(p.growth)}</span>
            <span className="stat-note">{year === 2022 ? 'December 2021 to December 2022' : 'December 2022 to December 2023'}</span>
          </div>
        </div>
        <div className="grid g4">
          {['mobility', 'cognitive', 'hearing', 'vision'].map((m) => (
            <Stat key={m} label={LABELS[m]} value={fmt.pct1(s[`${m}_pct`])} note={prev ? delta(s[`${m}_pct`], prev[`${m}_pct`]) : `${fmt.int(s[`${m}_n`])} responses`} />
          ))}
        </div>
        <div className="grid g2">
          <ChartFrame title="Where adults report a disability" finding={rank.finding} source="CDC BRFSS, weighted" period={brfss}
            rows={byState} columns={[{ key: 'state', label: 'State' }, { key: 'any_disability_pct', label: 'Any disability %', num: true, format: fmt.pct1 }, { key: 'any_disability_n', label: 'Responses', num: true, format: fmt.int }]}
            selected={state} selKey="state" explain="Darker amber means a higher weighted share of adults answering yes to at least one of the six difficulty questions. Select a state to filter every chart. Small territories have fewer responses, so their estimates are less certain.">
            <StateMap rows={byState} value="any_disability_pct" selected={state} onPick={pick} label="Any disability" format={fmt.pct1} />
          </ChartFrame>
          <ChartFrame title="Highest estimates" finding={`${rank.total} places with an estimate`} source="CDC BRFSS" period={brfss}>
            <BarRank rows={rank.shown} x="state" y="any_disability_pct" selected={state} onPick={pick} label="Any disability" format={fmt.pct1} />
          </ChartFrame>
        </div>
        <ChartFrame title="Beneficiaries relying on powered equipment, month by month" finding={trend.length ? `${fmt.int(trend[trend.length - 1].dependent)} in December ${year}` : ''}
          source="HHS emPOWER" period={meta.periods.empower} rows={trend} columns={[{ key: 'date', label: 'Month' }, { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int }]}
          explain="Each point is one monthly emPOWER snapshot. Counts include Medicare beneficiaries only, so they understate everyone who relies on powered equipment.">
          <LineChart rows={trend} x="date" y="dependent" label="Beneficiaries" format={fmt.int} marker={`${year}-${String(month).padStart(2, '0')}`} />
        </ChartFrame>
        <p className="readout">
          {state === 'All' ? `Across the published scope, ${fmt.pct1(s.any_disability_pct)} of adults reported a disability in ${year}, and ${fmt.int(p.dependent)} Medicare beneficiaries relied on electricity-dependent equipment in ${MONTHS[month - 1]}.`
            : `In ${state}, ${fmt.pct1(s.any_disability_pct)} of adults reported a disability in ${year}; ${fmt.int(p.dependent)} beneficiaries (${fmt.pct2(p.rate)} of Medicare) relied on powered equipment in ${MONTHS[month - 1]}.`}
        </p>
      </Section>
      <Section title="Where both measures are high" chips={<DataChip />} intro="States above the median on both disability prevalence and the equipment-dependency rate (the dashboard's priority table).">
        <ChartFrame title={`Priority states, ${year}`} finding={q18.length ? `${q18.length} states are above both medians` : 'No state is above both medians'} source="BRFSS + emPOWER December" period={`${year}`}
          rows={q18} columns={[{ key: 'state', label: 'State' }, { key: 'any_disability_pct', label: 'Any disability %', num: true, format: fmt.pct1 }, { key: 'dependency_rate', label: 'Dependency rate', num: true, format: fmt.pct2 }, { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int }]}>
          <DataTable rows={q18} selected={state} selKey="state" columns={[{ key: 'state', label: 'State' }, { key: 'any_disability_pct', label: 'Any disability %', num: true, format: fmt.pct1 }, { key: 'dependency_rate', label: 'Dependency rate', num: true, format: fmt.pct2 }, { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int }]} />
        </ChartFrame>
      </Section>
      <Section title="What the research found" chips={<DataChip />} actions={<button type="button" className="btn" onClick={() => go('insights')}>All findings{I(ArrowRight)}</button>}>
        <div className="grid g3">
          {findings.slice(0, 3).map((f) => (
            <article key={f.title} className="card stack">
              <h3 className="chart-title">{f.title}</h3>
              <p className="small">{f.observation}</p>
              <p className="small text-2">{f.action}</p>
              <p className="xs muted">{f.limitation}</p>
            </article>
          ))}
        </div>
      </Section>
    </>
  );
}

export default function Overview({ go }) {
  return (
    <>
      <Situation go={go} />
      <Residents go={go} />
      <WithData names={['survey', 'power_state', 'tables', 'findings', 'meta']}>{(data) => <Evidence data={data} go={go} />}</WithData>
    </>
  );
}
