// The browser calculations must match the Python ones exactly. Fixtures come from webdata.py.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { objects, powerTotals, rankCounties, scenario, surveyTotals } from '../src/data/stats.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const fixtures = load('./fixtures.json');
const survey = (() => { const s = load('../public/data/survey.json'); return objects(s); })();
const power = load('../public/data/power_state.json');
const stateMonth = objects(power.month);
const annual = objects(power.annual);
const meta = load('../public/data/meta.json');
const december = objects(load('../public/data/county_december.json'));

const close = (a, b, tol, label) => {
  if (a === null || b === null) return assert.equal(a, b, label);
  assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);
};

test('weighted survey prevalence matches pipeline.add_rates for every fixture filter', () => {
  for (const { args, out } of fixtures.survey) {
    const got = surveyTotals(survey, ...args);
    assert.equal(got.respondents, out.respondents, `respondents ${args}`);
    // Both sides round to 4 decimals; allow one unit in that last digit for a value sitting on a rounding boundary.
    for (const [k, v] of Object.entries(out)) if (k.endsWith('_pct')) close(got[k], v, 1.0001e-4, `${args} ${k}`);
  }
});

test('power cards match dashboard.power_view', () => {
  for (const { args, out } of fixtures.power) {
    const got = powerTotals(stateMonth, annual, ...args);
    assert.equal(got.dependent, out.dependent, `dependent ${args}`);
    assert.equal(got.reporting, out.reporting, `reporting ${args}`);
    close(got.rate, out.rate, 1e-9, `rate ${args}`);
    close(got.growth, out.growth, 1e-9, `growth ${args}`);
  }
});

test('outage what-if matches planner.scenario', () => {
  for (const { args, out } of fixtures.scenario) {
    const got = scenario(...args);
    out.forEach((row, i) => {
      assert.equal(got[i].Case, row.Case);
      assert.equal(got[i].exposed, row.exposed, `exposed ${args} ${row.Case}`);
      assert.equal(got[i].calls, row.calls, `calls ${args} ${row.Case}`);
      close(got[i].staff_hours, row.staff_hours, 1e-9, `staff ${args} ${row.Case}`);
    });
  }
});

test('county ranking matches planner.rank_counties', () => {
  for (const { args, summary, top } of fixtures.rank) {
    const [year, state, mode] = args;
    const scope = december.filter((c) => c.year === year && (state === 'All' || c.state === state));
    const { ranked, summary: got } = rankCounties(scope, mode, meta.prompts);
    for (const k of Object.keys(summary)) assert.equal(got[k], summary[k], `${args} ${k}`);
    top.forEach((row, i) => {
      assert.equal(ranked[i].county_fips, row.county_fips, `${args} #${i + 1}`);
      close(ranked[i].cumulative_share_pct, row.cumulative_share_pct, 1e-5, `${args} share`);
      assert.equal(ranked[i].profile, row.profile);
      assert.equal(ranked[i].planning_prompt, row.planning_prompt);
    });
  }
});
