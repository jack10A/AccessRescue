// Decision-layer tests. They run on the real published exports, so a rerun of webdata.py that
// changes a headline number will fail here before it reaches a slide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { objects, surveyTotals } from '../src/data/stats.js';
import * as cov from '../src/decide/coverage.js';
import * as blind from '../src/decide/blindspots.js';
import * as tth from '../src/decide/timetoharm.js';
import * as dis from '../src/decide/disagreement.js';
import * as exc from '../src/decide/exclusion.js';
import * as pop from '../src/decide/population.js';
import * as ex from '../src/decide/exporters.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const december = objects(load('../public/data/county_december.json'));
const survey = objects(load('../public/data/survey.json'));
const power = load('../public/data/power_state.json');
const stateMonth = objects(power.month);
const ctx = cov.context(december, { year: 2023, minRate: 10 });

const near = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: ${got} vs ${want}`);

test('published totals match the county export', () => {
  assert.equal(ctx.rows.length, 3228);
  assert.equal(ctx.total, 3101703);
  assert.equal(ctx.highCount, 219);
  assert.equal(ctx.highTotal, 207639);
});

test('the three strategies trade volume against intensity at 50 teams', () => {
  const plans = cov.compare(ctx, { n: 50, reserve: 0.4 });
  const volume = plans.find((p) => p.mode === 'volume');
  const rate = plans.find((p) => p.mode === 'rate');
  const balanced = plans.find((p) => p.mode === 'balanced');
  near(volume.share, 21.4, 0.05, 'volume share');
  assert.equal(volume.highCount, 4);
  near(rate.share, 1.3, 0.05, 'rate share');
  assert.equal(rate.highCount, 50);
  near(balanced.share, 16.3, 0.05, 'balanced share');
  assert.ok(balanced.highCount >= 20, `balanced should keep the 20 reserved high-rate counties, got ${balanced.highCount}`);
  assert.ok(balanced.highCount > volume.highCount);
  assert.ok(balanced.share < volume.share);
});

test('every strategy returns the requested number of distinct published counties', () => {
  for (const mode of cov.MODES) {
    for (const n of [1, 7, 50, 200]) {
      const set = cov.select(ctx, { mode, n, reserve: 0.4 });
      assert.equal(set.length, n, `${mode} at ${n}`);
      assert.equal(new Set(set.map((c) => c.county_fips)).size, n, `${mode} duplicates`);
      assert.ok(set.every(cov.isPublished), `${mode} includes an unpublished count`);
    }
  }
});

test('the frontier is monotonic and the inverse planner reaches its target', () => {
  const f = cov.frontier(ctx, { maxN: 60 });
  for (const mode of cov.MODES) {
    const rows = f.filter((r) => r.mode === mode);
    for (let i = 1; i < rows.length; i += 1) {
      assert.ok(rows[i].share >= rows[i - 1].share - 1e-9, `${mode} volume fell at ${rows[i].n}`);
      assert.ok(rows[i].highShare >= rows[i - 1].highShare - 1e-9, `${mode} intensity fell at ${rows[i].n}`);
    }
  }
  const r = cov.requirement(ctx, { target: 0.8, maxN: 400 });
  assert.equal(r.met, true);
  assert.ok(r.highShare >= 80);
  assert.ok(r.counties > 0 && r.counties <= 400);
  assert.ok(r.teams >= r.counties);
  assert.ok(r.batteries > 0);
});

test('the requirement curve never asks for fewer counties at a higher target', () => {
  const rows = cov.requirementCurve(ctx, { maxN: 500 });
  for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i].counties >= rows[i - 1].counties, `curve fell at ${rows[i].target}`);
});

test('uncertainty separates stable large counties from fragile small ones', () => {
  const month = (name) => objects(load(`../public/data/${name}.json`));
  const history = blind.seriesIndex([
    { year: 2022, rows: month('county_month_2022') },
    { year: 2023, rows: month('county_month_2023') },
  ]);
  const get = (label) => december.find((c) => c.year === 2023 && c.county_label === label);
  const lake = blind.uncertainty(get('Lake, CO'), history.get('08065'));
  const la = blind.uncertainty(get('Los Angeles, CA'), history.get('06037'));
  assert.ok(lake.score > la.score, `Lake ${lake.score} should exceed LA ${la.score}`);
  assert.ok(lake.score < 50, `a 24% rate on 1,124 beneficiaries is not fragile, got ${lake.score}`);
  const missing = blind.uncertainty(get('Lake, CO'), undefined);
  assert.ok(missing.score >= 40, `a county with no monthly history should score high, got ${missing.score}`);
  const suppressed = blind.uncertainty({ ...get('Lake, CO'), dependent: null }, history.get('08065'));
  assert.equal(suppressed.suppressed, true);
  assert.equal(suppressed.score, 100);
  assert.equal(blind.bandOf(90).label, 'Very fragile');
});

test('county uncertainty is annotated without touching the published numbers', () => {
  const month = (name) => objects(load(`../public/data/${name}.json`));
  const history = blind.seriesIndex([
    { year: 2022, rows: month('county_month_2022') },
    { year: 2023, rows: month('county_month_2023') },
  ]);
  const rows = blind.annotate(december.filter((c) => c.year === 2023), history);
  assert.equal(rows.length, 3228);
  const tagged = blind.quadrant(rows);
  assert.ok(tagged.rows.every((r) => ['double', 'verify', 'hidden', 'lower'].includes(r.quadrant)));
  assert.equal(Object.values(tagged.counts).reduce((s, v) => s + v, 0), rows.length);
  const states = blind.byState(rows);
  assert.ok(states.length > 50);
  assert.ok(states.every((s) => s.fragileShare >= 0 && s.fragileShare <= 100));
  assert.ok(rows.some((r) => r.uncertainty >= 50), 'some counties should be fragile');
});

test('the time-to-harm curve starts with home dialysis and respects the spare rate', () => {
  const s = tth.survival(1000, tth.DEVICES, { spareRate: 0.15, outageHour: 18, horizon: 24 });
  assert.equal(s.first.id, 'dialysis');
  assert.equal(s.firstAt, 0, 'hours after the grid fails, not a clock hour');
  assert.equal(s.outageHour, 18);
  assert.ok(s.coveredBySpare > 0 && s.coveredBySpare < 1000);
  assert.ok(s.atRisk < 1000);
  const last = s.rows[s.rows.length - 1];
  assert.ok(last.cumulative <= s.atRisk);
  assert.ok(s.rows.every((r, i) => i === 0 || r.cumulative >= s.rows[i - 1].cumulative));
  const noSpares = tth.survival(1000, tth.DEVICES, { spareRate: 0, outageHour: 18 });
  assert.equal(noSpares.coveredBySpare, 0);
  assert.ok(noSpares.atRisk >= s.atRisk);
});

test('the mix normalises to one even when the shares do not add up', () => {
  const mix = tth.normaliseMix([{ share: 2 }, { share: 2 }]);
  near(mix[0].share, 0.5, 1e-9, 'normalised share');
  near(mix[0].share + mix[1].share, 1, 1e-9, 'sum');
});

test('the two sources are compared, not added, and the gap is ranked', () => {
  const rows = dis.stateStories(survey, stateMonth, { year: 2023, month: 12 });
  assert.ok(rows.length >= 50, `expected at least 50 states, got ${rows.length}`);
  for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i].disagreement <= rows[i - 1].disagreement);
  assert.ok(rows.every((r) => ['double', 'survey', 'equipment', 'low'].includes(r.quadrant)));
  assert.ok(rows.every((r) => r.disability > 0 && r.dependency > 0));
  assert.match(dis.headline(rows), /^[A-Z]{2} has/);
});

test('cost of exclusion is zero at zero and scales with the uncovered count', () => {
  assert.equal(exc.costOfExclusion({ uncovered: 0 }).central, 0);
  const one = exc.costOfExclusion({ uncovered: 1000, hours: 12 });
  const two = exc.costOfExclusion({ uncovered: 2000, hours: 12 });
  near(two.central / one.central, 2, 1e-9, 'linear in uncovered');
  assert.ok(one.low < one.central && one.central < one.high);
  assert.ok(one.deviceHours > 0 && one.urgent > 0);
  const st = exc.stock({ uncovered: 1000 });
  assert.ok(st.units >= 1000 && st.cost > 0);
});

test('the synthetic population is calibrated, deterministic and labelled as a proxy', () => {
  const county = december.find((c) => c.year === 2023 && c.county_label === 'Lake, CO');
  const cells = pop.cells(survey, 2023, 'CO');
  assert.ok(cells.length >= 12, `expected age x income cells, got ${cells.length}`);
  assert.ok(cells.every((c) => c.people > 0 && c.rate >= 0 && c.rate <= 100));
  const alloc = pop.allocate(county, cells);
  const total = alloc.reduce((s, c) => s + c.expected, 0);
  assert.ok(Math.abs(total - county.dependent) <= alloc.length, `expected ${county.dependent}, got ${total}`);
  const a = pop.samplePeople(county, cells, { n: 12, seed: 7 });
  const b = pop.samplePeople(county, cells, { n: 12, seed: 7 });
  assert.deepEqual(a, b);
  assert.equal(a.length, 12);
  assert.ok(a.every((p) => p.power_dependent));
  const s = pop.summary(alloc);
  near(s.byAge.reduce((x, r) => x + r.share, 0), 100, 1e-6, 'age shares');
  assert.ok(s.olderShare >= 0 && s.olderShare <= 100);
});

test('exports are recognisable artefacts, not screenshots', () => {
  const plan = cov.compare(ctx, { n: 5 }).find((p) => p.mode === 'volume');
  const md = ex.ics204({ period: 'December 2023', counties: plan.list, totals: plan });
  assert.match(md, /ICS 204/);
  assert.match(md, /Los Angeles, CA/);
  assert.match(md, /Published beneficiaries reached/);
  const aar = ex.afterAction({ metrics: { 'Counties assigned': 5 }, notes: [{ kind: 'good', text: 'Everything loaded.' }] });
  assert.match(aar, /After-action note/);
  assert.match(aar, /Everything loaded/);
  const geo = JSON.parse(ex.geojson([{ county_fips: '06037', county_label: 'Los Angeles, CA', state: 'CA', centroid: [-118, 34] }]));
  assert.equal(geo.type, 'FeatureCollection');
  assert.equal(geo.features[0].geometry.type, 'Point');
  assert.equal(geo.features[0].properties.county_fips, '06037');
  const card = ex.countyCard({ county: { ...plan.list[0], uncertainty: 30 } });
  assert.match(card, /emergency planning card/);
  assert.match(card, /What to say when you call/);
});

test('survey context for a county state is available for every headline state', () => {
  for (const state of ['CO', 'CA', 'TX']) {
    const t = surveyTotals(survey, 2023, state);
    assert.ok(t.any_disability_pct > 0 && t.any_disability_pct < 100);
  }
});


