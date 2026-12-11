import { useState } from 'react';
import { useFilters } from '../store.jsx';
import { METRICS, fmt, formatFor } from '../data/stats.js';
import { ChartFrame, DataTable } from '../components/charts.jsx';
import AskChat from '../components/AskChat.jsx';
import { useAsk } from '../components/askStore.jsx';
import { DataChip, Section } from '../components/ui.jsx';
import { LABELS, WithData } from './common.jsx';

function Chat() {
  const { filters } = useFilters();
  const { online, log, clear } = useAsk();
  return (
    <Section title="Ask a question" chips={<DataChip>Saved tables</DataChip>}
      intro={`Fixed data tools answer from the saved Spark outputs for ${filters.year}, and each answer names its source.${online?.llm ? ' A language model only chooses which tool to run; it does not write the numbers.' : ''} The robot button in the corner of every page opens this same conversation.`}>
      <div className="card stack" style={{ minHeight: 240 }}>
        <AskChat />
      </div>
      <div className="row">
        <p className="xs muted" style={{ flex: 1 }}>The tools do not give advice about a specific home or person and do not predict real events.</p>
        {log.length > 0 && <button type="button" className="btn sm ghost" onClick={clear}>Clear conversation</button>}
      </div>
    </Section>
  );
}

function Explorer({ data }) {
  const { filters } = useFilters();
  const [metric, setMetric] = useState('any_disability_pct');
  const [sortDir, setSortDir] = useState(-1);
  const [find, setFind] = useState('');
  const rows = data.tables.integrated.filter((r) => r.year === filters.year && r.state.toLowerCase().includes(find.trim().toLowerCase()))
    .sort((a, b) => sortDir * ((a[metric] ?? -Infinity) - (b[metric] ?? -Infinity)));
  const options = [...METRICS.map((m) => [`${m}_pct`, LABELS[m]]), ['dependent', 'Beneficiaries using powered equipment'], ['dependency_rate', 'Dependency rate'], ['annual_growth_pct', 'Annual growth']];
  const columns = [{ key: 'state', label: 'State' }, ...options.map(([k, l]) => ({ key: k, label: l, num: true, format: k === 'annual_growth_pct' ? (v) => fmt.signed(v) : formatFor(k) }))];
  return (
    <Section title="Dataset explorer" chips={<DataChip />} intro={`The integrated state table (BRFSS ${filters.year} joined to emPOWER December ${filters.year}). Sort, search and download it.`}>
      <div className="row">
        <label className="field">Sort by
          <select value={metric} onChange={(e) => setMetric(e.target.value)}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <label className="field">Order
          <select value={sortDir} onChange={(e) => setSortDir(Number(e.target.value))}><option value={-1}>Highest first</option><option value={1}>Lowest first</option></select>
        </label>
        <label className="field">Find a state
          <input className="input" value={find} onChange={(e) => setFind(e.target.value)} placeholder="e.g. TX" />
        </label>
      </div>
      <ChartFrame title="Integrated state table" finding={`${rows.length} rows`} source="BRFSS + emPOWER December" period={`${filters.year}`} rows={rows} columns={columns} csv={`integrated_${filters.year}`}>
        <DataTable rows={rows} columns={columns} />
      </ChartFrame>
      <p className="xs muted">{data.meta.limits}</p>
    </Section>
  );
}

export default function AskData() {
  return (
    <>
      <Chat />
      <WithData names={['tables', 'meta']}>{(data) => <Explorer data={data} />}</WithData>
    </>
  );
}
