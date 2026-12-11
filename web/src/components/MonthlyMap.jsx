import { useEffect, useMemo, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { usePrefs } from '../store.jsx';
import { fmt } from '../data/stats.js';
import { CountyMap, LineChart } from './charts.jsx';
import { I } from './ui.jsx';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Fixed bands, so a colour means the same rate in January 2022 and December 2023.
export const RATE_BANDS = ['Under 4%', '4–8%', '8–12%', '12–20%', '20% and over'];
const BAND_COLORS = ['var(--flood)', 'var(--accent)', 'var(--amber)', 'var(--coral)', 'var(--lav)'];

export function bandOf(rate) {
  if (rate === null || rate === undefined || Number.isNaN(rate)) return null;
  if (rate < 4) return RATE_BANDS[0];
  if (rate < 8) return RATE_BANDS[1];
  if (rate < 12) return RATE_BANDS[2];
  if (rate < 20) return RATE_BANDS[3];
  return RATE_BANDS[4];
}

export function monthSeries(tables, state = 'All') {
  const out = [];
  for (const [year, name] of [[2022, 'county_month_2022'], [2023, 'county_month_2023']]) {
    const t = tables?.[name];
    if (!t) continue;
    for (let month = 1; month <= 12; month += 1) {
      const rows = [];
      let total = 0; let published = 0; let missing = 0;
      for (const r of t.rows) {
        if (r.month !== month) continue;
        const label = t.labels?.[r.county_fips];
        if (!label) continue;
        if (state !== 'All' && label[1] !== state) continue;
        if (r.dependent === null || r.dependent === undefined) { missing += 1; continue; }
        published += 1;
        total += r.dependent;
        rows.push({
          county_fips: r.county_fips, county_label: label[0], state: label[1],
          dependent: r.dependent, medicare: r.medicare, dependency_rate: r.dependency_rate,
          band: bandOf(r.dependency_rate),
        });
      }
      out.push({ key: `${year}-${String(month).padStart(2, '0')}`, year, month, label: `${MONTH_NAMES[month - 1]} ${year}`, rows, total, published, missing });
    }
  }
  return out;
}

export default function MonthlyMap({ tables, state = 'All' }) {
  const { prefs } = usePrefs();
  const months = useMemo(() => monthSeries(tables, state), [tables, state]);
  const [index, setIndex] = useState(months.length - 1);
  const [playing, setPlaying] = useState(false);
  const last = months.length - 1;
  const current = months[Math.min(index, last)];
  const first = months[0];
  const sameMonth = months[index - 12];

  useEffect(() => { setIndex(months.length - 1); setPlaying(false); }, [months.length, state]);
  useEffect(() => {
    if (!playing) return undefined;
    if (prefs.reduceMotion) { setPlaying(false); return undefined; }
    const id = setInterval(() => {
      setIndex((i) => {
        if (i >= last) { setPlaying(false); return i; }
        return i + 1;
      });
    }, 900);
    return () => clearInterval(id);
  }, [playing, last, prefs.reduceMotion]);

  if (!months.length) return null;
  const trend = months.map((m) => ({ date: m.label, dependent: m.total, published: m.published }));
  const change = (now, before) => (before ? (100 * (now - before)) / before : null);

  return (
    <div className="stack">
      <div className="row month-controls" style={{ flexWrap: 'wrap', gap: 10 }}>
        <button type="button" className="btn icon sm" aria-label="Previous month" onClick={() => { setPlaying(false); setIndex((i) => Math.max(0, i - 1)); }}>{I(SkipBack)}</button>
        <button type="button" className="btn sm primary" onClick={() => { if (index >= last) setIndex(0); setPlaying(!playing); }} aria-label={playing ? 'Pause the month animation' : 'Play the 24-month animation'}>
          {playing ? I(Pause) : I(Play)}{playing ? 'Pause' : 'Play 24 months'}
        </button>
        <button type="button" className="btn icon sm" aria-label="Next month" onClick={() => { setPlaying(false); setIndex((i) => Math.min(last, i + 1)); }}>{I(SkipForward)}</button>
        <label className="field" style={{ flex: '1 1 240px' }}>
          Month: <b>{current.label}</b>
          <input className="range" type="range" min={0} max={last} step={1} value={Math.min(index, last)}
            aria-valuetext={current.label} onChange={(e) => { setPlaying(false); setIndex(Number(e.target.value)); }} />
        </label>
        <span className="chip data" aria-live="polite">{current.label}</span>
      </div>

      <div className="grid g4">
        <div className="card"><span className="stat-label">Beneficiaries in view</span><span className="stat-value">{fmt.int(current.total)}</span><span className="stat-note">{current.published.toLocaleString('en-US')} counties published, {current.missing.toLocaleString('en-US')} suppressed</span></div>
        <div className="card"><span className="stat-label">Change since January 2022</span><span className="stat-value">{change(current.total, first.total) === null ? '—' : fmt.signed(change(current.total, first.total))}</span><span className="stat-note">{state === 'All' ? 'All published counties' : state}</span></div>
        <div className="card"><span className="stat-label">Change on the same month a year earlier</span><span className="stat-value">{sameMonth ? fmt.signed(change(current.total, sameMonth.total)) : '—'}</span><span className="stat-note">{sameMonth ? `Against ${sameMonth.label}` : 'Needs a previous year'}</span></div>
        <div className="card"><span className="stat-label">Colour bands</span><span className="stat-value">{RATE_BANDS.length}</span><span className="stat-note">Fixed thresholds, so months compare fairly</span></div>
      </div>

      <CountyMap rows={current.rows} value="band" domain={RATE_BANDS} palette={BAND_COLORS} />
      <p className="xs muted">
        Each frame is a published monthly count. A change between frames can be a real change in need, a change in who is enrolled or how a county reports;
        the dataset cannot tell those apart. Counties with a suppressed count are left out of that month rather than drawn as zero.
      </p>

      <details className="more">
        <summary>The national series behind the animation</summary>
        <LineChart rows={trend} x="date" y="dependent" label="Beneficiaries" format={fmt.int} marker={current.key} />
        <p className="xs muted">Divided by month, not by state: summing counties is the only consistent total when the view is a county map. A state-level total from the other export can differ.</p>
      </details>
    </div>
  );
}
