import { useMemo, useState } from 'react';
import { Power, PlugZap, RotateCw } from 'lucide-react';
import { useAnnounce, usePrefs, useSim } from '../store.jsx';
import { cue } from '../services/feedback.js';
import { BUILDING, BUILDINGS, DISTRICTS } from '../sim/city.js';
import { checkDeploy, derive } from '../sim/engine.js';
import { EFFECT_NODES, HAZARDS, HAZARD_IDS, LINKS } from '../sim/hazards.js';
import { RESIDENTS } from '../sim/residents.js';
import { RESOURCES } from '../sim/resources.js';
import { LivingCity } from './LivingCity.jsx';
import { I, SimChip, Switch, residentStatus } from './ui.jsx';

const key = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };

// ---- Electricity: smart grid control room ------------------------------------------------------------------------
const SUB = { north: [330, 110], center: [520, 230], river: [740, 360], hill: [900, 170] };

export function GridRoom({ onSelect, selected }) {
  const { state, d, addEvent } = useSim();
  const { prefs } = usePrefs();
  const announce = useAnnounce();
  const allOn = d.gridAll;
  const setGrid = (district, on) => {
    addEvent({ type: 'grid', district, on });
    cue(on ? 'confirm' : 'shutdown', prefs);
    announce(`${on ? 'Power restored' : 'Main supply switched off'} ${district === 'all' ? 'citywide' : `in the ${DISTRICTS[district]}`} at hour ${Math.floor(state.hour)} (simulation).`);
  };
  const restoreSequence = () => {
    const order = ['north', 'center', 'hill', 'river'];
    order.forEach((dist, i) => addEvent({ type: 'grid', district: dist, on: true, hour: state.hour + 0.5 + i }));
    announce('Staged restoration scheduled: North (hospital) first, then Center, Hill and River, one hour apart. Press play to watch it.');
  };
  const deploy = (bid) => {
    const c = checkDeploy(d, bid);
    if (!c.ok) { cue('error', prefs); announce(c.reason, 'warn'); return; }
    addEvent({ type: 'deploy', building: bid });
    cue('generator', prefs);
    announce(`Generator sent to ${BUILDING[bid].name}. It runs once it arrives (simulation).`);
  };
  return (
    <div className="stack">
      <div className="row">
        <button type="button" className="btn primary" onClick={() => setGrid('all', !allOn)}>{I(Power)}{allOn ? 'Switch off main supply' : 'Restore main supply'}</button>
        <button type="button" className="btn" onClick={restoreSequence} disabled={allOn}>{I(RotateCw)}Staged restoration</button>
        <span className="xs muted">Generators free: <b className="num">{d.units.generator.available}</b> of {d.units.generator.total}</span>
        <SimChip>Simulated grid</SimChip>
      </div>
      <div className="scene" style={{ background: '#060a14' }}>
        <svg viewBox="0 0 1100 460" role="group" aria-label="Smart grid control room. Select a substation to switch its district, or a building to send a generator.">
          <desc>{Object.entries(d.districts).map(([k, v]) => `${DISTRICTS[k]} ${v ? 'powered' : 'without main power'}`).join('. ')}</desc>
          <rect width="1100" height="460" fill="#060a14" />
          {[...Array(23)].map((_, i) => <line key={i} x1={i * 50} x2={i * 50} y1="0" y2="460" stroke="#eaf3ff" opacity=".03" />)}
          {[...Array(10)].map((_, i) => <line key={`h${i}`} y1={i * 50} y2={i * 50} x1="0" x2="1100" stroke="#eaf3ff" opacity=".03" />)}
          {/* power station */}
          <g role="button" tabIndex={0} className="clickable" aria-label={`Power station: ${allOn ? 'supplying every district' : 'supply interrupted'}. Activate to ${allOn ? 'switch off' : 'restore'} the main supply.`}
            onClick={() => setGrid('all', !allOn)} onKeyDown={key(() => setGrid('all', !allOn))}>
            <rect className="hit" x="30" y="170" width="150" height="150" rx="10" />
            <rect x="40" y="220" width="130" height="90" rx="6" fill="#1b2740" />
            <rect x="60" y="180" width="22" height="44" fill="#22304d" /><rect x="100" y="190" width="22" height="34" fill="#22304d" />
            <path d="M95 240l-12 22h14l-8 22" stroke={allOn ? '#ffd280' : '#56657a'} strokeWidth="5" fill="none" />
            <text x="105" y="340" textAnchor="middle" fontSize="13" fill="#c9d4e2">Power station</text>
          </g>
          {Object.entries(SUB).map(([dist, [x, y]]) => {
            const on = d.districts[dist];
            const line = `M170 260 C ${260} ${260}, ${x - 120} ${y}, ${x - 20} ${y}`;
            return (
              <g key={dist}>
                <path d={line} stroke="#1b2740" strokeWidth="8" fill="none" />
                {on && <path d={line} stroke="#ffd280" strokeWidth="3" fill="none" className="flow" />}
                <g role="button" tabIndex={0} className="clickable" aria-label={`${DISTRICTS[dist]} substation: ${on ? 'on' : 'off'}. Activate to switch.`}
                  onClick={() => setGrid(dist, !on)} onKeyDown={key(() => setGrid(dist, !on))}>
                  <rect className="hit" x={x - 26} y={y - 26} width="52" height="52" rx="10" />
                  <rect x={x - 20} y={y - 20} width="40" height="40" rx="8" fill={on ? '#2b3550' : '#1a1f2c'} stroke={on ? '#ffd280' : '#ff786f'} strokeWidth="2" />
                  <path d={`M${x - 4} ${y - 10}l-6 11h8l-4 10`} stroke={on ? '#ffd280' : '#56657a'} strokeWidth="3" fill="none" />
                  <text x={x} y={y + 40} textAnchor="middle" fontSize="12" fill="#c9d4e2">{DISTRICTS[dist]}</text>
                  <text x={x} y={y + 55} textAnchor="middle" fontSize="11" fill={on ? '#4cc38a' : '#ff786f'}>{on ? 'on' : 'off'}</text>
                </g>
                {BUILDINGS.filter((b) => b.district === dist).map((b, i) => {
                  const bx = x + 70 + (i % 2) * 70; const by = y - 30 + Math.floor(i / 2) * 70 + (i % 2) * 10;
                  const st = d.buildings[b.id];
                  return (
                    <g key={b.id}>
                      <path d={`M${x + 20} ${y} L${bx} ${by + 20}`} stroke={st.powered ? (st.source === 'grid' ? '#ffd280' : '#65e6c6') : '#1b2740'} strokeWidth="2" className={st.powered ? 'flow' : undefined} />
                      <g role="button" tabIndex={0} className="clickable" aria-pressed={selected === b.id}
                        aria-label={`${b.name}: ${st.powered ? `${st.source} power` : 'no power'}. Activate for details${st.powered ? '' : ' or to send a generator'}.`}
                        onClick={() => onSelect?.(b.id)} onKeyDown={key(() => onSelect?.(b.id))}>
                        <rect className="hit" x={bx - 4} y={by - 4} width="58" height="48" rx="8" />
                        <rect x={bx} y={by} width="50" height="40" rx="6" fill={st.powered ? '#22304d' : '#111827'} stroke={selected === b.id ? '#65e6c6' : 'transparent'} strokeWidth="2" />
                        {[0, 1, 2].map((k) => <rect key={k} x={bx + 7 + k * 13} y={by + 10} width="9" height="9" rx="1.5" fill={st.powered ? '#ffd280' : '#1a2133'} />)}
                        {st.generator && <rect x={bx + 36} y={by + 26} width="12" height="12" rx="2" fill="#65e6c6" />}
                        <text x={bx + 25} y={by + 56} textAnchor="middle" fontSize="10" fill="#a7b2c6">{b.short}</text>
                      </g>
                    </g>
                  );
                })}
              </g>
            );
          })}
          <g transform="translate(30 410)">
            <rect width="12" height="4" y="4" fill="#ffd280" /><text x="18" y="10" fontSize="11" fill="#a7b2c6">main supply</text>
            <rect x="110" width="12" height="4" y="4" fill="#65e6c6" /><text x="128" y="10" fontSize="11" fill="#a7b2c6">backup or generator</text>
            <rect x="270" width="12" height="4" y="4" fill="#1b2740" /><text x="288" y="10" fontSize="11" fill="#a7b2c6">no power</text>
          </g>
        </svg>
      </div>
      {selected && BUILDING[selected] && (
        <div className="card row" style={{ justifyContent: 'space-between' }}>
          <div className="stack" style={{ gap: 2 }}>
            <strong style={{ fontWeight: 500 }}>{BUILDING[selected].name}</strong>
            <span className="small text-2">{BUILDING[selected].note}</span>
            <span className="small">{d.buildings[selected].powered ? `Powered by ${d.buildings[selected].source}.` : 'No power.'} {BUILDING[selected].elevator ? (d.buildings[selected].elevator ? 'Elevator working.' : 'Elevator out.') : ''}
              {' '}{RESIDENTS.filter((r) => d.residents[r.id].loc === selected).map((r) => r.name).join(', ') || 'No simulated residents here.'}</span>
          </div>
          <button type="button" className="btn" onClick={() => deploy(selected)} disabled={d.buildings[selected].generator}>{I(PlugZap)}Send generator</button>
        </div>
      )}
    </div>
  );
}

