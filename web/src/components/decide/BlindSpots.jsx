import { useMemo } from 'react';
import { fmt } from '../../data/stats.js';
import { BANDS, QUADRANT_LABEL, annotate, byState, quadrant, seriesIndex } from '../../decide/blindspots.js';
import { Bars, ChartFrame, DataTable, Scatter } from '../charts.jsx';
import { Section, Stat } from '../ui.jsx';
import { int, pct } from './shared.jsx';

const PALETTE = { 'Fairly stable': 'var(--accent)', 'Some uncertainty': 'var(--flood)', 'Fragile estimate': 'var(--amber)', 'Very fragile': 'var(--coral)' };

export default function BlindSpots({ data }) {
  const rows = useMemo(() => data.county_december.filter((c) => c.year === 2023), [data.county_december]);
  const history = useMemo(() => seriesIndex([
    { year: 2022, rows: data.county_month_2022.rows },
    { year: 2023, rows: data.county_month_2023.rows },
  ]), [data]);
  const scored = useMemo(() => annotate(rows, history), [rows, history]);
  const tagged = useMemo(() => quadrant(scored), [scored]);
  const states = useMemo(() => byState(tagged.rows).filter((s) => s.counties >= 5), [tagged]);

  const fragile = scored.filter((r) => r.uncertainty >= 50).length;
  const noHistory = scored.filter((r) => !r.history?.months).length;
  const smallBase = scored.filter((r) => (r.medicare ?? 0) < 1000).length;
  const median = tagged.uncertaintyMedian ?? 0;
  const bands = BANDS.map((b) => ({ band: b.label, counties: scored.filter((r) => r.band === b.label).length }));

  const sample = useMemo(() => {
    const byVol = [...scored].sort((a, b) => b.dependent - a.dependent).slice(0, 420);
    const byUn = [...scored].sort((a, b) => b.uncertainty - a.uncertainty).slice(0, 220);
    const map = new Map();
    for (const c of [...byVol, ...byUn]) map.set(c.county_fips, c);
    return [...map.values()].map((c) => ({ ...c, name: c.county_label }));
  }, [scored]);

  const verify = tagged.rows
    .filter((r) => r.dependency_rate != null && r.uncertainty >= 50)
    .sort((a, b) => b.uncertainty - a.uncertainty || b.dependency_rate - a.dependency_rate)
    .slice(0, 12);

  const columns = [
    { key: 'county_label', label: 'County' }, { key: 'state', label: 'State' },
    { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int },
    { key: 'medicare', label: 'Base', num: true, format: fmt.int },
    { key: 'dependency_rate', label: 'Rate', num: true, format: fmt.pct2 },
    { key: 'uncertainty', label: 'Uncertainty', num: true, format: (v) => `${v}/100` },
    { key: 'months', label: 'Months published', num: true, format: (v, r) => r.history?.months ?? 0 },
  ];

  return (
    <>
      <Section title="Where our own numbers are weakest" intro="Ranking counties is easy. Knowing how much to trust each county's number is harder, and it is exactly what a planning table usually hides. This view scores the evidence behind the estimate, never the need.">
        <div className="grid g4">
          <Stat label="Fragile estimates" value={int(fragile)} note={`of ${scored.length.toLocaleString('en-US')} published counties (score 50+)`} />
          <Stat label="No monthly history" value={int(noHistory)} note="In the December file, absent from both monthly series" />
          <Stat label="Below the 1,000 base" value={int(smallBase)} note="Excluded from every rate ranking" />
          <Stat label="Median uncertainty" value={`${Math.round(median)}/100`} note="Half of counties are above this line" />
        </div>

        <div className="grid g2">
          <ChartFrame
            title="Need against certainty"
            finding={`The fragile counties are mostly small: ${fragile} of ${scored.length.toLocaleString('en-US')} score 50 or more, and all of them are also missing from the monthly series. A December rate for them can move by several points.`}
            meaning="Points to the right need attention. Points high on the chart need verification before you rank them."
            source="HHS emPOWER, December 2023, with 24 monthly snapshots"
            period="2023"
            rows={sample} columns={columns}
            explain="Uncertainty combines missing monthly history, a base below 1,000 Medicare beneficiaries, the sampling noise of the rate and an unusually restless series. It is a transparent rule, not a statistical model with intervals."
          >
            <Scatter rows={sample} x="dependency_rate" y="uncertainty" name="county_label" color="band" domain={BANDS.map((b) => b.label)} palette={Object.values(PALETTE)} xLabel="Dependency rate" yLabel="Uncertainty score" />
          </ChartFrame>
          <ChartFrame
            title="How many counties fall in each band"
            finding={`${bands[0].counties.toLocaleString('en-US')} counties are fairly stable; ${bands[bands.length - 1].counties} are very fragile.`}
            source="HHS emPOWER" rows={bands} columns={[{ key: 'band', label: 'Band' }, { key: 'counties', label: 'Counties', num: true }]}
          >
            <Bars rows={bands} x="band" y="counties" label="Counties" format={fmt.int} />
          </ChartFrame>
        </div>

        <div className="grid g2">
          <ChartFrame
            title="Fragile estimates with a published rate"
            finding="These counties score 50 or more on uncertainty. Most have a base below 1,000 Medicare beneficiaries, so the rate is shown but must not be ranked on alone."
            source="HHS emPOWER, December 2023" period="2023"
            rows={verify} columns={columns}
          >
            <DataTable rows={verify} columns={columns} max={12} />
          </ChartFrame>
          <ChartFrame
            title="States where the weak estimates sit"
            finding={states[0] ? `${states[0].state} has the largest share of published beneficiaries in fragile counties: ${pct(states[0].fragileShare)}.` : ''}
            source="HHS emPOWER" period="2023" rows={states.slice(0, 10)}
            explain="States and territories with fewer than five published counties are left out of this table: one or two fragile counties would otherwise look like a state-wide pattern."
            columns={[{ key: 'state', label: 'State' }, { key: 'fragile', label: 'Fragile counties', num: true }, { key: 'noHistory', label: 'No history', num: true }, { key: 'fragileShare', label: 'Share of beneficiaries', num: true, format: fmt.pct1 }]}
          >
            <DataTable rows={states.slice(0, 10)} columns={[{ key: 'state', label: 'State' }, { key: 'fragile', label: 'Fragile counties', num: true }, { key: 'noHistory', label: 'No history', num: true }, { key: 'fragileShare', label: 'Share of beneficiaries', num: true, format: fmt.pct1 }]} max={10} />
          </ChartFrame>
        </div>

        <div className="grid g4">
          {['double', 'hidden', 'verify', 'lower'].map((k) => (
            <div key={k} className="card stack" style={{ gap: 4 }}>
              <span className="stat-label">{QUADRANT_LABEL[k]}</span>
              <span className="stat-value">{int(tagged.counts[k] ?? 0)}</span>
              <span className="stat-note">counties</span>
            </div>
          ))}
        </div>

        <details className="more">
          <summary>How the uncertainty score is built</summary>
          <ul className="small text-2">
            <li><b>No monthly history</b> — up to 40 points. A county in the December file but absent from the 24-month series cannot have its trend checked.</li>
            <li><b>Base below 1,000 Medicare beneficiaries</b> — up to 35 points. This is the same rule that keeps such counties out of rate rankings.</li>
            <li><b>Sampling noise</b> — up to 25 points, from a binomial relative standard error on the published base.</li>
            <li><b>Restless series</b> — up to 10 points when the count moves by more than 3% a month, on median.</li>
            <li><b>No community profile</b> — 5 points.</li>
          </ul>
          <p className="small text-2">This is a transparent planning heuristic, not a confidence interval. BRFSS design effects and the emPOWER suppression rules are not public at county level, so the score deliberately avoids false precision.</p>
        </details>
      </Section>
    </>
  );
}
