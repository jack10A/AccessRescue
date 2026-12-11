import { useMemo, useState } from 'react';
import { useFilters, useSim } from '../store.jsx';
import { fmt, ranking, surveyBy, surveyTotals } from '../data/stats.js';
import { BarRank, Bars, ChartFrame, Scatter, StateMap } from '../components/charts.jsx';
import { Hospital, ROOMS } from '../components/Scenes.jsx';
import { DataChip, Section, SimChip, Stat } from '../components/ui.jsx';
import { WithData, delta, scopeLabel } from './common.jsx';

function Ward() {
  const { d, state } = useSim();
  const [sel, setSel] = useState('er');
  const grid = d.districts.north;
  const backup = state.config.hospitalBackup;
  const room = ROOMS.find((r) => r.id === sel);
  const ambulances = d.assignments.filter((a) => a.resource === 'ambulance');
  let title; let body; let status;
  if (room) {
    const on = room.id === 'gen' ? !grid && backup : grid || (backup && room.critical);
    title = room.name; body = room.text;
    status = room.id === 'gen' ? (backup ? (grid ? 'Standing by: main power is on' : 'Running: carrying the critical circuits') : 'Not configured in this scenario')
      : on ? (grid ? 'On main power' : 'On the backup critical circuit') : 'Dark: not on the critical circuit, or no backup configured';
  } else if (sel === 'elevator') {
    title = 'Patient lift'; status = grid || backup ? 'Working' : 'Out of service';
    body = 'Hospitals keep at least one lift on backup power so patients on stretchers and wheelchair users can move between floors. Without it, staff carry people by evacuation chair.';
  } else {
    title = 'Ambulance bay'; status = `${ambulances.length} simulated ambulance dispatches so far`;
    body = 'The covered bay has a step-free entrance into the emergency department. In this simulation, ambulances are a limited resource you dispatch from the Action planner.';
  }
  return (
    <Section title="Virtual hospital" chips={<SimChip />} intro="Simulate a blackout in the North district and see which rooms stay on the critical circuit. Remove the backup generator to compare. Select any room.">
      <div className="grid g-wide" style={{ alignItems: 'start' }}>
        <Hospital selected={sel} onSelect={setSel} />
        <article className="card stack" aria-live="polite">
          <h3 className="chart-title">{title}</h3>
          <p className="small"><span className="muted">Now · </span>{status}</p>
          <p className="small text-2">{body}</p>
          <p className="note sim">Room layout and circuits are a simplified illustration, not a specific hospital’s design.</p>
        </article>
      </div>
    </Section>
  );
}