// ---- Healthcare: virtual hospital ----------------------------------------------------------------------------------
export const ROOMS = [
  { id: 'gen', name: 'Generator room', floor: -1, x: 0, w: 2, critical: true, text: 'Diesel generator and transfer switch. Hospitals usually test backup power on a schedule; the fuel supply sets how long it can run.' },
  { id: 'er', name: 'Emergency department', floor: 0, x: 0, w: 2, critical: true, text: 'Triage, resuscitation bays and a step-free ambulance entrance. During outages, patients who rely on home equipment often arrive to charge or use oxygen.' },
  { id: 'entrance', name: 'Accessible entrance', floor: 0, x: 2, w: 1, critical: true, text: 'Ramp, automatic doors and a wheelchair loan point. Automatic doors need power or a manual override.' },
  { id: 'pharmacy', name: 'Pharmacy', floor: 0, x: 3, w: 1, critical: true, text: 'Medicines that need refrigeration (insulin, some biologics) stay on the backup circuit.' },
  { id: 'dialysis', name: 'Dialysis unit', floor: 1, x: 0, w: 2, critical: true, text: 'Dialysis needs power and clean water. Outpatients may need rescheduling or transport when roads close.' },
  { id: 'imaging', name: 'Imaging', floor: 1, x: 2, w: 2, critical: false, text: 'MRI and CT draw heavy power. Non-urgent scans pause on backup to save fuel.' },
  { id: 'icu', name: 'Intensive care', floor: 2, x: 0, w: 2, critical: true, text: 'Ventilators and monitors stay on the critical branch with battery backup at the bedside.' },
  { id: 'wards', name: 'Patient rooms', floor: 2, x: 2, w: 2, critical: false, text: 'Lighting drops to essential circuits. Nurse call systems stay on.' },
  { id: 'care', name: 'Caregiver and family room', floor: 3, x: 0, w: 2, critical: false, text: 'Space for personal care assistants and interpreters who come with patients, so support continues in hospital.' },
  { id: 'offices', name: 'Offices and records', floor: 3, x: 2, w: 2, critical: false, text: 'Non-essential. Paper downtime forms replace screens when systems are off.' },
];

