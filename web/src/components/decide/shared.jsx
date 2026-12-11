import { useMemo } from 'react';

// Counties worth offering everywhere: the demo trio, then the largest and the highest-rate counties.
export const DEMO = ['Lake, CO', 'Los Angeles, CA', 'El Paso, CO'];

export function countyOptions(counties, { state = 'All', max = 60 } = {}) {
  const year = Math.max(...counties.map((c) => c.year ?? 0));
  const rows = counties.filter((c) => (c.year === undefined || c.year === year) && c.dependent !== null && c.dependent !== undefined);
  const scoped = state === 'All' ? rows : rows.filter((c) => c.state === state);
  const byVolume = [...scoped].sort((a, b) => b.dependent - a.dependent).slice(0, max);
  const byRate = [...scoped].filter((c) => (c.medicare ?? 0) >= 1000 && c.dependency_rate != null)
    .sort((a, b) => b.dependency_rate - a.dependency_rate).slice(0, max);
  const map = new Map();
  for (const label of DEMO) {
    const hit = rows.find((c) => c.county_label === label);
    if (hit) map.set(hit.county_fips, hit);
  }
  for (const c of [...byVolume, ...byRate]) map.set(c.county_fips, c);
  return [...map.values()].sort((a, b) => a.county_label.localeCompare(b.county_label));
}

export function CountyPicker({ counties, value, onChange, state = 'All', label = 'County', note }) {
  const options = useMemo(() => countyOptions(counties, { state }), [counties, state]);
  const current = options.find((c) => c.county_fips === value) || options[0];
  return (
    <div className="stack" style={{ gap: 4 }}>
      <label className="field">{label}
        <select value={current?.county_fips ?? ''} onChange={(e) => onChange(e.target.value)}>
          {options.map((c) => <option key={c.county_fips} value={c.county_fips}>{c.county_label}</option>)}
        </select>
      </label>
      {note && <span className="field-note">{note}</span>}
    </div>
  );
}

export function useSelectedCounty(counties, fips, state) {
  const options = useMemo(() => countyOptions(counties, { state }), [counties, state]);
  return useMemo(() => options.find((c) => c.county_fips === fips) || options[0], [options, fips]);
}

export const pct = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '—' : `${v.toFixed(d)}%`);
export const int = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Math.round(v).toLocaleString('en-US'));
export const money = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : `$${Math.round(v).toLocaleString('en-US')}`);
// Axis and bar labels only: a tick reading $1,082,577,621 does not fit, and the exact figure is in the table.
export const moneyShort = (v) => {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (Math.abs(v) >= 1e6) return `$${Math.round(v / 1e6)}M`;
  if (Math.abs(v) >= 1e3) return `$${Math.round(v / 1e3)}k`;
  return money(v);
};
