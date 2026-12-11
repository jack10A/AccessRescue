// The shared simulation engine. Pure functions only, so every page derives the same city from the same state
// and the timeline can be scrubbed backwards and forwards with identical results.
//
// The user's actions are stored as time-stamped events. derive() replays hour 0 up to the requested hour in
// quarter-hour steps, so a battery level, a request or a vehicle position depends only on (hazards, events, hour).
// Every rule here is an illustrative teaching model (see hazards.js), never a prediction.

import { BUILDING, BUILDINGS, DEPOT, DESTINATIONS, EDGES, NODES, edgeLength, edgeMid } from './city.js';
import { HAZARDS, HAZARD_IDS, HORIZON, floodDepth, isNight, temperature } from './hazards.js';
import { RESIDENT, RESIDENTS } from './residents.js';
import { NEEDS, RESOURCES, RESOURCE_IDS, mismatchReason } from './resources.js';

export const SCHEMA = 4;
const STEP = 0.25;
const SPEED_PX_PER_HOUR = 420;   // map units a vehicle covers per simulated hour

export function initialState() {
  return { v: SCHEMA, hazards: [], hour: 0, speed: 1, sky: 'auto', events: [], selected: null,
           config: { hospitalBackup: true, battery: {} }, seq: 0 };
}

const EVENT_TYPES = new Set(['grid', 'assign', 'call', 'alert', 'deploy']);

// Accept a stored state only if it has the current shape; otherwise start clean (never crash mid-demo).
export function validate(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== SCHEMA) return null;
  const base = initialState();
  const hazards = Array.isArray(raw.hazards) ? raw.hazards.filter((h) => HAZARD_IDS.includes(h)) : [];
  const events = Array.isArray(raw.events) ? raw.events.filter((e) => e && EVENT_TYPES.has(e.type) && Number.isFinite(e.hour)
    && (!e.resident || RESIDENT[e.resident]) && (!e.resource || RESOURCES[e.resource]) && (!e.building || BUILDING[e.building])
    && (e.type !== 'assign' || (e.resident && e.resource))) : [];
  const hour = Number.isFinite(raw.hour) ? Math.min(HORIZON, Math.max(0, raw.hour)) : 0;
  return {
    ...base, hazards, events, hour,
    speed: [0.5, 1, 2, 4].includes(raw.speed) ? raw.speed : 1,
    sky: ['auto', 'day', 'night'].includes(raw.sky) ? raw.sky : 'auto',
    selected: RESIDENT[raw.selected] ? raw.selected : null,
    config: { hospitalBackup: raw.config?.hospitalBackup !== false, battery: sanitizeBattery(raw.config?.battery) },
    seq: Number.isFinite(raw.seq) ? raw.seq : events.length,
  };
}

function sanitizeBattery(b) {
  const out = {};
  for (const [k, v] of Object.entries(b || {})) if (RESIDENT[k] && Number.isFinite(v)) out[k] = Math.min(1, Math.max(0, v));
  return out;
}

// ---- infrastructure ------------------------------------------------------------------------------------------
function hazardStart(id) {
  return HAZARDS[id].events[0][0];
}

function gridCauseActive(hazards, district, h, after = -Infinity) {
  return hazards.some((id) => HAZARDS[id].grid.some((c) => (c.district === 'all' || c.district === district)
    && c.from <= h && h < c.to && c.from > after));
}

export function gridOn(state, district, h) {
  const manual = state.events.filter((e) => e.type === 'grid' && e.hour <= h && (e.district === 'all' || e.district === district));
  const last = manual.length ? manual.reduce((a, b) => (b.hour >= a.hour ? b : a)) : null;
  if (last && !last.on) return false;
  if (last && last.on) return !gridCauseActive(state.hazards, district, h, last.hour);
  return !gridCauseActive(state.hazards, district, h);
}

function zoneAt(id, h) {
  const z = HAZARDS[id].zone;
  if (!z || h < z.from || h >= z.to) return null;
  const r = z.radius(h);
  return r > 0 ? { center: z.center, radius: r, hazard: id } : null;
}

