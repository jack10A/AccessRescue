// Export the plan in shapes that a real emergency organisation recognises: an ICS 204 assignment
// list, a short after-action note in the HSEEP spirit, and a GeoJSON layer for a GIS desk.
const fmtInt = (v) => Math.round(v).toLocaleString('en-US');

export function ics204({ title = 'Outreach assignment list', period = '', counties = [], totals = {}, assumptions = {} } = {}) {
  const rows = counties.map((c, i) => `| ${i + 1} | ${c.county_label} | ${c.state} | ${fmtInt(c.dependent)} | ${c.dependency_rate?.toFixed(2)}% | ${c.profile || 'Not profiled'} | ${c.rank ?? i + 1} | 1 |`)
    .join('\n');
  return `# ICS 204 — ${title}

**Operational period:** ${period}
**Prepared:** ${new Date().toISOString().slice(0, 10)}
**Source:** HHS emPOWER historical dataset (Medicare beneficiaries using electricity-dependent equipment), CDC BRFSS state context.
**Status:** planning aid generated from published historical data. Not an operational order and not a live count.

## Assignment

| # | County | State | Beneficiaries | Rate | Community profile | Rank | Teams |
|---:|---|---|---:|---:|---|---:|---:|
${rows || '| — | No county selected | — | — | — | — | — | — |'}

## Totals

- Counties assigned: **${totals.counties ?? counties.length}**
- Published beneficiaries reached: **${fmtInt(totals.beneficiaries ?? 0)}** (${(totals.share ?? 0).toFixed(1)}% of the published county total)
- High-rate counties reached: **${totals.highCount ?? 0}** of ${totals.highEligible ?? '—'} (${(totals.highShare ?? 0).toFixed(1)}% of their beneficiaries)
- States and territories touched: **${totals.states ?? '—'}**

## Assumptions and limits

${Object.entries(assumptions).map(([k, v]) => `- ${k}: ${v}`).join('\n') || '- None recorded.'}

- Counts are Medicare beneficiaries only; people with other coverage or none are not in emPOWER.
- Suppressed or unpublished county counts are null and are never treated as zero.
- A high rate in a very small county can move by several points when a few people change status.
`;
}

export function afterAction({ scenario = 'Outreach planning exercise', period = '', metrics = {}, notes = [] } = {}) {
  const lines = Object.entries(metrics).map(([k, v]) => `- **${k}:** ${v}`).join('\n');
  return `# After-action note — ${scenario}

**Period:** ${period}
**Prepared:** ${new Date().toISOString().slice(0, 10)}
**Format:** short internal note in the spirit of HSEEP. This is not an official HSEEP package.

## What the plan did

${lines || '- No metrics recorded.'}

## What went well

${notes.filter((n) => n.kind === 'good').map((n) => `- ${n.text}`).join('\n') || '- To be completed by the planning team.'}

## What to improve

${notes.filter((n) => n.kind !== 'good').map((n) => `- ${n.text}`).join('\n') || '- To be completed by the planning team.'}

## Limits

- The exercise uses historical published counts, not live resource or patient data.
- Fictional residents and the city simulation are training material, not a sample of real people.
`;
}

export function geojson(points) {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: points.filter((p) => p.centroid).map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.centroid[0], p.centroid[1]] },
      properties: {
        county_fips: p.county_fips, county: p.county_label, state: p.state,
        beneficiaries: p.dependent, dependency_rate: p.dependency_rate,
        profile: p.profile ?? null, uncertainty: p.uncertainty ?? null,
      },
    })),
  }, null, 2);
}

export function countyCard({ county, state, context = {}, generated = new Date() }) {
  return `# ${county?.county_label ?? 'County'} — emergency planning card

**Generated:** ${generated.toISOString().slice(0, 10)}
**Source:** HHS emPOWER historical dataset; CDC BRFSS state context.

| Measure | Value |
|---|---:|
| Medicare beneficiaries using powered equipment | ${county ? fmtInt(county.dependent) : '—'} |
| Medicare beneficiaries (base) | ${county ? fmtInt(county.medicare) : '—'} |
| Equipment-dependency rate | ${county?.dependency_rate?.toFixed(2) ?? '—'}% |
| Community profile | ${county?.profile ?? 'Not profiled'} |
| Estimated uncertainty | ${county?.uncertainty ?? '—'} / 100 |

## What to say when you call

"I am calling about a resident who uses electricity-dependent medical equipment in ${county?.county_label ?? 'this county'}. They need power for their equipment and a plan for the next 12 hours."

## Before the next outage

- Charge every backup battery and test the equipment on battery power.
- Keep a printed copy of this card and the equipment list in the home.
- Register with the local utility's medical-baseline or priority-service programme where one exists.
- Tell one neighbour and one family member the plan.

## Limits

${context.limits || 'Published historical counts, not a live register. County counts can be suppressed; a blank is unknown, not zero.'}
`;
}