export function Hospital({ selected, onSelect }) {
  const { state, d, addEvent, config } = useSim();
  const announce = useAnnounce();
  const grid = d.districts.north;
  const backup = state.config.hospitalBackup;
  const roomOn = (r) => (r.id === 'gen' ? !grid && backup : grid || (backup && r.critical));
  const elevator = grid || backup;
  const ambulances = d.assignments.filter((a) => a.resource === 'ambulance' && a.progress >= 1).length;
  const W = 900; const fh = 80; const top = 60;
  const fy = (f) => top + (3 - f) * fh;
  return (
    <div className="stack">
      <div className="row">
        <button type="button" className="btn primary" onClick={() => { addEvent({ type: 'grid', district: 'north', on: !grid }); announce(grid ? 'Blackout in the North district: the hospital switches to its configured backup if available.' : 'Main power restored to the hospital.'); }}>
          {I(Power)}{grid ? 'Simulate blackout' : 'Restore main power'}</button>
        <Switch label="Backup generator configured" checked={backup} onChange={(v) => { config({ hospitalBackup: v }); announce(v ? 'Hospital backup generator configured.' : 'Hospital backup generator removed from the scenario.'); }} />
        <SimChip>Illustrative hospital</SimChip>
      </div>
      <div className="scene" style={{ background: 'var(--sky-night-1)' }}>
        <svg viewBox={`0 0 ${W} 440`} role="group" aria-label={`Virtual hospital. Main power ${grid ? 'on' : 'off'}; backup ${backup ? 'configured' : 'not configured'}. Select a room for details.`}>
          <rect width={W} height="440" fill={d.night ? 'var(--sky-night-1)' : 'var(--sky-day-1)'} />
          <rect x="60" y={top - 20} width="640" height={fh * 5 + 20} rx="6" fill="#16203a" />
          <rect x="60" y={fy(-1)} width="640" height={fh} fill="#0d1424" />
          <g transform={`translate(380 ${top - 50})`}><rect x="-18" y="0" width="36" height="36" rx="8" fill="#e5484d" /><path d="M0 6v24M-12 18h24" stroke="#fff" strokeWidth="6" /></g>
          {/* elevator shaft */}
          <rect x="62" y={top} width="0" height="0" />
          {ROOMS.map((r) => {
            const on = roomOn(r);
            const x = 120 + r.x * 140; const y = fy(r.floor) + 8;
            return (
              <g key={r.id} role="button" tabIndex={0} className="clickable" aria-pressed={selected === r.id}
                aria-label={`${r.name}: ${on ? 'powered' : 'dark'}${r.critical ? ', critical circuit' : ''}`}
                onClick={() => onSelect(r.id)} onKeyDown={key(() => onSelect(r.id))}>
                <rect className="hit" x={x - 2} y={y - 2} width={r.w * 140 - 8} height={fh - 12} rx="6" />
                <rect x={x} y={y} width={r.w * 140 - 12} height={fh - 16} rx="5" fill={on ? '#2a3858' : '#0f1626'} stroke={selected === r.id ? '#65e6c6' : '#22304d'} strokeWidth={selected === r.id ? 2 : 1} />
                {on && <rect x={x + 6} y={y + 6} width={r.w * 140 - 24} height="6" rx="3" fill="#ffd280" opacity=".7" />}
                <text x={x + 10} y={y + 36} fontSize="13" fill={on ? '#eaf3ff' : '#7c879c'}>{r.name}</text>
                <text x={x + 10} y={y + 54} fontSize="11" fill={on ? (r.critical ? '#65e6c6' : '#a7b2c6') : '#ff786f'}>{on ? (r.critical ? 'critical circuit' : 'powered') : 'dark'}</text>
              </g>
            );
          })}
          <g role="button" tabIndex={0} className="clickable" aria-label={`Elevator: ${elevator ? 'working' : 'out of service'}`} onClick={() => onSelect('elevator')} onKeyDown={key(() => onSelect('elevator'))}>
            <rect className="hit" x="64" y={top} width="48" height={fh * 5} rx="4" />
            <rect x="70" y={top + 4} width="36" height={fh * 5 - 8} rx="4" fill="#0b1324" />
            <rect x="74" y={fy(1) + 14} width="28" height="40" rx="3" fill={elevator ? '#4cc38a' : '#ff786f'} opacity=".8" />
            <text x="88" y={top + fh * 5 + 18} fontSize="11" fill="#a7b2c6" textAnchor="middle">Lift</text>
          </g>
          {/* ambulance bay and ramp */}
          <path d={`M700 ${fy(0) + fh} L790 ${fy(0) + fh} L700 ${fy(0) + fh - 20} z`} fill="#56657a" />
          <text x="745" y={fy(0) + fh + 18} fontSize="11" fill="#a7b2c6" textAnchor="middle">ramp</text>
          <g role="button" tabIndex={0} className="clickable" aria-label={`Ambulance bay: ${ambulances} simulated ambulance arrivals`} onClick={() => onSelect('ambulance')} onKeyDown={key(() => onSelect('ambulance'))}>
            <rect className="hit" x="720" y={fy(0) + 6} width="160" height="70" rx="6" />
            <rect x="730" y={fy(0) + 24} width="120" height="44" rx="8" fill="#f4f6fa" /><path d="M770 36v24M758 48h24" transform={`translate(0 ${fy(0) - 4})`} stroke="#e5484d" strokeWidth="5" />
            <circle cx="755" cy={fy(0) + 72} r="8" fill="#0b1726" /><circle cx="825" cy={fy(0) + 72} r="8" fill="#0b1726" />
          </g>
          <rect x="0" y={fy(-1) + fh} width={W} height="40" fill="var(--ground)" />
        </svg>
      </div>
    </div>
  );
}