export function zones(hazards, h) {
  return hazards.map((id) => zoneAt(id, h)).filter(Boolean);
}

function inZone(point, zs) {
  return zs.find((z) => Math.hypot(point[0] - z.center[0], point[1] - z.center[1]) <= z.radius);
}

export function roads(hazards, h) {
  const zs = zones(hazards, h);
  const depth = hazards.includes('flood') ? floodDepth(h) : 0;
  const snow = hazards.includes('winter') && h >= 8 && h < 48;
  const out = {};
  for (const e of EDGES) {
    let reason = null;
    if (e.low && depth >= e.low) reason = 'Flooded';
    else if (snow && e.steep) reason = 'Closed by snow and ice';
    const z = inZone(edgeMid(e), zs);
    if (!reason && z) reason = z.hazard === 'fire' ? 'Fire hazard zone' : 'Wildfire hazard zone';
    out[e.id] = { open: !reason, reason };
  }
  return { edges: out, slow: snow ? 1.6 : 1, depth, zones: zs };
}

// modes: vehicle and wheelchair avoid stairs; wheelchair also avoids steep roads; walk uses everything open.
export function route(from, to, mode, roadState) {
  if (from === to) return { path: [from], edges: [], length: 0 };
  const dist = { [from]: 0 };
  const prev = {};
  const done = new Set();
  const usable = EDGES.filter((e) => roadState.edges[e.id].open && !(e.stairs && mode !== 'walk') && !(e.steep && mode === 'wheelchair'));
  while (true) {
    let u = null;
    for (const n of Object.keys(dist)) if (!done.has(n) && (u === null || dist[n] < dist[u])) u = n;
    if (u === null) return null;
    if (u === to) break;
    done.add(u);
    for (const e of usable) {
      const v = e.a === u ? e.b : e.b === u ? e.a : null;
      if (!v || done.has(v)) continue;
      const d = dist[u] + edgeLength(e);
      if (dist[v] === undefined || d < dist[v]) { dist[v] = d; prev[v] = { node: u, edge: e }; }
    }
  }
  const path = [to];
  const edges = [];
  for (let n = to; n !== from; n = prev[n].node) { edges.unshift(prev[n].edge); path.unshift(prev[n].node); }
  return { path, edges, length: dist[to] };
}

function buildingPowered(state, b, h, generators) {
  if (gridOn(state, b.district, h)) return { powered: true, source: 'grid' };
  if (generators.has(b.id)) return { powered: true, source: 'generator' };
  if (b.backup && (b.id !== 'hospital' || state.config.hospitalBackup)) return { powered: true, source: 'backup' };
  return { powered: false, source: null };
}

// ---- residents and requests ----------------------------------------------------------------------------------
const ALT_CHANNELS = ['audio', 'braille', 'visual', 'sign', 'easy', 'aac'];

function started(state, h) {
  const starts = state.hazards.map(hazardStart).filter((s) => s <= h);
  return starts.length ? h - Math.min(...starts) : -1;   // hours since the first active hazard began
}

