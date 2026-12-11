// A synthetic county population. BRFSS publishes joint age x income cells with weighted population
// and disability counts, so the population can be allocated to a real county without inventing
// marginals. Power dependence is not in BRFSS, so the county's published emPOWER total is spread
// across cells in proportion to disability, and the whole page says so.

export const AGES = ['18–34', '35–49', '50–64', '65+'];
export const INCOMES = ['Under $25k', '$25k–<$50k', '$50k–<$100k', '$100k+'];

export const PROXY = {
  any_disability: 'Any disability',
  mobility: 'Mobility difficulty',
  self_care: 'Self-care difficulty',
  independent_living: 'Independent-living difficulty',
};

// One row per age x income cell for a state; people are weighted population estimates.
export function cells(survey, year, state, proxy = 'any_disability') {
  const out = [];
  for (const age of AGES) {
    for (const income of INCOMES) {
      const rows = survey.filter((r) => r.year === year && r.state === state && r.age_group === age && r.income_group === income);
      let people = 0; let yes = 0; let costWeight = 0; let costYes = 0; let responding = 0;
      for (const r of rows) {
        responding += r.respondents || 0;
        people += r[`${proxy}_weight`] || 0;
        yes += r[`${proxy}_yes`] || 0;
        costWeight += r.cost_barrier_weight || 0;
        costYes += r.cost_barrier_yes || 0;
      }
      if (!people || people <= 0) continue;
      out.push({
        age, income, people, responding,
        rate: (100 * yes) / people,
        cost: costWeight ? (100 * costYes) / costWeight : null,
      });
    }
  }
  return out;
}

// Spread a county's published dependent count across cells in proportion to people x rate.
export function allocate(county, cellRows, proxy = 'any_disability') {
  const weights = cellRows.map((c) => c.people * (c.rate / 100));
  const total = weights.reduce((s, w) => s + w, 0) || 1;
  const dependent = Math.max(0, county.dependent || 0);
  return cellRows.map((c, i) => ({ ...c, weight: (dependent * weights[i]) / total, share: (100 * weights[i]) / total })).map((c) => ({
    ...c,
    expected: Math.round(c.weight),
  }));
}

// Deterministic PRNG so the same county always yields the same sample.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6D2B79F5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedOf(text) {
  let h = 2166136261;
  for (let i = 0; i < String(text).length; i += 1) { h ^= String(text).charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

const pick = (rand, rows, field = 'weight') => {
  const total = rows.reduce((s, r) => s + r[field], 0);
  let x = rand() * total;
  for (const r of rows) { x -= r[field]; if (x <= 0) return r; }
  return rows[rows.length - 1];
};

// n synthetic beneficiaries for a county, drawn from the allocated cells.
export function samplePeople(county, cellRows, { n = 12, seed } = {}) {
  const rows = allocate(county, cellRows);
  const rand = mulberry32(seed ?? seedOf(county.county_fips || county.county_label || 'county'));
  return Array.from({ length: Math.max(1, Math.min(n, 500)) }, (_, i) => {
    const cell = pick(rand, rows);
    return {
      id: `${county.county_fips || 'x'}-${i + 1}`,
      age: cell.age,
      income: cell.income,
      cell: `${cell.age} · ${cell.income}`,
      likely_disability: rand() * 100 < cell.rate,
      cost_barrier: cell.cost !== null && cell.cost !== undefined ? rand() * 100 < cell.cost : false,
      power_dependent: true,
    };
  });
}

// What the composition means for a plan: the share of synthetic beneficiaries in the cells that
// a volume-first list tends to skip (small, high-rate counties are the planning analogue).
export function summary(allocated) {
  const total = allocated.reduce((s, c) => s + c.expected, 0) || 1;
  const byAge = AGES.map((age) => ({ age, expected: allocated.filter((c) => c.age === age).reduce((s, c) => s + c.expected, 0) }))
    .map((r) => ({ ...r, share: (100 * r.expected) / total }));
  const byIncome = INCOMES.map((income) => ({ income, expected: allocated.filter((c) => c.income === income).reduce((s, c) => s + c.expected, 0) }))
    .map((r) => ({ ...r, share: (100 * r.expected) / total }));
  const lowIncome = allocated.filter((c) => c.income === 'Under $25k').reduce((s, c) => s + c.expected, 0);
  const older = allocated.filter((c) => c.age === '65+').reduce((s, c) => s + c.expected, 0);
  return {
    total,
    byAge, byIncome,
    lowIncomeShare: (100 * lowIncome) / total,
    olderShare: (100 * older) / total,
    proxyRate: allocated.reduce((s, c) => s + c.rate * c.expected, 0) / total,
  };
}
