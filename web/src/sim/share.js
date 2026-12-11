// Scenario links. A simulator state is small enough to travel in the hash, so a judge can be sent
// "the compound flood + winter night I built" and open exactly that scene. Nothing personal is in
// the token: it holds hazards, simulated hour, battery settings and the user's own actions.
import { initialState, validate } from './engine.js';

const B64 = {
  encode(bytes) {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  decode(token) {
    const pad = token.length % 4 ? '='.repeat(4 - (token.length % 4)) : '';
    const s = atob(token.replace(/-/g, '+').replace(/_/g, '/') + pad);
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  },
};

const text = new TextEncoder();
const read = new TextDecoder();

function packEvent(e) {
  const o = { t: e.type, h: e.hour };
  if (e.resident) o.r = e.resident;
  if (e.resource) o.x = e.resource;
  if (e.building) o.b = e.building;
  if (e.district) o.d = e.district;
  if (e.on !== undefined) o.o = e.on ? 1 : 0;
  if (e.need) o.n = e.need;
  if (e.channel) o.c = e.channel;
  return o;
}

function unpackEvent(o) {
  const e = { type: o.t, hour: o.h };
  if (o.r) e.resident = o.r;
  if (o.x) e.resource = o.x;
  if (o.b) e.building = o.b;
  if (o.d) e.district = o.d;
  if (o.o !== undefined) e.on = !!o.o;
  if (o.n) e.need = o.n;
  if (o.c) e.channel = o.c;
  return e;
}

// A compact wire format: short keys, and only the fields the engine reads back.
export function pack(state) {
  return {
    v: state.v ?? 4, h: state.hazards ?? [], t: Math.round((state.hour ?? 0) * 100) / 100,
    s: state.speed ?? 1, k: state.sky ?? 'auto', u: state.selected ?? null,
    c: { hb: state.config?.hospitalBackup !== false, b: state.config?.battery ?? {} },
    e: (state.events ?? []).map(packEvent),
    q: state.seq ?? (state.events ?? []).length,
  };
}

export function unpack(c) {
  if (!c || typeof c !== 'object' || c.v !== 4) return null;
  return validate({
    v: 4,
    hazards: c.h,
    hour: c.t,
    speed: c.s,
    sky: c.k,
    selected: c.u,
    config: { hospitalBackup: c.c?.hb, battery: c.c?.b },
    events: Array.isArray(c.e) ? c.e.map(unpackEvent) : [],
    seq: c.q,
  });
}

export function encode(state) {
  return B64.encode(text.encode(JSON.stringify(pack(state))));
}

export function decode(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    return unpack(JSON.parse(read.decode(B64.decode(token.trim()))));
  } catch {
    return null;
  }
}

// A relative link survives being served from a folder, a file server or GitHub Pages.
export function scenarioLink(state) {
  const base = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}`;
  return `${base}#/scenario?s=${encode(state)}`;
}

export function linkLength(state) {
  return scenarioLink(state).length;
}

export function summary(state) {
  const s = state ?? initialState();
  return {
    hazards: s.hazards,
    hour: Math.round(s.hour),
    actions: s.events.length,
    speed: s.speed,
    hospitalBackup: s.config?.hospitalBackup !== false,
    batteries: Object.keys(s.config?.battery ?? {}).length,
  };
}