function needsAt(state, r, ctx) {
  const { h, loc, power, elevatorOk, battery, charging, zs, depth } = ctx;
  const since = started(state, h);
  const b = BUILDING[loc];
  const atHome = loc === r.home;
  const needs = [];
  const has = (k) => r.brfss.includes(k);
  for (const d of r.devices) {
    if (d.drain <= 0) continue;
    const level = battery[d.id];
    if (!power && !charging && level < (d.critical ? 0.55 : 0.4)) needs.push('power');
    if (d.critical && !power && !charging && level < 0.2) needs.push('medical');
  }
  if (atHome && r.floor > 0 && b.elevator && !elevatorOk && has('mobility')) needs.push('stairs');
  if (atHome) {
    const fire = state.hazards.includes('fire') && r.home === HAZARDS.fire.building.id && h >= HAZARDS.fire.building.from && h < HAZARDS.fire.building.to;
    const flood = state.hazards.includes('flood') && b.low && depth >= 0.45;
    const wild = inZone(NODES[b.node], zs.filter((z) => z.hazard === 'wildfire'));
    if (fire || flood || wild) needs.push('evacuation');
  }
  if (since >= 0.5 && r.comms.some((c) => ALT_CHANNELS.includes(c))) needs.push('comms');
  if (since >= 4 && has('self_care') && state.hazards.some((id) => id !== 'fire' && id !== 'wildfire')) needs.push('care');
  if (since >= 12 && has('independent_living')) needs.push('supplies');
  if (since >= 6 && r.alone && loc !== 'shelter' && loc !== 'hospital') needs.push('welfare');
  if (state.hazards.includes('heat') && h >= 6 && loc !== 'shelter' && loc !== 'hospital' && (r.age >= 65 || r.devices.some((d) => d.critical))) needs.push('cooling');
  if (r.profiles.includes('sensory') && loc !== 'shelter' && ((state.hazards.includes('heat') && h >= 26) || (state.hazards.includes('flood') && h >= 20)
      || (state.hazards.includes('wildfire') && h >= 30))) needs.push('quiet');
  return [...new Set(needs)];
}

