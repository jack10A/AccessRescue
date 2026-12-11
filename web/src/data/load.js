import { useEffect, useState } from 'react';
import { objects } from './stats.js';

// Gold-layer exports from webdata.py. Each file is fetched once per visit and shared.
const cache = new Map();
const BASE = import.meta.env.BASE_URL;

const PREPARE = {
  survey: (j) => ({ ...j, rows: objects(j) }),
  power_state: (j) => ({ month: objects(j.month), annual: objects(j.annual) }),
  county_december: (j) => objects(j),
  county_month_2022: (j) => ({ labels: j.labels, rows: objects(j) }),
  county_month_2023: (j) => ({ labels: j.labels, rows: objects(j) }),
  clusters: (j) => ({ ...j, county: { ...j.county, assignments: objects(j.county.assignments) } }),
  tables: (j) => ({ ...j, simulation_counties: objects(j.simulation_counties) }),
};

export function fetchData(name) {
  if (!cache.has(name)) {
    cache.set(name, fetch(`${BASE}data/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(`${name}.json could not be loaded (${r.status}). Run python webdata.py.`);
      return r.json();
    }).then((j) => (PREPARE[name] ? PREPARE[name](j) : j)).catch((e) => { cache.delete(name); throw e; }));
  }
  return cache.get(name);
}

// useData('survey', 'meta') -> { data: {survey, meta} | null, error }
export function useData(...names) {
  const key = names.join('|');
  const [out, setOut] = useState({ data: null, error: null });
  useEffect(() => {
    let alive = true;
    Promise.all(names.map(fetchData)).then((values) => {
      if (alive) setOut({ data: Object.fromEntries(names.map((n, i) => [n, values[i]])), error: null });
    }).catch((error) => alive && setOut({ data: null, error }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return out;
}

let topo = null;
export function loadStates() {
  if (!topo) topo = import('us-atlas/states-10m.json').then((m) => m.default);
  return topo;
}
let counties = null;
export function loadCounties() {
  if (!counties) counties = import('us-atlas/counties-10m.json').then((m) => m.default);
  return counties;
}

export async function api(path, body) {
  const r = await fetch(`${BASE}api/${path}`.replace(/^\.\//, '/'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`The data API answered ${r.status}.`);
  const j = await r.json();
  return j;
}
