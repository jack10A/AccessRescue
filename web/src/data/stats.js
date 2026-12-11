// Browser ports of the dashboard's calculations. Each function names the Python it mirrors, and
// test/stats.test.js checks it against golden values that webdata.py computes with that Python.

export const METRICS = ['any_disability', 'multiple', 'hearing', 'vision', 'cognitive', 'mobility', 'self_care', 'independent_living', 'cost_barrier'];
export const DIFFICULTIES = ['hearing', 'vision', 'cognitive', 'mobility', 'self_care', 'independent_living'];
export const MIN_COUNTY_BENES = 1000;
export const VOLUME = 'Most beneficiaries';
export const RATE = 'Highest rate';

const round4 = (x) => Math.round(x * 1e4) / 1e4;

// columnar {columns, rows} -> array of objects
export function objects(table) {
  const cols = table.columns;
  return table.rows.map((row) => Object.fromEntries(cols.map((c, i) => [c, row[i]])));
}

// pipeline.add_rates over summed survey weights.
export function rates(sums) {
  const out = { respondents: sums.respondents };
  for (const m of METRICS) {
    const w = sums[`${m}_weight`];
    out[`${m}_pct`] = w ? round4((100 * sums[`${m}_yes`]) / w) : null;
    out[`${m}_n`] = sums[`${m}_n`];
  }
  return out;
}

function addInto(acc, row) {
  acc.respondents += row.respondents;
  for (const m of METRICS) {
    acc[`${m}_yes`] += row[`${m}_yes`];
    acc[`${m}_weight`] += row[`${m}_weight`];
    acc[`${m}_n`] += row[`${m}_n`];
  }
}

function blank() {
  const acc = { respondents: 0 };
  for (const m of METRICS) { acc[`${m}_yes`] = 0; acc[`${m}_weight`] = 0; acc[`${m}_n`] = 0; }
  return acc;
}

// dashboard.survey_view: filter the cube by year, age and income, then group.
export function surveyRows(survey, year, age = 'All', income = 'All') {
  return survey.filter((r) => r.year === year && (age === 'All' || r.age_group === age) && (income === 'All' || r.income_group === income));
}

export function surveyTotals(survey, year, state = 'All', age = 'All', income = 'All') {
  const acc = blank();
  for (const r of surveyRows(survey, year, age, income)) if (state === 'All' || r.state === state) addInto(acc, r);
  return rates(acc);
}

export function surveyBy(survey, year, key, { state = 'All', age = 'All', income = 'All' } = {}) {
  const groups = new Map();
  for (const r of surveyRows(survey, year, age, income)) {
    if (state !== 'All' && key !== 'state' && r.state !== state) continue;
    const k = r[key];
    if (k === null || k === undefined) continue;
    if (!groups.has(k)) groups.set(k, blank());
    addInto(groups.get(k), r);
  }
  return [...groups.entries()].map(([k, acc]) => ({ [key]: k, ...rates(acc) }));
}

// dashboard.power_view cards.
export function powerTotals(stateMonth, annual, year, month, state = 'All') {
  const rows = stateMonth.filter((r) => r.year === year && r.month === month && (state === 'All' || r.state === state));
  const pub = rows.filter((r) => r.dependent !== null && r.dependent !== undefined);
  const both = rows.filter((r) => r.dependent != null && r.medicare != null);
  const med = both.reduce((s, r) => s + r.medicare, 0);
  const dec = annual.filter((r) => r.year === year && (state === 'All' || r.state === state) && r.dependent != null && r.previous_december != null);
  const prev = dec.reduce((s, r) => s + r.previous_december, 0);
  return {
    dependent: pub.length ? pub.reduce((s, r) => s + r.dependent, 0) : null,
    reporting: pub.length,
    rate: med ? (100 * both.reduce((s, r) => s + r.dependent, 0)) / med : null,
    growth: prev ? (100 * dec.reduce((s, r) => s + (r.dependent - r.previous_december), 0)) / prev : null,
  };
}

export function powerLocations(stateMonth, year, month) {
  return stateMonth.filter((r) => r.year === year && r.month === month)
    .map((r) => ({ state: r.state, dependent: r.dependent, medicare: r.medicare,
                   dependency_rate: r.dependent != null && r.medicare ? (100 * r.dependent) / r.medicare : null }))
    .sort((a, b) => (b.dependent ?? -1) - (a.dependent ?? -1));
}

export function powerTrend(stateMonth, year, state = 'All') {
  const by = new Map();
  for (const r of stateMonth) {
    if (r.year !== year || (state !== 'All' && r.state !== state)) continue;
    by.set(r.month, (by.get(r.month) ?? 0) + (r.dependent ?? 0));
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([month, dependent]) => ({ month, date: `${year}-${String(month).padStart(2, '0')}`, dependent }));
}