// derive(state, hour?) -> everything a view needs at that hour.
export function derive(state, hour = state.hour) {
  const H = Math.min(HORIZON, Math.max(0, hour));
  const residents = {};
  for (const r of RESIDENTS) {
    const battery = {};
    for (const d of r.devices) battery[d.id] = d.drain > 0 ? (state.config.battery[r.id] ?? d.start) : 1;
    residents[r.id] = { loc: r.home, battery, needs: [], power: true };
  }
  const requests = new Map();       // key resident:need -> request
  const generators = new Set();     // building ids with an arrived generator
  const assignments = [];
  const log = [];
  const pending = [...state.events].sort((a, b) => a.hour - b.hour || a.id - b.id);
  let cursor = 0;
  const alerts = new Set();
  const calls = [];

  const snapshot = (t) => {
    const rs = roads(state.hazards, t);
    const power = {};
    for (const b of BUILDINGS) power[b.id] = buildingPowered(state, b, t, generators);
    return { rs, power };
  };

  let t = 0;
  let env = snapshot(0);
  while (true) {
    // apply events whose time has come
    while (cursor < pending.length && pending[cursor].hour <= t + 1e-9 && pending[cursor].hour <= H + 1e-9) {
      const e = pending[cursor++];
      if (e.type === 'assign') assignments.push(planAssignment(e, residents, env, state));
      if (e.type === 'deploy') assignments.push(planDeploy(e, env));
      if (e.type === 'alert') alerts.add(e.resident);
      if (e.type === 'call') calls.push(e);
    }
    // arrivals
    for (const a of assignments) {
      if (a.ok && !a.arrivedApplied && a.arrival <= t + 1e-9) {
        a.arrivedApplied = true;
        const res = RESOURCES[a.resource];
        if (res.building) generators.add(a.target);
        if (res.relocate) residents[a.resident].loc = res.relocate === 'hospital' ? 'hospital' : 'shelter';
      }
    }
    env = snapshot(t);
    const zs = env.rs.zones;
    for (const r of RESIDENTS) {
      const s = residents[r.id];
      const b = BUILDING[s.loc];
      const p = env.power[s.loc];
      const charging = assignments.some((a) => a.ok && a.resident === r.id && a.resource === 'charger' && a.arrival <= t);
      const elevatorOk = b.elevator && p.powered && !(state.hazards.includes('fire') && b.id === 'tower' && t >= 1 && t < 24);
      s.power = p.powered; s.charging = charging; s.elevatorOk = elevatorOk;
      const needs = needsAt(state, r, { h: t, loc: s.loc, power: p.powered, elevatorOk, battery: s.battery, charging, zs, depth: env.rs.depth });
      for (const c of calls) if (c.resident === r.id && !needs.includes(c.need)) needs.push(c.need);
      if (alerts.has(r.id)) { const i = needs.indexOf('comms'); if (i >= 0) needs.splice(i, 1); }
      s.needs = needs;
      for (const n of needs) {
        const key = `${r.id}:${n}`;
        if (!requests.has(key)) requests.set(key, { id: key, resident: r.id, need: n, opened: t });
      }
    }
    if (t >= H) break;
    const dt = Math.min(STEP, H - t);
    for (const r of RESIDENTS) {
      const s = residents[r.id];
      for (const d of r.devices) {
        if (d.drain <= 0) continue;
        const rate = s.power || s.charging ? 0.3 : -d.drain * (state.hazards.includes('heat') && d.kind === 'chair' ? 1.3 : 1);
        s.battery[d.id] = Math.min(1, Math.max(0, s.battery[d.id] + rate * dt));
      }
    }
    t = Math.min(H, t + STEP);
  }

  // request status at H
  const list = [...requests.values()].map((q) => {
    const r = residents[q.resident];
    const match = assignments.find((a) => a.ok && a.resident === q.resident && RESOURCES[a.resource].serves.includes(q.need) && a.hour <= H);
    const alerted = q.need === 'comms' && alerts.has(q.resident);
    const generator = q.need === 'power' && generators.has(r.loc);
    let status = 'open';
    if (alerted || generator || (match && match.arrival <= H)) status = 'supported';
    else if (match) status = 'enroute';
    else if (!r.needs.includes(q.need)) status = 'cleared';
    const urgent = q.need === 'medical' || q.need === 'evacuation' || q.need === 'stairs'
      || (q.need === 'power' && RESIDENT[q.resident].devices.some((d) => d.critical && r.battery[d.id] < 0.35));
    return { ...q, status, urgent: urgent && status === 'open', assignment: match || null };
  }).sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.urgent - a.urgent || a.opened - b.opened);

  // units in use at H
  const units = {};
  for (const id of RESOURCE_IDS) {
    const busy = assignments.filter((a) => a.ok && a.resource === id && a.hour <= H && H < a.arrival + RESOURCES[id].service).length;
    units[id] = { total: RESOURCES[id].count, busy, available: RESOURCES[id].count - busy };
  }

  // log
  for (const id of state.hazards) for (const [h, text] of HAZARDS[id].events) if (h <= H) log.push({ hour: h, kind: 'hazard', hazard: id, text });
  for (const q of list) log.push({ hour: q.opened, kind: 'request', text: `${RESIDENT[q.resident].name.split(' ')[0]}: ${NEEDS[q.need].label} requested`, resident: q.resident });
  for (const e of state.events) {
    if (e.hour > H) continue;
    if (e.type === 'grid') log.push({ hour: e.hour, kind: 'action', text: `${e.on ? 'Power restored' : 'Main supply switched off'}${e.district === 'all' ? '' : ` in the ${e.district} district`} (control room)` });
    if (e.type === 'alert') log.push({ hour: e.hour, kind: 'action', text: `Accessible alert sent to ${RESIDENT[e.resident].name.split(' ')[0]} by ${e.channel || 'preferred channel'}` });
    if (e.type === 'call') log.push({ hour: e.hour, kind: 'request', text: `${RESIDENT[e.resident].name.split(' ')[0]} asked for ${NEEDS[e.need].label.toLowerCase()}` });
  }
  for (const a of assignments) {
    if (!a.ok) continue;
    const to = a.resident ? RESIDENT[a.resident].name.split(' ')[0] : BUILDING[a.target].name;
    log.push({ hour: a.hour, kind: 'action', text: `${RESOURCES[a.resource].short} dispatched to ${to}` });
    if (a.arrival <= H) log.push({ hour: a.arrival, kind: 'done', text: a.resident ? `${RESOURCES[a.resource].short} reached ${to}: request addressed in the simulation` : `Generator running at ${to}` });
  }
  log.sort((a, b) => b.hour - a.hour);

  const districts = {};
  for (const d of ['north', 'center', 'river', 'hill']) districts[d] = gridOn(state, d, H);
  const buildings = {};
  for (const b of BUILDINGS) {
    const p = buildingPowered(state, b, H, generators);
    const onFire = state.hazards.includes('fire') && b.id === 'tower' && H >= 1 && H < 24;
    buildings[b.id] = { ...p, elevator: b.elevator && p.powered && !onFire, onFire, flooded: !!b.low && env.rs.depth >= 0.45, generator: generators.has(b.id) };
  }
  const relevant = list.filter((q) => q.status !== 'cleared');
  return {
    hour: H, night: isNight(H, state.sky), temp: temperature(state.hazards, H), hazards: state.hazards,
    roads: env.rs, districts, gridAll: Object.values(districts).every(Boolean), buildings, residents,
    requests: list, units, assignments: assignments.filter((a) => a.ok && a.hour <= H).map((a) => ({ ...a, progress: Math.min(1, (H - a.hour) / Math.max(0.01, a.arrival - a.hour)) })),
    log: log.slice(0, 80),
    progress: { total: relevant.length, supported: relevant.filter((q) => q.status === 'supported').length,
                enroute: relevant.filter((q) => q.status === 'enroute').length, open: relevant.filter((q) => q.status === 'open').length },
  };
}

