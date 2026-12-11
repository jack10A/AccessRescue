// Two official sources, two different questions. BRFSS asks adults whether they have a difficulty;
// emPOWER counts Medicare beneficiaries whose equipment needs power. Comparing them finds places
// where one story is loud and the other is quiet. They are never added together.
import { surveyTotals } from '../data/stats.js';

export const QUADRANTS = {
  double: { label: 'Both high', note: 'High disability and high equipment dependence. Start here.' },
  survey: { label: 'Survey high, equipment low', note: 'Disability is common but the equipment count is low: needs may go unflagged by equipment data alone.' },
  equipment: { label: 'Equipment high, survey low', note: 'Many equipment users but a low reported disability share: check coverage, age structure and reporting.' },
  low: { label: 'Both low', note: 'Lower on both measures in this release.' },
};

function zscores(values) {
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length) || 1;
  return values.map((v) => (v - mean) / sd);
}

// survey: objects from survey.json; powerMonth: objects from power_state.json month rows.
export function stateStories(survey, powerMonth, { year = 2023, month = 12 } = {}) {
  const power = new Map();
  for (const r of powerMonth) {
    if (r.year !== year || r.month !== month) continue;
    if (r.dependent === null || r.dependent === undefined || !r.medicare) continue;
    power.set(r.state, { dependent: r.dependent, medicare: r.medicare, rate: (100 * r.dependent) / r.medicare });
  }
  const states = [...power.keys()].filter((s) => survey.some((r) => r.year === year && r.state === s));
  const base = states.map((s) => {
    const t = surveyTotals(survey, year, s);
    return { state: s, disability: t.any_disability_pct, dependency: power.get(s).rate, dependent: power.get(s).dependent, medicare: power.get(s).medicare };
  }).filter((r) => r.disability !== null && r.disability !== undefined);
  if (!base.length) return [];
  const zd = zscores(base.map((r) => r.disability));
  const zp = zscores(base.map((r) => r.dependency));
  return base.map((r, i) => {
    const gap = zp[i] - zd[i];
    const highDis = zd[i] >= 0;
    const highDep = zp[i] >= 0;
    const quadrant = highDis && highDep ? 'double' : highDis ? 'survey' : highDep ? 'equipment' : 'low';
    return {
      ...r, z_disability: zd[i], z_dependency: zp[i], gap,
      disagreement: Math.abs(gap), quadrant, quadrant_label: QUADRANTS[quadrant].label,
    };
  }).sort((a, b) => b.disagreement - a.disagreement);
}

// A single sentence a judge can repeat, built from whichever state disagrees most.
export function headline(rows) {
  if (!rows.length) return 'No state has both measures in this release.';
  const top = rows[0];
  return `${top.state} has a ${top.disability.toFixed(1)}% disability estimate against a ${top.dependency.toFixed(2)}% equipment-dependency rate. It is the widest disagreement between the two sources in this release, not evidence that either number is wrong.`;
}