// planner.prompt_for
export function promptFor(profile, prompts) {
  const name = String(profile).toLowerCase();
  for (const key of ['volume', 'rate', 'growth']) if (name.includes(key)) return prompts[key];
  return prompts.default;
}

// planner.rank_counties
export function rankCounties(counties, mode, prompts) {
  const published = counties.filter((c) => c.dependent !== null && c.dependent !== undefined)
    .map((c) => ({ ...c, low_base: c.medicare === null || c.medicare === undefined || c.medicare < MIN_COUNTY_BENES }));
  const total = published.reduce((s, c) => s + c.dependent, 0);
  const byFips = (a, b) => (a.county_fips < b.county_fips ? -1 : a.county_fips > b.county_fips ? 1 : 0);
  let ranked;
  if (mode === RATE) {
    ranked = published.filter((c) => !c.low_base && c.dependency_rate !== null && c.dependency_rate !== undefined)
      .sort((a, b) => b.dependency_rate - a.dependency_rate || byFips(a, b));
  } else {
    ranked = [...published].sort((a, b) => b.dependent - a.dependent || byFips(a, b));
  }
  let cum = 0;
  ranked = ranked.map((c, i) => {
    cum += c.dependent;
    const profile = c.profile ?? 'Not profiled';
    return { ...c, rank: i + 1, cumulative_share_pct: total ? (100 * cum) / total : 0, profile, planning_prompt: prompts ? promptFor(profile, prompts) : '' };
  });
  return { ranked, summary: { total, counties: published.length, ranked: ranked.length, excluded: published.length - ranked.length,
                              suppressed: counties.filter((c) => c.dependent === null || c.dependent === undefined).length } };
}

export function coverage(ranked, total, n) {
  return total ? (100 * ranked.slice(0, n).reduce((s, c) => s + c.dependent, 0)) / total : 0;
}

// planner.scenario. Python's round() rounds halves to even, so this does too.
function pyRound(x, digits = 0) {
  const f = 10 ** digits;
  const v = x * f;
  const r = Math.round(v);
  const exact = Math.abs(v - Math.trunc(v)) === 0.5 ? (Math.trunc(v) % 2 === 0 ? Math.trunc(v) : Math.trunc(v) + Math.sign(v)) : r;
  return exact / f;
}

export function scenario(dependent, hours, areaShare, noBackupShare, runtime, interval, minutes) {
  const one = (area) => {
    const exposed = dependent * area * (noBackupShare + (1 - noBackupShare) * (hours > runtime ? 1 : 0));
    const calls = exposed * Math.ceil(hours / interval);
    return { area, exposed: pyRound(exposed), calls: pyRound(calls), staff_hours: pyRound((calls * minutes) / 60, 1) };
  };
  return [{ Case: 'Low', ...one(areaShare / 2) }, { Case: 'Central', ...one(areaShare) }, { Case: 'High', ...one(Math.min(1, areaShare * 1.5)) }];
}

// dashboard.ranking: sorted leader list and a title that states the result.
export function ranking(rows, x, y, selected, top = 15, fmt = (v) => v) {
  const full = rows.filter((r) => r[y] !== null && r[y] !== undefined && !Number.isNaN(r[y])).sort((a, b) => b[y] - a[y]);
  if (!full.length) return { shown: [], finding: '' };
  let shown = full.slice(0, top);
  const tied = full.filter((r) => r[y] === full[0][y]).length;
  let finding = tied === 1 ? `${full[0][x]} is highest at ${fmt(full[0][y])}` : `${tied} places tie for highest at ${fmt(full[0][y])}`;
  if (selected && selected !== 'All') {
    const i = full.findIndex((r) => String(r[x]) === String(selected));
    if (i >= 0) {
      finding = `${selected} ranks #${i + 1} of ${full.length} at ${fmt(full[i][y])}`;
      if (i >= top) shown = [...shown, full[i]];
    }
  }
  return { shown, finding, total: full.length };
}

export const fmt = {
  int: (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Math.round(v).toLocaleString('en-US')),
  pct1: (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : `${v.toFixed(1)}%`),
  pct2: (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : `${v.toFixed(2)}%`),
  num3: (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : v.toFixed(3)),
  signed: (v, d = 1, unit = '%') => (v === null || v === undefined || Number.isNaN(v) ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(d)}${unit}`),
};

export function formatFor(col) {
  if (col === 'dependency_rate' || col === 'avg_rate') return fmt.pct2;
  if (col === 'silhouette') return fmt.num3;
  if (col && (col.endsWith('_pct') || col === 'share')) return fmt.pct1;
  return fmt.int;
}