function planAssignment(e, residents, env, state) {
  const res = RESOURCES[e.resource];
  const s = residents[e.resident];
  const b = BUILDING[s.loc];
  if (!res.travel) return { ...e, ok: true, target: b.id, travel: 0.25, arrival: e.hour + 0.25 };
  const path = route(DEPOT, b.node, 'vehicle', env.rs);
  if (!path) return { ...e, ok: false };
  const travel = 0.25 + (path.length / SPEED_PX_PER_HOUR) * env.rs.slow;
  return { ...e, ok: true, target: b.id, travel, arrival: e.hour + travel, path: path.path };
}

function planDeploy(e, env) {
  const b = BUILDING[e.building];
  const path = route(DEPOT, b.node, 'vehicle', env.rs);
  if (!path) return { ...e, resource: 'generator', resident: null, ok: false };
  const travel = 0.25 + (path.length / SPEED_PX_PER_HOUR) * env.rs.slow;
  return { ...e, resource: 'generator', resident: null, ok: true, target: b.id, travel, arrival: e.hour + travel, path: path.path };
}

export function checkDeploy(derived, buildingId) {
  const b = BUILDING[buildingId];
  if (derived.buildings[buildingId].generator) return { ok: false, reason: `${b.name} already has a generator.` };
  if (derived.units.generator.available <= 0) return { ok: false, reason: 'Both simulated generators are in use. Restore the grid or move on to charging stations.' };
  if (!route(DEPOT, b.node, 'vehicle', derived.roads)) return { ok: false, reason: `No open road reaches ${b.name} right now in the simulation.` };
  return { ok: true };
}

// Can this resource help this resident right now? Used before dispatch, for feedback and for button states.
export function checkAssignment(state, derived, residentId, resourceId) {
  const r = RESIDENT[residentId];
  const res = RESOURCES[resourceId];
  const open = derived.requests.filter((q) => q.resident === residentId && q.status === 'open').map((q) => q.need);
  const first = r.name.split(' ')[0];
  const fits = open.filter((n) => res.serves.includes(n));
  if (!fits.length) return { ok: false, reason: mismatchReason(resourceId, open, first) };
  if (derived.units[resourceId].available <= 0) return { ok: false, reason: `No ${res.short.toLowerCase()} is free in the simulation. Units return to the pool when their task ends, or choose another resource.` };
  if (res.travel) {
    const b = BUILDING[derived.residents[residentId].loc];
    if (!route(DEPOT, b.node, 'vehicle', derived.roads)) return { ok: false, reason: `No open road reaches ${b.name} right now in the simulation. Try later on the timeline or a resource that does not need to drive.` };
  }
  return { ok: true, need: fits[0], reason: `${res.label} can meet ${first}'s request for ${fits.map((n) => NEEDS[n].label.toLowerCase()).join(' and ')}.` };
}

