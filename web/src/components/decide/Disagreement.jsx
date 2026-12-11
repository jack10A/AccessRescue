import { useMemo } from 'react';
import { useFilters } from '../../store.jsx';
import { fmt } from '../../data/stats.js';
import { QUADRANTS, headline, stateStories } from '../../decide/disagreement.js';
import { ChartFrame, DataTable, Scatter } from '../charts.jsx';
import { Section, Stat } from '../ui.jsx';
import { int, pct } from './shared.jsx';

const COLS = [
  { key: 'state', label: 'State' },
  { key: 'disability', label: 'Any disability (BRFSS)', num: true, format: fmt.pct1 },
  { key: 'dependency', label: 'Equipment dependency (emPOWER)', num: true, format: fmt.pct2 },
  { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int },
  { key: 'gap', label: 'Gap (standard deviations)', num: true, format: (v) => (v >= 0 ? '+' : '') + v.toFixed(2) },
  { key: 'quadrant_label', label: 'Reading' },
];

export default function Disagreement({ data }) {
  const { filters } = useFilters();
  const year = filters.year;
  const rows = useMemo(() => stateStories(data.survey.rows, data.power_state.month, { year, month: 12 }), [data, year]);
  const counts = useMemo(() => rows.reduce((acc, r) => { acc[r.quadrant] = (acc[r.quadrant] ?? 0) + 1; return acc; }, {}), [rows]);
  const biggest = rows.slice(0, 12);

  return (
    <Section title="Two sources, two stories" intro="BRFSS asks adults whether they have a difficulty. emPOWER counts Medicare beneficiaries whose equipment needs power. They answer different questions, so they should not agree everywhere. Where they disagree is a place to ask why.">
      <p className="chart-finding">{headline(rows)}</p>
      <div className="grid g4">
        <Stat label="Both high" value={int(counts.double ?? 0)} note="Start here: need is visible in both sources" />
        <Stat label="Survey high, equipment low" value={int(counts.survey ?? 0)} note="Needs may not appear in equipment data" />
        <Stat label="Equipment high, survey low" value={int(counts.equipment ?? 0)} note="Check coverage, age structure and reporting" />
        <Stat label="States compared" value={rows.length} note={`BRFSS ${year} and emPOWER December ${year}`} />
      </div>

      <div className="grid g2">
        <ChartFrame
          title="Disability and equipment dependence move differently"
          finding={biggest[0] ? `${biggest[0].state} has the widest gap: ${pct(biggest[0].disability)} disability against ${pct(biggest[0].dependency, 2)} equipment dependency.` : ''}
          meaning="Each point is a state or territory. The dashed reading of the chart is not a score: it is a prompt to ask why one source is louder than the other."
          source="CDC BRFSS weighted estimates; HHS emPOWER December counts"
          period={`${year}`}
          rows={biggest} columns={COLS}
          explain="The gap is the difference between the two standardised ranks, in standard deviations. A positive gap means equipment dependence is high relative to reported disability; a negative gap means the reverse. The sources are never added together."
        >
          <Scatter rows={rows} x="disability" y="dependency" name="state" color="quadrant_label" xLabel="Any disability, BRFSS" yLabel="Equipment dependency, emPOWER" />
        </ChartFrame>
        <ChartFrame
          title="The twelve widest gaps"
          finding="A gap is not an error. It is a question with a testable answer: coverage, age, institutional settings or reporting."
          source="CDC BRFSS and HHS emPOWER" period={`${year}`} rows={biggest} columns={COLS}
        >
          <DataTable rows={biggest} columns={COLS} max={12} />
        </ChartFrame>
      </div>

      <div className="grid g4">
        {Object.entries(QUADRANTS).map(([k, q]) => (
          <div key={k} className="card stack" style={{ gap: 4 }}>
            <span className="stat-label">{q.label}</span>
            <span className="stat-value">{int(counts[k] ?? 0)}</span>
            <span className="stat-note">{q.note}</span>
          </div>
        ))}
      </div>

      <div className="card stack">
        <h3 className="chart-title">Why this is not a combined risk score</h3>
        <p className="small text-2">
          The two datasets count different people in different ways: one is a weighted survey of adults in a state; the other is a monthly count of Medicare beneficiaries using powered equipment in a county. Adding them would produce a number with no unit and no denominator. Comparing their ranks is defensible; summing them is not.
        </p>
      </div>
    </Section>
  );
}
