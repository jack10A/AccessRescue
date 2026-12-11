import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAssignment, derive, gridOn, helpReceived, initialState, planRoute, roads, route, validate } from '../src/sim/engine.js';

const withHazards = (hazards, extra = {}) => ({ ...initialState(), hazards, ...extra });

test('calm city: grid on, no requests', () => {
  const d = derive(withHazards([]), 30);
  assert.ok(d.gridAll);
  assert.equal(d.requests.length, 0);
});

test('outage takes the grid down at its onset and a manual restore brings it back', () => {
  const s = withHazards(['outage']);
  assert.equal(gridOn(s, 'center', 1), true);
  assert.equal(gridOn(s, 'center', 3), false);
  const restored = { ...s, events: [{ id: 1, type: 'grid', district: 'all', on: true, hour: 10 }] };
  assert.equal(gridOn(restored, 'center', 9), false);
  assert.equal(gridOn(restored, 'center', 11), true);
});

test('device batteries only fall during an outage, and recover once power returns', () => {
  const s = withHazards(['outage']);
  let last = 1;
  for (let h = 2; h <= 12; h += 1) {
    const b = derive(s, h).residents.elena.battery.oxygen;
    assert.ok(b <= last + 1e-12, `hour ${h}`);
    last = b;
  }
  const restored = { ...s, events: [{ id: 1, type: 'grid', district: 'all', on: true, hour: 6 }] };
  assert.ok(derive(restored, 8).residents.elena.battery.oxygen > derive(s, 8).residents.elena.battery.oxygen);
});

test('helpReceived lists support that arrived, support on the way, and alerts, per resident', () => {
  const s = withHazards(['flood'], { events: [
    { id: 1, type: 'assign', resident: 'walter', resource: 'vehicle', need: 'evacuation', hour: 20 },
    { id: 2, type: 'alert', resident: 'aisha', hour: 6 },
  ] });
  const early = derive(s, 20.1);
  assert.deepEqual(helpReceived(early, s, 'walter'), { done: [], coming: ['Accessible rescue vehicle'] });
  const later = derive(s, 24);
  assert.deepEqual(helpReceived(later, s, 'walter'), { done: ['Accessible rescue vehicle'], coming: [] });
  assert.deepEqual(helpReceived(later, s, 'aisha'), { done: ['Accessible alert'], coming: [] });
  assert.deepEqual(helpReceived(derive(s, 5), s, 'aisha'), { done: [], coming: [] }, 'nothing before the alert is sent');
  assert.deepEqual(helpReceived(later, s, 'maya'), { done: [], coming: [] });
});

test('scrubbing gives the same answer as playing straight through', () => {
  const s = withHazards(['winter', 'flood'], { events: [{ id: 1, type: 'assign', resident: 'walter', resource: 'vehicle', need: 'stairs', hour: 12 }] });
  const direct = derive(s, 30);
  derive(s, 50); derive(s, 5);
  const again = derive(s, 30);
  assert.deepEqual(again.requests.map((r) => [r.id, r.status]), direct.requests.map((r) => [r.id, r.status]));
  assert.deepEqual(again.residents, direct.residents);
});

test('compound hazards combine rules: flood closes low roads and winter closes steep ones', () => {
  const r = roads(['flood', 'winter'], 30);
  assert.equal(r.edges['s2-s3'].open, false);
  assert.equal(r.edges['c3-c4'].open, false);
  assert.equal(r.edges['c1-c2'].open, true);
});

test('elevator outage creates a step-free request for residents with mobility difficulty upstairs', () => {
  const d = derive(withHazards(['outage']), 4);
  const ids = d.requests.filter((q) => q.need === 'stairs').map((q) => q.resident).sort();
  assert.deepEqual(ids, ['elena', 'maya', 'walter']);
});

test('mismatched resource is refused with an explanation; a matching one is accepted', () => {
  const s = withHazards(['outage'], { hour: 4 });
  const d = derive(s);
  const bad = checkAssignment(s, d, 'maya', 'supplies');
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /step-free exit/i);
  assert.equal(checkAssignment(s, d, 'maya', 'vehicle').ok, true);
});

test('a dispatched vehicle arrives later and its request becomes supported', () => {
  const s = withHazards(['outage'], { events: [{ id: 1, type: 'assign', resident: 'maya', resource: 'vehicle', need: 'stairs', hour: 4 }] });
  const mid = derive(s, 4.1).requests.find((q) => q.id === 'maya:stairs');
  assert.equal(mid.status, 'enroute');
  const later = derive(s, 8).requests.find((q) => q.id === 'maya:stairs');
  assert.equal(later.status, 'supported');
  assert.equal(derive(s, 8).residents.maya.loc, 'shelter');
});

test('flooded roads block vehicles but a route planner explains the closure', () => {
  const r = roads(['flood'], 40);
  assert.equal(route('c2', 's2', 'vehicle', r), null);
  const plan = planRoute(derive(withHazards(['flood']), 40), 'aisha', 'stepfree', 'shelter');
  assert.equal(plan.ok, false);
  assert.match(plan.text, /Flooded|flooded/);
});

test('stale or foreign stored state is rejected', () => {
  assert.equal(validate({ v: 1 }), null);
  const v = validate({ ...initialState(), hazards: ['outage', 'meteor'], events: [{ type: 'assign', resident: 'nobody', hour: 1 }] });
  assert.deepEqual(v.hazards, ['outage']);
  assert.equal(v.events.length, 0);
});