// What the simulation did for one resident so far, for the "what helped me" line on their card:
// support that has arrived, support still on the way, and an accessible alert if one was sent.
export function helpReceived(derived, state, residentId) {
  const done = [];
  const coming = [];
  for (const a of derived.assignments) {
    if (a.resident !== residentId) continue;
    (a.arrival <= derived.hour ? done : coming).push(RESOURCES[a.resource].label);
  }
  if (state.events.some((e) => e.type === 'alert' && e.resident === residentId && e.hour <= derived.hour)) done.push('Accessible alert');
  return { done: [...new Set(done)], coming: [...new Set(coming)] };
}

// ---- evacuation routes for the map --------------------------------------------------------------------------
export const ROUTE_PREFS = {
  stepfree: { label: 'Step-free route', mode: 'stepfree' },
  wheelchair: { label: 'Wheelchair-accessible route', mode: 'wheelchair' },
  shortest: { label: 'Shortest available route', mode: 'walk' },
  assisted: { label: 'Assisted evacuation', mode: 'walk' },
  transport: { label: 'Accessible transport', mode: 'vehicle' },
};

export function planRoute(derived, residentId, prefId, destId) {
  const r = RESIDENT[residentId];
  const s = derived.residents[residentId];
  const b = BUILDING[s.loc];
  const dest = DESTINATIONS[destId];
  const pref = ROUTE_PREFS[prefId];
  const notes = [];
  if (s.loc === r.home && r.floor > 0) {
    if (b.elevator && !derived.buildings[b.id].elevator) {
      notes.push(`Elevator out at ${b.name}: leaving floor ${r.floor} without steps needs trained helpers with an evacuation chair.`);
    } else if (!b.elevator && (prefId === 'stepfree' || prefId === 'wheelchair')) {
      notes.push(`${b.name} has no elevator: floor ${r.floor} is not step-free.`);
    }
  }
  const mode = pref.mode === 'stepfree' ? 'vehicle' : pref.mode;   // step-free: no stairs, steep roads allowed
  let path;
  if (prefId === 'transport') {
    const leg1 = route(b.node, DESTINATIONS.transit.node, 'wheelchair', derived.roads);
    const leg2 = route(DESTINATIONS.transit.node, dest.node, 'vehicle', derived.roads);
    path = leg1 && leg2 ? { path: [...leg1.path, ...leg2.path.slice(1)], edges: [...leg1.edges, ...leg2.edges], length: leg1.length + leg2.length, vehicleFrom: leg1.edges.length } : null;
    if (path) notes.push('Wheel or walk to the transit hub, then a low-floor bus or paratransit vehicle.');
  } else {
    path = route(b.node, dest.node, mode, derived.roads);
  }
  if (prefId === 'assisted') notes.push('Trained helpers go with the resident and can use steps if needed.');
  if (!path) {
    const closed = Object.entries(derived.roads.edges).filter(([, v]) => !v.open).map(([id, v]) => `${EDGES.find((e) => e.id === id).name} (${v.reason.toLowerCase()})`);
    return { ok: false, notes, text: `No ${pref.label.toLowerCase()} reaches the ${dest.label.toLowerCase()} from ${b.name} at this hour in the simulation.`
      + (closed.length ? ` Closed: ${closed.join(', ')}.` : '') + ' Consider assisted evacuation, another destination or sheltering in place with support.' };
  }
  const speed = prefId === 'transport' ? 900 : prefId === 'wheelchair' || prefId === 'stepfree' ? 250 : 300;   // map units per 10 minutes, illustrative
  const minutes = Math.max(2, Math.round((path.length / speed) * 10 * derived.roads.slow));
  const streets = path.edges.map((e) => e.name);
  const text = `${pref.label} from ${b.name} to the ${dest.label.toLowerCase()}: ${streets.length ? 'via ' + streets.join(', then ') : 'already there'}. About ${minutes} minutes in this simulation.`;
  return { ok: true, path, notes, text, minutes };
}

export function hazardMarkers(state) {
  return state.hazards.flatMap((id) => HAZARDS[id].events.map(([hour, text]) => ({ hour, text, hazard: id })));
}
