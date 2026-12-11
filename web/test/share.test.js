// Scenario links are the only part of the app that travels outside the page. The tests pin the two
// things that would break a demo: a round trip must preserve the scene, and anything unrecognised
// must be refused rather than loaded into someone's browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../src/sim/engine.js';
import { decode, encode, linkLength, pack, scenarioLink, summary, unpack } from '../src/sim/share.js';

const scene = () => ({
  ...initialState(),
  hazards: ['flood', 'winter'],
  hour: 30.5,
  speed: 2,
  sky: 'night',
  selected: 'maya',
  events: [
    { id: 1, type: 'grid', district: 'north', on: false, hour: 4 },
    { id: 2, type: 'assign', resident: 'maya', resource: 'carer', need: 'care', hour: 12.25 },
    { id: 3, type: 'alert', resident: 'samuel', channel: 'sms', hour: 19 },
  ],
  config: { hospitalBackup: false, battery: { maya: 0.55, samuel: 0.9 } },
  seq: 3,
});

test('a scenario survives the round trip', () => {
  const s = scene();
  const back = decode(encode(s));
  assert.ok(back, 'expected a valid state');
  assert.deepEqual(back.hazards, ['flood', 'winter']);
  assert.equal(back.hour, 30.5);
  assert.equal(back.speed, 2);
  assert.equal(back.sky, 'night');
  assert.equal(back.selected, 'maya');
  assert.equal(back.events.length, 3);
  assert.equal(back.events[1].type, 'assign');
  assert.equal(back.events[1].resource, 'carer');
  assert.equal(back.events[0].on, false);
  assert.deepEqual(back.config.battery, { maya: 0.55, samuel: 0.9 });
  assert.equal(back.config.hospitalBackup, false);
});

test('the token stays short enough for a message', () => {
  const token = encode(scene());
  assert.ok(token.length > 20);
  assert.match(token, /^[A-Za-z0-9_-]+$/, 'base64url only, no characters that need escaping');
  assert.ok(linkLength(scene()) < 4000, `link length ${linkLength(scene())} should fit in a chat message`);
});

test('corrupt, foreign or older tokens are refused, never half-loaded', () => {
  assert.equal(decode(''), null);
  assert.equal(decode('not a token'), null);
  assert.equal(decode('eyJ2Ijo5fQ'), null, 'wrong schema version');
  assert.equal(decode(encode(scene()).slice(0, 12)), null, 'truncated');
  assert.equal(unpack({ v: 3 }), null);
});

test('unknown residents, resources and events are dropped by the engine', () => {
  const s = scene();
  s.events.push({ type: 'teleport', hour: 2 });
  s.events.push({ type: 'assign', resident: 'nobody', resource: 'carer', hour: 3 });
  s.hazards.push('meteor');
  s.selected = 'nobody';
  const back = decode(encode(s));
  assert.equal(back.events.length, 3, 'only the valid events remain');
  assert.deepEqual(back.hazards, ['flood', 'winter']);
  assert.equal(back.selected, null);
});

test('the link uses a hash route and carries the token as a parameter', () => {
  const link = scenarioLink(scene());
  assert.match(link, /#\/scenario\?s=[A-Za-z0-9_-]+$/);
});

test('the summary describes the scene without inventing numbers', () => {
  const s = summary(scene());
  assert.deepEqual(s.hazards, ['flood', 'winter']);
  assert.equal(s.hour, 31, 'rounded for display only');
  assert.equal(s.actions, 3);
  assert.equal(s.hospitalBackup, false);
  assert.equal(s.batteries, 2);
});

test('the wire format is compact and self-describing', () => {
  const p = pack(scene());
  assert.equal(p.v, 4);
  assert.deepEqual(p.h, ['flood', 'winter']);
  assert.equal(p.t, 30.5);
  assert.equal(p.e[0].t, 'grid');
  assert.equal(p.e[0].o, 0);
});

