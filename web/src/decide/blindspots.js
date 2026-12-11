// How much do we actually know about each county? A December snapshot can be built on a small
// base, missing monthly history, or a series that swings. This module scores the evidence behind
// the estimate, never the need, and keeps the two rankings visibly separate.
import { MIN_COUNTY_BENES } from '../data/stats.js';

export const BANDS = [
  { id: 'stable', max: 25, label: 'Fairly stable', color: 'var(--accent)' },
  { id: 'some', max: 50, label: 'Some uncertainty', color: 'var(--flood)' },
  { id: 'fragile', max: 75, label: 'Fragile estimate', color: 'var(--amber)' },
  { id: 'very', max: Infinity, label: 'Very fragile', color: 'var(--coral)' },
];

export function bandOf(score) {
  return BANDS.find((b) => score < b.max) || BANDS[BANDS.length - 1];
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Relative standard error of a share from an unweighted base. A rough binomial signal, not a
// design-based variance: the BRFSS weights and emPOWER suppression rules are not public here.
export function relativeSe(ratePct, base) {
  if (!base || base <= 0 || ratePct === null || ratePct === undefined || ratePct <= 0) return null;
  const p = clamp(ratePct / 100, 1e-6, 1 - 1e-6);
  return Math.sqrt((1 - p) / (base * p));
}

// Per-county monthly history: how many months are published, and how much the count moves.
export function seriesIndex(tables) {
  const map = new Map();
  for (const table of tables) {
    for (const r of table.rows) {
      const value = r.dependent;
      if (value === null || value === undefined) continue;
      if (!map.has(r.county_fips)) map.set(r.county_fips, []);
      map.get(r.county_fips).push({ year: table.year, month: r.month, value });
    }
  }
  const out = new Map();
  for (const [fips, rows] of map) {
    rows.sort((a, b) => a.year - b.year || a.month - b.month);
    const changes = [];
    for (let i = 1; i < rows.length; i += 1) {
      if (rows[i - 1].value > 0) changes.push(Math.abs(rows[i].value - rows[i - 1].value) / rows[i - 1].value);
    }
    changes.sort((a, b) => a - b);
    const mean = rows.reduce((s, r) => s + r.value, 0) / rows.length;
    const sd = Math.sqrt(rows.reduce((s, r) => s + (r.value - mean) ** 2, 0) / rows.length);
    out.set(fips, {
      months: rows.length,
      medianChange: changes.length ? changes[Math.floor(changes.length / 2)] : 0,
      cv: mean ? sd / mean : 0,
    });
  }
  return out;
}

export function uncertainty(county, history) {
  if (county.dependent === null || county.dependent === undefined) {
    return {
      score: 100, band: bandOf(100), suppressed: true, parts: [
        { key: 'published', label: 'No published count', points: 100, note: 'The cell is suppressed, so this county is left out of every ranking and from the denominator. Unknown is not zero.' },
      ],
    };
  }
  const base = county.medicare ?? 0;
  const rse = relativeSe(county.dependency_rate, base);
  const parts = [];
  let score = 0;

  const months = history?.months ?? 0;
  if (months < 24) {
    const points = 40 * (1 - months / 24);
    score += points;
    parts.push({
      key: 'history', label: months ? 'Incomplete monthly history' : 'No monthly history', points,
      note: months ? `Only ${months} of 24 months are published for this county, so trend and seasonality cannot be checked.` : 'This county appears in the December file but has no monthly series, so its trend cannot be checked at all.',
    });
  }
  if (base > 0 && base < MIN_COUNTY_BENES) {
    const points = clamp((1 - base / MIN_COUNTY_BENES) * 35, 0, 35);
    score += points;
    parts.push({ key: 'base', label: 'Below the 1,000 rule', points, note: `A base of ${Math.round(base).toLocaleString('en-US')} Medicare beneficiaries is left out of rate rankings: a few people move the rate by whole points.` });
  }
  if (rse !== null) {
    const points = clamp((rse / 0.25) * 25, 0, 25);
    score += points;
    parts.push({ key: 'rse', label: 'Sampling noise', points, note: `About ${Math.round(rse * 100)}% relative standard error on this base (rough binomial approximation, not a design-based interval).` });
  }
  if (history && history.medianChange > 0.03) {
    const points = clamp((history.medianChange / 0.08) * 10, 0, 10);
    score += points;
    parts.push({ key: 'volatility', label: 'Restless series', points, note: `The count moves by a median ${(history.medianChange * 100).toFixed(1)}% a month, so one December number is a weak summary.` });
  }
  if (!county.profile) {
    score += 5;
    parts.push({ key: 'profile', label: 'No community profile', points: 5, note: 'This county is outside the K-Means profile export, so its pattern cannot be described.' });
  }
  const total = clamp(Math.round(score), 0, 100);
  return { score: total, band: bandOf(total), suppressed: false, rse, months, parts };
}

export function annotate(counties, history = new Map()) {
  return counties.map((c) => {
    const h = history.get(c.county_fips);
    const u = uncertainty(c, h);
    return { ...c, uncertainty: u.score, band: u.band.label, band_id: u.band.id, parts: u.parts, suppressed: u.suppressed, history: h || null };
  });
}

// High need and weak evidence together are where a plan should slow down and verify.
export const FRAGILE_AT = 50;

export function quadrant(rows) {
  const scored = rows.filter((r) => r.dependency_rate !== null && r.dependency_rate !== undefined && !r.suppressed);
  if (!scored.length) return { rows, rateMedian: null, uncertaintyMedian: null, counts: {} };
  const median = (vals) => {
    const s = [...vals].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const rateMedian = median(scored.map((r) => r.dependency_rate));
  const uncertaintyMedian = median(scored.map((r) => r.uncertainty));
  const counts = { double: 0, verify: 0, hidden: 0, lower: 0 };
  const tagged = rows.map((r) => {
    const highRate = r.dependency_rate !== null && r.dependency_rate !== undefined && r.dependency_rate >= rateMedian;
    // A fixed 50 line, not the median: "weak evidence" should mean fragile, not merely above average.
    const unsure = r.uncertainty >= FRAGILE_AT;
    let group;
    if (r.suppressed) group = 'verify';
    else if (highRate && unsure) group = 'double';
    else if (highRate) group = 'hidden';
    else if (unsure) group = 'verify';
    else group = 'lower';
    counts[group] += 1;
    return { ...r, quadrant: group };
  });
  return { rows: tagged, rateMedian, uncertaintyMedian, counts };
}

export const QUADRANT_LABEL = {
  double: 'High need, fragile evidence — act, then verify',
  verify: 'Lower need, fragile evidence — do not rank on this alone',
  hidden: 'High need, solid evidence — act first',
  lower: 'Lower need, solid evidence — watch list',
};

// State summary: how much of a state's published total sits in fragile counties.
export function byState(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.state)) map.set(r.state, { state: r.state, counties: 0, fragile: 0, beneficiaries: 0, fragileBeneficiaries: 0, noHistory: 0 });
    const s = map.get(r.state);
    s.counties += 1;
    if (r.suppressed) continue;
    if (r.uncertainty >= 50) s.fragile += 1;
    if (!r.history?.months) s.noHistory += 1;
    s.beneficiaries += r.dependent;
    if (r.uncertainty >= 50) s.fragileBeneficiaries += r.dependent;
  }
  return [...map.values()]
    .map((s) => ({ ...s, fragileShare: s.beneficiaries ? (100 * s.fragileBeneficiaries) / s.beneficiaries : 0 }))
    .sort((a, b) => b.fragileShare - a.fragileShare);
}