// ---- Compound emergency relationship network ------------------------------------------------------------------------
export function HazardNetwork() {
  const { state, toggleHazard } = useSim();
  const active = new Set(state.hazards);
  const reach = useMemo(() => {
    const on = new Set(state.hazards);
    let grew = true;
    while (grew) { grew = false; for (const l of LINKS) if (on.has(l.from) && !on.has(l.to)) { on.add(l.to); grew = true; } }
    return on;
  }, [state.hazards]);
  const layer = { grid: 1, roads: 1, health: 2, elevators: 2, devices: 2, comms: 2, evac: 3, backup: 3, alerts: 3 };
  const pos = {};
  HAZARD_IDS.forEach((h, i) => { pos[h] = [90, 40 + i * 62]; });
  const byLayer = {};
  Object.keys(EFFECT_NODES).forEach((n) => { (byLayer[layer[n]] ||= []).push(n); });
  Object.entries(byLayer).forEach(([l, nodes]) => nodes.forEach((n, i) => { pos[n] = [90 + Number(l) * 260, 60 + i * (340 / nodes.length)]; }));
  return (
    <div className="stack">
      <div className="scene" style={{ background: 'var(--card)' }}>
        <svg viewBox="0 0 1000 420" role="group" aria-label="Relationship network between emergencies and their effects. Select an emergency to switch it on or off.">
          <desc>{[...reach].filter((n) => EFFECT_NODES[n]).map((n) => EFFECT_NODES[n]).join(', ') || 'No active effects'}</desc>
          {LINKS.map((l, i) => {
            const on = reach.has(l.from) && reach.has(l.to);
            const [x1, y1] = pos[l.from]; const [x2, y2] = pos[l.to];
            return <g key={i}><path d={`M${x1 + 70} ${y1} C ${x1 + 150} ${y1}, ${x2 - 150} ${y2}, ${x2 - 70} ${y2}`} stroke={on ? 'var(--amber)' : 'var(--line)'} strokeWidth={on ? 2 : 1} fill="none" className={on ? 'flow' : undefined}>
              <title>{l.text} (illustrative relationship)</title></path></g>;
          })}
          {HAZARD_IDS.map((h) => {
            const [x, y] = pos[h];
            return (
              <g key={h} role="button" tabIndex={0} className="clickable" aria-pressed={active.has(h)} aria-label={`${HAZARDS[h].name}: ${active.has(h) ? 'active' : 'inactive'}`}
                onClick={() => toggleHazard(h)} onKeyDown={key(() => toggleHazard(h))}>
                <rect className="hit" x={x - 72} y={y - 20} width="144" height="40" rx="10" />
                <rect x={x - 68} y={y - 16} width="136" height="32" rx="8" fill={active.has(h) ? 'var(--text)' : 'var(--raised)'} stroke="var(--line-strong)" />
                <text x={x} y={y + 5} textAnchor="middle" fontSize="13" fill={active.has(h) ? 'var(--bg)' : 'var(--text-2)'}>{HAZARDS[h].name}</text>
              </g>
            );
          })}
          {Object.entries(EFFECT_NODES).map(([n, label]) => {
            const [x, y] = pos[n]; const on = reach.has(n);
            return <g key={n}><rect x={x - 70} y={y - 16} width="140" height="32" rx="8" fill={on ? 'color-mix(in srgb, var(--amber) 22%, var(--card))' : 'var(--raised)'} stroke={on ? 'var(--amber)' : 'var(--line)'} />
              <text x={x} y={y + 4} textAnchor="middle" fontSize="11.5" fill={on ? 'var(--text)' : 'var(--muted)'}>{label}</text></g>;
          })}
        </svg>
      </div>
      <p className="note sim">Illustrative relationships drawn for discussion, for example winter storm → electricity disruption → medical equipment continuity → backup power planning. They are not statistical findings from the BRFSS or emPOWER data.</p>
    </div>
  );
}

