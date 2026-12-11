import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { fmt } from '../data/stats.js';
import { BarRank, BoxPlot, ChartFrame, DataTable } from '../components/charts.jsx';
import { DataChip, I, Section } from '../components/ui.jsx';
import { WithData } from './common.jsx';

const STAGES = [
  { id: 'source', label: 'Source files', text: 'Public CDC BRFSS annual releases (SAS transport files) and HHS emPOWER historical workbooks, downloaded unchanged.' },
  { id: 'bronze', label: 'Bronze', text: 'Raw records loaded into Spark with every column kept as text, partitioned by source and year. Nothing is dropped here.' },
  { id: 'silver', label: 'Silver', text: 'Typed and validated: codes 7 and 9 (don’t know, refused) become missing, impossible dates and identities are flagged, duplicates are checked.' },
  { id: 'gold', label: 'Gold', text: 'Weighted survey cube, state and county monthly series, the integrated table, clustering, backtest and simulations, saved as Parquet and JSON.' },
  { id: 'use', label: 'Recommendations', text: 'Findings, planning prompts and this web platform read only the Gold layer. Each figure keeps its source and reporting period.' },
];

function View({ q }) {
  const [stage, setStage] = useState('silver');
  const sources = [...new Set(q.quality.map((r) => r.source))];
  const [src, setSrc] = useState(sources[0]);
  const [qStage, setQStage] = useState('Silver');
  const missing = useMemo(() => q.quality.filter((r) => r.source === src && r.stage === qStage)
    .map((r) => ({ ...r, complete_pct: 100 - r.missing_pct, label: r.field })).sort((a, b) => b.missing_pct - a.missing_pct), [q, src, qStage]);
  const fields = [...new Set(q.iqr.map((r) => `${r.source} · ${r.field}`))];
  const [field, setField] = useState(fields[0]);
  const boxes = q.iqr.filter((r) => `${r.source} · ${r.field}` === field);
  const worst = missing[0];
  const s = STAGES.find((x) => x.id === stage);
  const stageCount = { source: q.inventory.filter((r) => r.original_columns).length, bronze: q.cleaning.reduce((a, r) => a + r.bronze, 0), silver: q.cleaning.reduce((a, r) => a + r.silver, 0) };
  return (
    <>
      <Section title="From source files to recommendations" chips={<DataChip />} intro="Select a stage to open its records, rules and checks.">
        <ol className="row" style={{ listStyle: 'none', padding: 0, margin: 0, gap: 4 }} aria-label="Pipeline stages">
          {STAGES.map((x, i) => (
            <li key={x.id} className="row" style={{ gap: 4 }}>
              <button type="button" className="btn" aria-pressed={stage === x.id} onClick={() => setStage(x.id)}>{x.label}</button>
              {i < STAGES.length - 1 && <span className="muted" aria-hidden="true">{I(ChevronRight)}</span>}
            </li>
          ))}
        </ol>
        <article className="card stack" aria-live="polite">
          <h3 className="chart-title">{s.label}</h3>
          <p className="small">{s.text}</p>
          {stage === 'source' && (
            <DataTable rows={q.inventory} columns={[{ key: 'source', label: 'Source' }, { key: 'year', label: 'Year' }, { key: 'level', label: 'Level', format: (v) => v ?? '—' }, { key: 'rows', label: 'Rows', num: true, format: fmt.int }, { key: 'original_columns', label: 'Original columns', num: true, format: fmt.int }, { key: 'columns', label: 'Kept', num: true }]} />
          )}
          {stage === 'bronze' && <p className="small">{fmt.int(stageCount.bronze)} records loaded across {q.cleaning.length} sources, in {q.inventory.reduce((a, r) => a + (r.partitions || 0), 0)} partitions.</p>}
          {(stage === 'bronze' || stage === 'silver') && (
            <DataTable rows={q.cleaning} columns={[{ key: 'source', label: 'Source' }, { key: 'bronze', label: 'Bronze rows', num: true, format: fmt.int }, { key: 'silver', label: 'Silver rows', num: true, format: fmt.int }, { key: 'duplicate_keys', label: 'Duplicate keys', num: true, format: fmt.int }, { key: 'invalid_identity', label: 'Invalid identity', num: true, format: fmt.int }, { key: 'invalid_dates', label: 'Invalid dates', num: true, format: fmt.int }]} />
          )}
          {stage === 'gold' && (
            <div className="grid g2">
              <DataTable rows={q.survey_coverage} columns={[{ key: 'year', label: 'BRFSS year' }, { key: 'from_date', label: 'First interview' }, { key: 'to_date', label: 'Last interview' }, { key: 'geographies', label: 'States and territories', num: true }]} />
              <DataTable rows={q.empower_coverage} columns={[{ key: 'year', label: 'emPOWER year' }, { key: 'level', label: 'Level' }, { key: 'from_date', label: 'From' }, { key: 'to_date', label: 'To' }, { key: 'geographies', label: 'Geographies', num: true, format: fmt.int }, { key: 'snapshots', label: 'Snapshots', num: true, format: fmt.int }]} />
            </div>
          )}
          {stage === 'use' && <p className="small text-2">Limitations travel with the numbers: BRFSS estimates are self-reported and weighted, with no sampling error computed here; emPOWER counts Medicare beneficiaries only and suppresses small counts.</p>}
        </article>
      </Section>
      <Section title="Missing values" chips={<DataChip />} intro="Share of records missing each field, including don’t-know and refused answers recoded to missing in Silver.">
        <div className="row">
          <label className="field">Source
            <select value={src} onChange={(e) => setSrc(e.target.value)}>{sources.map((x) => <option key={x}>{x}</option>)}</select>
          </label>
          <label className="field">Stage
            <select value={qStage} onChange={(e) => setQStage(e.target.value)}><option>Bronze</option><option>Silver</option></select>
          </label>
        </div>
        {missing.length ? (
          <div className="grid g2">
            <ChartFrame title="Missing by field" finding={worst.missing_pct > 0 ? `${worst.field} is missing most often at ${fmt.pct1(worst.missing_pct)}` : 'No field has missing values'}
              source={src} period={qStage} rows={missing} columns={[{ key: 'field', label: 'Field' }, { key: 'missing', label: 'Missing', num: true, format: fmt.int }, { key: 'missing_pct', label: 'Missing %', num: true, format: fmt.pct1 }, { key: 'special_pct', label: 'Special codes %', num: true, format: fmt.pct1 }, { key: 'invalid', label: 'Invalid', num: true, format: fmt.int }]}>
              <BarRank rows={missing.slice(0, 20)} x="field" y="missing_pct" label="Missing" format={fmt.pct1} />
            </ChartFrame>
            <ChartFrame title="Completeness by field" finding={`${missing.filter((r) => r.complete_pct >= 99).length} of ${missing.length} fields are at least 99% complete`} source={src} period={qStage}>
              <BarRank rows={[...missing].sort((a, b) => a.complete_pct - b.complete_pct).slice(0, 20)} x="field" y="complete_pct" label="Complete" format={fmt.pct1} />
            </ChartFrame>
          </div>
        ) : <p className="card small text-2">No {qStage} checks are recorded for {src}.</p>}
      </Section>
      <Section title="Outliers by the interquartile rule" chips={<DataChip />} intro="Box plots compare a numeric field before and after cleaning. Values beyond 1.5 times the interquartile range are flagged, not deleted.">
        <label className="field" style={{ maxWidth: 360 }}>Field
          <select value={field} onChange={(e) => setField(e.target.value)}>{fields.map((f) => <option key={f}>{f}</option>)}</select>
        </label>
        <ChartFrame title={field} finding={boxes.map((b) => `${b.stage}: ${fmt.pct1(b.outlier_pct)} outliers`).join(' · ')} source={boxes[0]?.source} period="Bronze and Silver"
          rows={boxes} columns={[{ key: 'stage', label: 'Stage' }, { key: 'q1', label: 'Q1', num: true }, { key: 'median', label: 'Median', num: true }, { key: 'q3', label: 'Q3', num: true }, { key: 'outliers', label: 'Outliers', num: true, format: fmt.int }, { key: 'valid', label: 'Valid', num: true, format: fmt.int }]}>
          <BoxPlot boxes={boxes} />
        </ChartFrame>
      </Section>
    </>
  );
}

export default function DataQuality() {
  return <WithData names={['quality']}>{(data) => <View q={data.quality} />}</WithData>;
}
