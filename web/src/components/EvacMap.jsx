import { useMemo, useState } from 'react';
import { useSim } from '../store.jsx';
import { BUILDING, BUILDINGS, DESTINATIONS, DISTRICTS, EDGES, NODES } from '../sim/city.js';
import { ROUTE_PREFS, planRoute } from '../sim/engine.js';
import { RESIDENTS, RESIDENT } from '../sim/residents.js';
import { SimChip } from './ui.jsx';

const SPOT = {   // where each building is drawn on the map (offset from its road node)
  hospital: [660, 60], maple: [380, 60], tower: [300, 250], pharmacy: [600, 250], library: [720, 250], transit: [450, 350],
  riverside: [380, 540], brookside: [900, 540], shelter: [930, 240],
};
const KIND_LAYER = { hospital: 'health', pharmacy: 'community', library: 'backup', transit: 'transport', shelter: 'shelters' };

export const LAYERS = {
  hazards: 'Hazard zones', shelters: 'Shelters', transport: 'Transportation', backup: 'Backup electricity and charging',
  health: 'Healthcare access', community: 'Community assistance', power: 'Electricity dependency', prevalence: 'Disability prevalence (state data)',
};

export function EvacMap({ initialResident = 'maya', prevalenceNote }) {
  const { d, select } = useSim();
  const [who, setWho] = useState(initialResident);
  const [pref, setPref] = useState('stepfree');
  const [dest, setDest] = useState('shelter');
  const [layers, setLayers] = useState(() => new Set(['hazards', 'shelters', 'transport', 'backup', 'health', 'community', 'power']));
  const plan = useMemo(() => planRoute(d, who, pref, dest), [d, who, pref, dest]);
  const toggle = (k) => setLayers((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const routeD = plan.ok ? plan.path.path.map((n, i) => `${i ? 'L' : 'M'}${NODES[n][0]},${NODES[n][1]}`).join('') : '';
  const home = BUILDING[d.residents[who].loc];
  const powerHomes = new Set(RESIDENTS.filter((r) => r.devices.some((x) => x.critical || x.kind === 'chair' || x.kind === 'aac')).map((r) => d.residents[r.id].loc));

  return (
    <div className="grid g-wide" style={{ alignItems: 'start' }}>
      <div className="stack">
        <div className="scene" style={{ background: 'var(--card)' }}>
          <svg viewBox="0 0 1000 600" role="img" aria-labelledby="evac-desc">
            <title id="evac-desc">{`Evacuation map of the fictional neighbourhood. ${plan.text}`}</title>
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" fill="var(--accent)" />
              </marker>
              <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="8" height="8" fill="none" /><line x1="0" y1="0" x2="0" y2="8" stroke="var(--coral)" strokeWidth="3" opacity=".5" />
              </pattern>
            </defs>
            <rect width="1000" height="600" fill="var(--bg-deep)" />
            {[['north', 0, 0, 1000, 200], ['center', 0, 200, 1000, 200], ['river', 0, 400, 760, 200], ['hill', 760, 400, 240, 200]].map(([k, x, y, w, h]) => (
              <g key={k}><rect x={x} y={y} width={w} height={h} fill={d.districts[k] ? 'transparent' : 'rgba(0,0,0,.25)'} stroke="var(--line)" />
                <text x={x + 10} y={y + 20} fontSize="12" fill="var(--muted)">{DISTRICTS[k]}{d.districts[k] ? '' : ' · no main power'}</text></g>
            ))}
            <rect x="0" y="560" width="1000" height="40" fill="#1d4b80" opacity=".7" />
            <text x="980" y="585" textAnchor="end" fontSize="12" fill="#b9dcff">River</text>
            {d.roads.depth > 0 && <rect x="0" y={560 - d.roads.depth * 150} width="760" height={d.roads.depth * 150} fill="#3f7fc4" opacity=".35" />}
            {layers.has('hazards') && d.roads.zones.map((z, i) => (
              <g key={i}><circle cx={z.center[0]} cy={z.center[1]} r={z.radius} fill="url(#hatch)" stroke="var(--coral)" strokeDasharray="6 6" />
                <text x={Math.max(20, z.center[0])} y={z.center[1] - Math.min(z.radius, 200) + 24} fontSize="12" fill="var(--coral)">{z.hazard === 'fire' ? 'Fire hazard zone' : 'Wildfire hazard zone'} (simulated)</text></g>
            ))}
            {EDGES.map((e) => {
              const [x1, y1] = NODES[e.a]; const [x2, y2] = NODES[e.b];
              const st = d.roads.edges[e.id];
              const mx = (x1 + x2) / 2; const my = (y1 + y2) / 2;
              const path = e.curve ? `M${x1},${y1} Q${mx + 40},${my - 60} ${x2},${y2}` : `M${x1},${y1} L${x2},${y2}`;
              return (
                <g key={e.id}>
                  <path d={path} stroke={st.open ? 'var(--raised-2)' : 'var(--coral)'} strokeWidth={e.stairs ? 6 : 14} strokeLinecap="round" fill="none"
                    strokeDasharray={e.stairs ? '2 6' : st.open ? undefined : '10 8'} opacity={st.open ? 1 : 0.8} />
                  {e.steep && <text x={mx} y={my - 12} fontSize="11" fill="var(--muted)" textAnchor="middle">steep</text>}
                  {e.stairs && <text x={mx + 10} y={my} fontSize="11" fill="var(--muted)">steps</text>}
                  {!st.open && <text x={mx} y={my + 22} fontSize="11" fill="var(--coral)" textAnchor="middle">{st.reason}</text>}
                </g>
              );
            })}
            {plan.ok && <path d={routeD} stroke="var(--accent)" strokeWidth="5" fill="none" strokeLinejoin="round" className="flow" markerEnd="url(#arrow)" />}
            {BUILDINGS.map((b) => {
              const [x, y] = SPOT[b.id];
              const layer = KIND_LAYER[b.kind];
              const dim = layer && !layers.has(layer);
              const st = d.buildings[b.id];
              const isHome = b.id === home.id;
              return (
                <g key={b.id} opacity={dim ? 0.25 : 1}>
                  <line x1={x} y1={y} x2={NODES[b.node][0]} y2={NODES[b.node][1]} stroke="var(--line-strong)" strokeDasharray="2 3" />
                  <rect x={x - 46} y={y - 18} width="92" height="36" rx="8" fill={isHome ? 'var(--raised-2)' : 'var(--card)'} stroke={isHome ? 'var(--accent)' : 'var(--line-strong)'} strokeWidth={isHome ? 2 : 1} />
                  <text x={x} y={y + 4} textAnchor="middle" fontSize="12" fill="var(--text)">{b.short}</text>
                  {layers.has('backup') && st.powered && st.source !== 'grid' && <text x={x} y={y + 32} textAnchor="middle" fontSize="10" fill="var(--amber)">{st.source} power</text>}
                  {layers.has('power') && powerHomes.has(b.id) && <circle cx={x + 40} cy={y - 14} r="6" fill="var(--amber)"><title>Residents using powered equipment</title></circle>}
                  {b.elevator && !st.elevator && <text x={x} y={y - 24} textAnchor="middle" fontSize="10" fill="var(--coral)">elevator out</text>}
                </g>
              );
            })}
            {Object.entries(NODES).map(([n, [x, y]]) => <circle key={n} cx={x} cy={y} r="4" fill="var(--text-2)" />)}
          </svg>
          <div className="scene-bar"><span className="chip sim scene-tag">Fictional neighbourhood · routes are illustrative, not verified navigation</span></div>
        </div>
        <p className="small" aria-live="polite" role="status">{plan.text}</p>
        {plan.notes.map((n) => <p key={n} className="note sim">{n}</p>)}
      </div>
      <div className="card stack" style={{ gap: 16 }}>
        <label className="field">Resident
          <select value={who} onChange={(e) => { setWho(e.target.value); select(e.target.value); }}>
            {RESIDENTS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
          <legend className="small text-2" style={{ marginBottom: 6 }}>Route preference</legend>
          {Object.entries(ROUTE_PREFS).map(([k, v]) => (
            <label key={k} className="row small" style={{ gap: 8 }}><input type="radio" name="pref" checked={pref === k} onChange={() => setPref(k)} />{v.label}</label>
          ))}
        </fieldset>
        <label className="field">Destination
          <select value={dest} onChange={(e) => setDest(e.target.value)}>
            {Object.entries(DESTINATIONS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
          <legend className="small text-2" style={{ marginBottom: 6 }}>Map layers</legend>
          {Object.entries(LAYERS).map(([k, v]) => (
            <label key={k} className="row small" style={{ gap: 8 }}><input type="checkbox" checked={layers.has(k)} onChange={() => toggle(k)} />{v}</label>
          ))}
        </fieldset>
        {layers.has('prevalence') && <p className="note data">{prevalenceNote || 'Choose a state in the sidebar to see its survey estimate.'} State-level estimates are not mapped onto this fictional neighbourhood.</p>}
        <p className="xs muted"><SimChip /> {RESIDENT[who].prefers}</p>
      </div>
    </div>
  );
}