// ---- Insights: before and after ---------------------------------------------------------------------------------------
export const INTERVENTIONS = {
  backup: { label: 'Backup electricity', finding: 'Power-dependent population', serves: ['power'], resource: 'charger' },
  transport: { label: 'Accessible transportation', finding: 'Mobility and income', serves: ['stairs', 'evacuation'], resource: 'vehicle' },
  alerts: { label: 'Multichannel emergency alerts', finding: 'Disability prevalence', serves: ['comms'], resource: null },
  continuity: { label: 'Medical equipment continuity plans', finding: 'County dependency rate', serves: ['medical'], resource: 'medteam' },
  community: { label: 'Community assistance', finding: 'Affordability and disability', serves: ['supplies'], resource: 'volunteer' },
  shelters: { label: 'Accessible shelters', finding: 'Multiple disabilities', serves: ['cooling', 'quiet'], resource: 'shelter' },
  welfare: { label: 'Welfare checks', finding: 'Community profiles', serves: ['welfare', 'care'], resource: 'welfare' },
};

export function planned(state, on) {
  const base = { ...state, events: [] };
  const before = derive(base);
  const events = [];
  let id = 1;
  if (on.has('backup')) for (const b of ['tower', 'riverside']) events.push({ id: id++, type: 'deploy', building: b, hour: 0 });
  for (const q of before.requests) {
    for (const [k, v] of Object.entries(INTERVENTIONS)) {
      if (!on.has(k) || !v.serves.includes(q.need)) continue;
      if (k === 'alerts') events.push({ id: id++, type: 'alert', resident: q.resident, hour: Math.max(0, q.opened - 0.25) });
      else events.push({ id: id++, type: 'assign', resident: q.resident, resource: v.resource === 'welfare' && q.need === 'care' ? 'carer' : v.resource, need: q.need, hour: q.opened });
    }
  }
  const after = derive({ ...base, events, config: { ...state.config, hospitalBackup: on.has('backup') || state.config.hospitalBackup } });
  return { before, after };
}