function Evidence({ data }) {
  const { filters, set } = useFilters();
  const { survey, tables, meta } = data;
  const { year, state, age, income } = filters;
  const s = useMemo(() => surveyTotals(survey.rows, year, state, age, income), [survey, year, state, age, income]);
  const prev = useMemo(() => (year === 2023 ? surveyTotals(survey.rows, 2022, state, age, income) : null), [survey, year, state, age, income]);
  const byState = useMemo(() => surveyBy(survey.rows, year, 'state', { age, income }), [survey, year, age, income]);
  const byIncome = useMemo(() => surveyBy(survey.rows, year, 'income_group', { state, age }), [survey, year, state, age]);
  const incOrder = survey.income.filter((a) => byIncome.some((g) => g.income_group === a));
  const brfss = meta.periods.brfss[String(year)];
  const pick = (code) => set({ state: code === state ? 'All' : code });
  const rank = ranking(byState, 'state', 'cost_barrier_pct', state, 15, fmt.pct1);
  const q17 = tables.q17.filter((r) => r.year === year);
  const q16 = tables.q16.filter((r) => r.year === year);
  const withD = q17.find((r) => r.disability_status !== 'No reported disability');
  const without = q17.find((r) => r.disability_status === 'No reported disability');
  return (
    <Section id="evidence" title="Cost as a barrier to care" chips={<DataChip />} intro={`${scopeLabel(filters)} · BRFSS ${year}: adults who needed to see a doctor in the past year but could not because of cost.`}>
      <div className="grid g3">
        <Stat label="Skipped care because of cost" value={fmt.pct1(s.cost_barrier_pct)} note={prev ? delta(s.cost_barrier_pct, prev.cost_barrier_pct) : `${fmt.int(s.cost_barrier_n)} responses`} />
        <Stat label="Adults with a disability" value={fmt.pct1(withD?.cost_barrier_pct)} note={withD && without ? `${(withD.cost_barrier_pct / without.cost_barrier_pct).toFixed(1)} times the rate without a disability` : 'All states'} />
        <Stat label="Adults without a reported disability" value={fmt.pct1(without?.cost_barrier_pct)} note="All states, saved Spark query q17" />
      </div>
      <div className="grid g2">
        <ChartFrame title="Cost barrier by state" finding={rank.finding} source="CDC BRFSS" period={brfss} selected={state} selKey="state"
          rows={byState} columns={[{ key: 'state', label: 'State' }, { key: 'cost_barrier_pct', label: 'Cost barrier %', num: true, format: fmt.pct1 }]}>
          <StateMap rows={byState} value="cost_barrier_pct" selected={state} onPick={pick} label="Cost barrier" format={fmt.pct1} />
        </ChartFrame>
        <ChartFrame title="Highest cost barrier" finding={`${rank.total} places with an estimate`} source="CDC BRFSS" period={brfss}>
          <BarRank rows={rank.shown} x="state" y="cost_barrier_pct" selected={state} onPick={pick} label="Cost barrier" format={fmt.pct1} />
        </ChartFrame>
      </div>
      <div className="grid g2">
        <ChartFrame title="Cost barrier by household income" finding="Lower income bands report the barrier more often" source="CDC BRFSS" period={brfss}
          rows={byIncome} columns={[{ key: 'income_group', label: 'Income' }, { key: 'cost_barrier_pct', label: '%', num: true, format: fmt.pct1 }]}>
          <Bars rows={byIncome} x="income_group" y="cost_barrier_pct" order={incOrder} label="Cost barrier" format={fmt.pct1} />
        </ChartFrame>
        <ChartFrame title="By disability status" finding={withD && without ? `${fmt.pct1(withD.cost_barrier_pct)} with a disability against ${fmt.pct1(without.cost_barrier_pct)} without` : ''}
          source="CDC BRFSS, saved Spark query q17" period={brfss}
          rows={q17} columns={[{ key: 'disability_status', label: 'Status' }, { key: 'cost_barrier_pct', label: '%', num: true, format: fmt.pct1 }, { key: 'respondents', label: 'Respondents', num: true, format: fmt.int }]}>
          <Bars rows={q17} x="disability_status" y="cost_barrier_pct" label="Cost barrier" format={fmt.pct1} highlight={withD?.disability_status} />
        </ChartFrame>
      </div>
      <ChartFrame title="Mobility difficulty against cost barrier, states above both medians" finding={`${q16.length} states are above the median on both`} source="CDC BRFSS, saved Spark query q16" period={brfss}
        rows={q16} columns={[{ key: 'state', label: 'State' }, { key: 'mobility_pct', label: 'Mobility %', num: true, format: fmt.pct1 }, { key: 'cost_barrier_pct', label: 'Cost barrier %', num: true, format: fmt.pct1 }]}
        explain="Each dot is a state where both the mobility estimate and the cost-barrier estimate are above the national median. These places combine access needs with affordability problems.">
        <Scatter rows={q16} x="mobility_pct" y="cost_barrier_pct" name="state" xLabel="Mobility difficulty" yLabel="Cost barrier" highlight={state} onPick={pick} />
      </ChartFrame>
    </Section>
  );
}

export default function Healthcare() {
  return (
    <>
      <Ward />
      <WithData names={['survey', 'tables', 'meta']}>{(data) => <Evidence data={data} />}</WithData>
    </>
  );
}
