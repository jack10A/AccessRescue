// Outreach decisions on the December county snapshot: three ranking strategies, the trade-off
// between volume and intensity, and the inverse question (what would it take to cover a target?).
// Everything here is deterministic and computed from published counts only; nothing is a prediction.

export const MODES = ['volume', 'rate', 'balanced'];
export const MODE_LABEL = { volume: 'Most beneficiaries', rate: 'Highest rate', balanced: 'Equity-balanced' };
// Axis labels only: the full labels do not fit under three bars.
export const MODE_SHORT = { volume: 'Most people', rate: 'Highest rate', balanced: 'Balanced' };
export const MODE_NOTE = {
  volume: 'Ranks counties by published beneficiaries. Reaches the most people per team, but can miss small counties where almost every beneficiary depends on equipment.',
  rate: 'Ranks counties by a share of at least 1,000 Medicare beneficiaries. Finds intense need, but reaches few people in total.',
  balanced: 'Reserves part of the list for the highest-rate counties, then fills the rest by volume. The reserve share is a policy choice, shown on screen.',
};

const byFips = (a, b) => (a.county_fips < b.county_fips ? -1 : a.county_fips > b.county_fips ? 1 : 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sum = (rows, key) => rows.reduce((s, r) => s + (r[key] ?? 0), 0);

// A county is rankable when its count is published. Rates additionally need a stable base.
export function isPublished(c) {
  return c.dependent !== null && c.dependent !== undefined;
}

export function isHighRate(c, minRate) {
  return isPublished(c) && c.dependency_rate !== null && c.dependency_rate !== undefined
    && c.dependency_rate >= minRate && (c.medicare ?? 0) >= 1000;
}

export function context(counties, { minRate = 10, year } = {}) {
  const rows = counties.filter((c) => isPublished(c) && (year === undefined || c.year === year));
  const high = rows.filter((c) => isHighRate(c, minRate));
  const total = sum(rows, 'dependent');
  const highTotal = sum(high, 'dependent');
  return { rows, total, high, highTotal, highCount: rows.filter((c) => isHighRate(c, minRate)).length, minRate };
}

function ordered(ctx) {
  if (!ctx._volume) {
    ctx._volume = [...ctx.rows].sort((a, b) => (b.dependent - a.dependent) || byFips(a, b));
    ctx._rate = ctx.rows.filter((c) => c.dependency_rate !== null && c.dependency_rate !== undefined && (c.medicare ?? 0) >= 1000)
      .sort((a, b) => (b.dependency_rate - a.dependency_rate) || byFips(a, b));
    ctx._high = ctx.high.slice().sort((a, b) => (b.dependency_rate - a.dependency_rate) || byFips(a, b));
  }
  return ctx;
}

export function profileMix(selected) {
  const mix = new Map();
  for (const c of selected) {
    const key = c.profile || 'Not profiled';
    mix.set(key, (mix.get(key) ?? 0) + 1);
  }
  return [...mix.entries()].map(([profile, counties]) => ({ profile, counties })).sort((a, b) => b.counties - a.counties);
}

// Choose a set of counties under one strategy.
export function select(ctx, { mode = 'balanced', n = 50, reserve = 0.4 } = {}) {
  const o = ordered(ctx);
  const want = clamp(Math.round(n), 0, o._volume.length);
  const picked = [];
  const seen = new Set();
  const take = (list) => {
    for (const c of list) {
      if (picked.length >= want) break;
      if (!seen.has(c.county_fips)) { picked.push(c); seen.add(c.county_fips); }
    }
  };
  if (mode === 'rate') {
    take(o._rate);
  } else if (mode === 'balanced') {
    const q = clamp(Math.round(want * clamp(reserve, 0, 1)), 0, want);
    take(o._high.slice(0, q));
    take(o._volume);
  } else {
    take(o._volume);
  }
  // The balanced list may still fall short if the reserve is larger than the high-rate pool.
  return picked;
}

export function metrics(ctx, selected) {
  const beneficiaries = sum(selected, 'dependent');
  const highSelected = selected.filter((c) => isHighRate(c, ctx.minRate));
  const highBeneficiaries = sum(highSelected, 'dependent');
  return {
    counties: selected.length,
    beneficiaries,
    share: ctx.total ? (100 * beneficiaries) / ctx.total : 0,
    highCount: highSelected.length,
    highEligible: ctx.highCount,
    highShare: ctx.highTotal ? (100 * highBeneficiaries) / ctx.highTotal : 0,
    highBeneficiaries,
    states: new Set(selected.map((c) => c.state)).size,
  };
}

// One row per strategy at the same team count, for side-by-side cards and bars.
export function compare(ctx, { n = 50, reserve = 0.4 } = {}) {
  return MODES.map((mode) => {
    const counties = select(ctx, { mode, n, reserve });
    // metrics.counties is the count; list keeps the rows. Two different meanings of one word is a bug waiting
    // to happen, so the rows live under their own key.
    return { mode, label: MODE_LABEL[mode], ...metrics(ctx, counties), list: counties };
  });
}

// The frontier: for every team count, how much volume and how much intensity each strategy reaches.
// Recomputing the selection per n keeps the three strategies directly comparable.
export function frontier(ctx, { maxN = 200, reserve = 0.4 } = {}) {
  const cap = Math.min(maxN, ctx.rows.length);
  const out = [];
  for (const mode of MODES) {
    for (let n = 1; n <= cap; n += 1) {
      out.push({ n, mode, ...metrics(ctx, select(ctx, { mode, n, reserve })) });
    }
  }
  return out;
}

// The inverse planner: the smallest list that reaches a target share of high-rate beneficiaries.
export function requirement(ctx, { target = 0.8, maxN = 500, mode = 'balanced', reserve = 0.4, teamsPerCounty = 1, batteriesPerBeneficiary = 0.25 } = {}) {
  const goal = clamp(target, 0, 1) * 100;
  const curve = frontier(ctx, { maxN, reserve });
  const rows = curve.filter((r) => r.mode === mode);
  const hit = rows.find((r) => r.highShare >= goal);
  const last = rows[rows.length - 1];
  const at = hit || last;
  const teams = Math.ceil(at.counties * teamsPerCounty);
  const batteries = Math.round(at.beneficiaries * batteriesPerBeneficiary);
  const selected = select(ctx, { mode, n: at.counties, reserve });
  return {
    target: goal, reached: at.highShare, met: !!hit, ...at,
    teams, batteries, batteriesPerBeneficiary, teamsPerCounty,
    states: new Set(selected.map((c) => c.state)).size,
    rows,
  };
}

// Requirement curve for the chart: counties and teams needed at each coverage target.
export function requirementCurve(ctx, { targets = [0.5, 0.6, 0.7, 0.8, 0.9, 0.95], maxN = 500, mode = 'balanced', reserve = 0.4, teamsPerCounty = 1 } = {}) {
  const curve = frontier(ctx, { maxN, reserve });
  const rows = curve.filter((r) => r.mode === mode);
  return targets.map((t) => {
    const hit = rows.find((r) => r.highShare >= t * 100);
    const at = hit || rows[rows.length - 1];
    return {
      target: t * 100,
      counties: at.counties,
      beneficiaries: at.beneficiaries,
      share: at.share,
      teams: Math.ceil(at.counties * teamsPerCounty),
      met: !!hit,
    };
  });
}