// The hour the comparison jumps to when nothing has happened yet: every emergency has open requests by then.
export const COMPARE_HOUR = 12;

function waiting(d) {
  const s = RESIDENTS.map((r) => residentStatus(d, r.id));
  return { waiting: s.filter((x) => x === 'needs' || x === 'urgent').length };
}

export function BeforeAfter({ on }) {
  const { state, setHour } = useSim();
  const [split, setSplit] = useState(50);
  const { before, after } = useMemo(() => planned(state, on), [state, on]);
  const openB = before.requests.filter((q) => q.status === 'open').length;
  const openA = after.requests.filter((q) => q.status === 'open').length;
  const pb = waiting(before);
  const pa = waiting(after);
  const early = state.hazards.length > 0 && openB === 0;
  const drag = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setSplit(Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))));
  };
  let summary;
  if (!state.hazards.length) summary = 'Calm day: no one needs help, so both sides are the same.';
  else if (early) summary = 'Nothing has gone wrong yet at this hour, so both sides are the same.';
  else if (!on.size) summary = 'No interventions are switched on, so both sides are the same. Switch some on to see the difference.';
  // Count people still waiting, not "helped": an alert or backup power can stop a request from ever opening.
  else if (pa.waiting < pb.waiting) summary = `${pb.waiting - pa.waiting} fewer ${pb.waiting - pa.waiting === 1 ? 'person' : 'people'} waiting for help at this hour: ${pb.waiting} before, ${pa.waiting} after.`;
  else summary = `The selected interventions do not change who is waiting at this hour (${pb.waiting} people). Try others, such as accessible transportation or welfare checks.`;
  return (
    <div className="stack">
      {/* drag anywhere on the picture to move the divider (the slider below does the same from the keyboard) */}
      <div className="scene ba-scene" style={{ position: 'relative' }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e); }}>
        <LivingCity d={before} labels={false} title="Before: no preparedness interventions" compact badges />
        <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 0 0 ${split}%)` }} aria-hidden="true">
          <LivingCity d={after} labels={false} title="After: illustrative interventions" compact badges />
        </div>
        <div className="ba-divider" style={{ left: `${split}%` }} aria-hidden="true"><span>‹ ›</span></div>
        <div className="scene-bar" style={{ justifyContent: 'space-between' }}>
          <span className="chip scene-tag">Before · {openB} open requests</span>
          <span className="chip scene-tag">After · {openA} open requests</span>
        </div>
      </div>
      <div className="ba-summary" role="status">
        <p className="small" style={{ margin: 0, flex: 1 }}>{summary}</p>
        {early && <button type="button" className="btn sm primary" onClick={() => setHour(COMPARE_HOUR)}>Jump to hour {COMPARE_HOUR}</button>}
      </div>
      <div className="row xs muted ba-key" aria-label="Badge key">
        <span><i className="ba-dot" style={{ background: 'var(--amber)' }}>!</i>Waiting for help</span>
        <span><i className="ba-dot" style={{ background: 'var(--flood)' }}>→</i>Help on the way</span>
        <span><i className="ba-dot" style={{ background: 'var(--accent)' }}>✓</i>Helped</span>
        <span>Drag the slider or the divider: left is before, right is after.</span>
      </div>
      <label className="field">Compare before and after ({split}% before)
        <input className="range" type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))}
          aria-valuetext={`${split} percent of the picture shows the community before interventions`} />
      </label>
      <p className="note sim">Same emergency and hour on both sides. The “after” side applies the selected interventions as planned responses inside this simulation. The difference is illustrative, not a measured intervention outcome.</p>
      <span className="sr-only">{`At this hour, ${openB} requests are open without interventions and ${openA} with the selected interventions, in the simulation.`}</span>
    </div>
  );
}
