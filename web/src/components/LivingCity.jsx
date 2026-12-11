import { memo, useMemo } from 'react';
import { BUILDING, BUILDINGS } from '../sim/city.js';
import { clockLabel } from '../sim/hazards.js';
import { RESIDENTS, RESIDENT } from '../sim/residents.js';
import { RESOURCES } from '../sim/resources.js';
import { FIGURES } from './figures.js';
import { STATUS_COLORS, residentStatus } from './ui.jsx';

const W = 1200;
const GROUND = 420;
// Resident figures are drawn at 120 x 200 and scaled into the street.
const PERSON_SCALE = 0.46;
const PERSON_W = 120 * PERSON_SCALE;
const PERSON_H = 200 * PERSON_SCALE;
const PERSON_STEP = 50;
const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

function key(fn) {
  return (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };
}

function Windows({ b, lit, night, fireTop }) {
  const cols = Math.max(2, Math.floor((b.w - 16) / 18));
  const rows = Math.max(1, Math.floor((b.h - 24) / 22));
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const on = lit && rnd(r * 7 + c, b.x) < (night ? 0.72 : 0.35);
      const burning = fireTop && r < Math.ceil(rows * 0.4) && rnd(r + c, 3) < 0.6;
      out.push(<rect key={`${r}-${c}`} x={b.x + 9 + c * ((b.w - 18) / cols)} y={GROUND - b.h + 14 + r * 22} width={(b.w - 18) / cols - 5} height={12} rx={1.5}
        fill={burning ? '#ff8a4c' : on ? 'var(--window-lit)' : 'var(--window-off)'} opacity={on ? (night ? 0.95 : 0.55) : 0.9} />);
    }
  }
  return out;
}

function Vehicle({ x, kind, label }) {
  const color = kind === 'ambulance' ? '#f4f6fa' : kind === 'generator' || kind === 'charger' ? '#ffd280' : '#65e6c6';
  return (
    <g transform={`translate(${x - 30} ${GROUND + 6})`} style={{ transition: 'transform 120ms linear' }}>
      <rect x="0" y="6" width="60" height="22" rx="5" fill={color} />
      <rect x="40" y="0" width="18" height="14" rx="3" fill={color} />
      <rect x="43" y="3" width="12" height="7" rx="1.5" fill="#0a0f1c" opacity=".7" />
      {kind === 'ambulance' && <path d="M14 12h8M18 8v8" stroke="#e5484d" strokeWidth="3" />}
      {kind === 'vehicle' && <path d="M12 12a4 4 0 1 1 0 .01M10 18h10" stroke="#06241d" strokeWidth="2" fill="none" />}
      <circle cx="13" cy="30" r="5" fill="#0b1726" /><circle cx="47" cy="30" r="5" fill="#0b1726" />
      <rect x="-6" y="-24" width={label.length * 6.4 + 12} height="18" rx="5" fill="#0a0f1c" opacity=".85" />
      <text x="0" y="-11" fill="#eaf3ff" fontSize="11">{label}</text>
    </g>
  );
}

// d: derived simulation state. Interactive when onResident / onBuilding are given.
// A large status badge for side-by-side comparisons, where a small dot is too easy to miss.
// Shape as well as colour: "!" waiting, arrow on the way, tick helped.
function StatusBadge({ cx, cy, status }) {
  const fill = STATUS_COLORS[status].color;
  const ink = '#0a0f1c';
  return (
    <g aria-hidden="true">
      <circle cx={cx} cy={cy} r="15" fill={fill} stroke={ink} strokeWidth="2.5" />
      {(status === 'needs' || status === 'urgent') && <><rect x={cx - 2.2} y={cy - 9} width="4.4" height="11" rx="2.2" fill={ink} /><circle cx={cx} cy={cy + 6.5} r="2.5" fill={ink} /></>}
      {status === 'enroute' && <path d={`M${cx - 7} ${cy}h12M${cx + 1} ${cy - 6}l6 6-6 6`} stroke={ink} strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
      {status === 'supported' && <path d={`M${cx - 7} ${cy}l4.5 5 9-10`} stroke={ink} strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
    </g>
  );
}

// d: derived simulation state. Interactive when onResident / onBuilding are given.
// badges: large per-resident status badges (before-and-after comparison).
export const LivingCity = memo(function LivingCity({ d, sky, onResident, onBuilding, onSky, selected, labels = true, title, compact, badges = false }) {
  const hz = d.hazards;
  const night = d.night;
  const flood = hz.includes('flood') ? d.roads.depth : 0;
  const smoke = hz.includes('wildfire') && d.hour >= 4;
  const heat = hz.includes('heat');
  const winter = hz.includes('winter');
  const rain = hz.includes('flood') && d.hour < 50;
  const sky1 = night ? 'var(--sky-night-1)' : 'var(--sky-day-1)';
  const sky2 = smoke ? '#8a4a2c' : winter ? '#9fb3c8' : heat && !night ? '#f0a35e' : night ? 'var(--sky-night-2)' : 'var(--sky-day-2)';
  const openCount = d.requests.filter((q) => q.status === 'open').length;
  const desc = `${clockLabel(d.hour)}. ${hz.length ? 'Active: ' + hz.join(', ') + '.' : 'Calm day.'} ${d.gridAll ? 'Main power on in every district.' : 'Power off in: ' + Object.entries(d.districts).filter(([, v]) => !v).map(([k]) => k).join(', ') + '.'} ${openCount} open assistance requests in the simulation.`;

  // Residents stand in a row in front of their building; a crowded building squeezes the row to fit.
  const people = useMemo(() => {
    const count = {};
    RESIDENTS.forEach((r) => { const loc = d.residents[r.id].loc; count[loc] = (count[loc] || 0) + 1; });
    const at = {};
    return RESIDENTS.map((r) => {
      const loc = d.residents[r.id].loc;
      const b = BUILDING[loc];
      const n = at[loc] = (at[loc] || 0) + 1;
      const step = Math.min(PERSON_STEP, (b.w + 30) / count[loc]);
      const row = step * (count[loc] - 1) + PERSON_W;
      const start = Math.max(4, Math.min(W - row - 4, b.x + b.w / 2 - row / 2));
      return { r, x: start + (n - 1) * step, loc };
    });
  }, [d.residents]);

  const depot = BUILDING.transit.x + BUILDING.transit.w / 2;
  const vehicles = d.assignments.filter((a) => RESOURCES[a.resource].travel && d.hour < a.arrival + Math.min(RESOURCES[a.resource].service, 1.5)).map((a) => {
    const target = BUILDING[a.target];
    const tx = target.x + target.w / 2;
    return { id: a.id, x: depot + (tx - depot) * a.progress, kind: a.resource, label: RESOURCES[a.resource].short };
  });

  return (
    <svg viewBox={`0 0 ${W} ${compact ? 470 : 520}`} role="group" aria-label={title || 'Living city simulation'}>
      <desc>{desc}</desc>
      <defs>
        <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={sky1} /><stop offset="1" stopColor={sky2} />
        </linearGradient>
        <linearGradient id="water" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#4d8fd0" stopOpacity=".85" /><stop offset="1" stopColor="#1d4b80" stopOpacity=".95" />
        </linearGradient>
      </defs>
      <rect width={W} height={GROUND + 100} fill="url(#sky)" style={{ transition: 'fill 600ms' }} />

      {/* sun or moon: click to switch day, night or follow the clock */}
      <g role="button" tabIndex={onSky ? 0 : -1} className={onSky ? 'clickable' : undefined} aria-label={`${night ? 'Moon' : 'Sun'}: switch sky (now ${sky || 'auto'})`}
        onClick={onSky} onKeyDown={onSky ? key(onSky) : undefined}>
        <circle className="hit" cx={night ? 1040 : 980} cy={night ? 70 : 110} r={night ? 36 : 54} />
        {night ? <><circle cx="1040" cy="70" r="26" fill="#e6eef7" opacity=".9" /><circle cx="1052" cy="62" r="24" fill={sky1} /></>
          : <circle cx="980" cy="110" r="44" fill="#fff3d6" opacity={smoke ? 0.5 : 0.95} />}
      </g>
      {night && [...Array(40)].map((_, i) => <circle key={i} cx={rnd(i, 1) * W} cy={rnd(i, 2) * 180} r={rnd(i, 3) * 1.4 + 0.4} fill="#fff" opacity=".7" />)}
      <g className="ambient">
        {!night && [0, 1, 2].map((i) => (
          <g key={i} className="drift" style={{ animationDelay: `${-i * 30}s`, animationDuration: `${80 + i * 25}s` }}>
            <ellipse cx={120} cy={60 + i * 40} rx={70} ry={14} fill="#fff" opacity={winter || rain ? 0.35 : 0.18} />
          </g>
        ))}
      </g>

      {/* distant skyline */}
      {[...Array(22)].map((_, i) => (
        <rect key={i} x={i * 56} y={GROUND - 90 - rnd(i, 4) * 120} width={50} height={200} fill="var(--bld-dark)" opacity=".55" />
      ))}

      {/* power line along the top of the street, flowing while the grid is up */}
      <g aria-hidden="true">
        <path d={`M0 ${GROUND - 250} Q300 ${GROUND - 235} 600 ${GROUND - 250} T1200 ${GROUND - 250}`} stroke="#0b1324" strokeWidth="3" fill="none" />
        {d.gridAll && <path className="flow ambient" d={`M0 ${GROUND - 250} Q300 ${GROUND - 235} 600 ${GROUND - 250} T1200 ${GROUND - 250}`} stroke="var(--amber)" strokeWidth="2" fill="none" opacity=".5" />}
      </g>

      {BUILDINGS.map((b) => {
        const st = d.buildings[b.id];
        const top = GROUND - b.h;
        const fire = st.onFire;
        return (
          <g key={b.id} role="button" tabIndex={onBuilding ? 0 : -1} className={onBuilding ? 'clickable' : undefined}
            aria-label={`${b.name}: ${st.powered ? (st.source === 'grid' ? 'on main power' : `on ${st.source} power`) : 'no power'}${b.elevator ? (st.elevator ? ', elevator working' : ', elevator out') : ''}${fire ? ', fire' : ''}${st.flooded ? ', flooded' : ''}`}
            onClick={onBuilding ? () => onBuilding(b.id) : undefined} onKeyDown={onBuilding ? key(() => onBuilding(b.id)) : undefined}>
            <rect className="hit" x={b.x - 3} y={top - 3} width={b.w + 6} height={b.h + 6} rx="6" />
            <rect x={b.x} y={top} width={b.w} height={b.h} rx="3" fill={b.kind === 'hospital' ? 'var(--bld-2)' : 'var(--bld)'} />
            <Windows b={b} lit={st.powered} night={night} fireTop={fire} />
            {b.kind === 'hospital' && <g><rect x={b.x + b.w / 2 - 16} y={top - 30} width="32" height="32" rx="7" fill="#e5484d" /><path d={`M${b.x + b.w / 2} ${top - 24}v20M${b.x + b.w / 2 - 10} ${top - 14}h20`} stroke="#fff" strokeWidth="5" /></g>}
            {b.kind === 'shelter' && <rect x={b.x + 10} y={top + 8} width={b.w - 20} height="16" rx="3" fill="var(--accent)" opacity=".9" />}
            {b.kind === 'shelter' && <text x={b.x + b.w / 2} y={top + 20} textAnchor="middle" fontSize="11" fill="#06241d">Shelter</text>}
            {b.kind === 'pharmacy' && <path d={`M${b.x + b.w / 2} ${top + 10}v16M${b.x + b.w / 2 - 8} ${top + 18}h16`} stroke="#4cc38a" strokeWidth="5" />}
            {b.kind === 'transit' && <rect x={b.x + 8} y={top + 8} width={b.w - 16} height="10" rx="3" fill="var(--flood)" opacity=".8" />}
            {st.generator && <g><rect x={b.x + b.w - 30} y={GROUND - 22} width="26" height="20" rx="4" fill="#ffd280" /><path d={`M${b.x + b.w - 19} ${GROUND - 18}l-4 7h5l-3 7`} stroke="#0a0f1c" strokeWidth="2" fill="none" /></g>}
            {b.elevator && <rect x={b.x + b.w - 8} y={top + 10} width="4" height={b.h - 14} rx="2" fill={st.elevator ? 'var(--ok)' : 'var(--coral)'} opacity=".8"><title>{st.elevator ? 'Elevator working' : 'Elevator out'}</title></rect>}
            {fire && (
              <g aria-hidden="true">
                <path d={`M${b.x + 20} ${top + 4} q10 -30 20 -8 q8 -26 18 -4 q12 -34 22 2 q10 -20 16 6z`} fill="#ff8a4c" />
                <g className="ambient">{[0, 1, 2, 3].map((i) => <circle key={i} className="rise" style={{ animationDuration: `${4 + i}s`, animationDelay: `${-i}s` }} cx={b.x + 30 + i * 20} cy={top - 10} r={14 + i * 4} fill="#3a3f4d" opacity=".55" />)}</g>
              </g>
            )}
            {labels && <text x={b.x + b.w / 2} y={GROUND + 96} textAnchor="middle" fontSize="12" fill="var(--text-2)">{b.short}</text>}
          </g>
        );
      })}

      {/* ground, street, streetlights */}
      <rect x="0" y={GROUND} width={W} height="100" fill="var(--ground)" />
      <rect x="0" y={GROUND + 4} width={W} height="40" fill="#151d2e" />
      {[...Array(20)].map((_, i) => <rect key={i} x={i * 64 + 10} y={GROUND + 23} width="28" height="3" fill="#56657a" opacity=".6" />)}
      {[60, 300, 540, 780, 1020].map((x, i) => {
        const district = x < 240 ? 'north' : x < 800 ? 'center' : x < 980 ? 'river' : 'hill';
        const on = d.districts[district] && night;
        return (
          <g key={x} aria-hidden="true">
            <rect x={x} y={GROUND - 70} width="3" height="74" fill="#2b3550" />
            <rect x={x - 8} y={GROUND - 72} width="14" height="5" rx="2" fill={on ? '#ffe2a8' : '#3a4458'} />
            {on && <path d={`M${x - 26} ${GROUND + 4}L${x - 6} ${GROUND - 66}h12L${x + 30} ${GROUND + 4}z`} fill="#ffd280" opacity=".08" />}
          </g>
        );
      })}

      {/* flood water */}
      {flood > 0 && (
        <g aria-hidden="true">
          <rect x={760 - flood * 300} y={GROUND + 44 - flood * 70} width={W} height={flood * 70 + 60} fill="url(#water)" opacity=".85" />
          <path className="ambient" d={`M${760 - flood * 300} ${GROUND + 44 - flood * 70} q20 -6 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0`} stroke="#b9dcff" strokeWidth="2" fill="none" opacity=".6" />
        </g>
      )}

      {/* residents */}
      {people.map(({ r, x }) => {
        const status = residentStatus(d, r.id);
        const sel = selected === r.id;
        const y = GROUND - PERSON_H;
        const s = sel ? PERSON_SCALE * 1.1 : PERSON_SCALE;
        return (
          // Everything about a resident is drawn at x = 0 and the whole group is moved by CSS, so when the
          // simulation sends someone to the shelter or the hospital they walk there instead of jumping.
          <g key={r.id} className={`mover${onResident ? ' clickable' : ''}`} style={{ transform: `translate(${x}px, 0px)` }} role="button" tabIndex={onResident ? 0 : -1}
            aria-label={`${r.name}, fictional resident. ${STATUS_COLORS[status].label}.`} aria-pressed={onResident ? sel : undefined}
            onClick={onResident ? () => onResident(r.id) : undefined} onKeyDown={onResident ? key(() => onResident(r.id)) : undefined}>
            <rect className="hit" x={-4} y={y - 18} width={PERSON_W + 8} height={PERSON_H + 22} rx="8" />
            {/* scale about the feet so a selected resident grows upward, not into the road */}
            <g transform={`translate(${PERSON_W / 2} ${GROUND}) scale(${s}) translate(-60 -200)`} dangerouslySetInnerHTML={{ __html: FIGURES[r.figure] }} />
            {badges && status !== 'ok'
              ? <StatusBadge cx={PERSON_W / 2} cy={y - 20} status={status} />
              : <circle cx={PERSON_W / 2} cy={y - 8} r="6" fill={STATUS_COLORS[status].color} stroke="#0a0f1c" strokeWidth="1.5" />}
            {sel && <rect x={0} y={GROUND + 3} width={PERSON_W} height="3" rx="1.5" fill="var(--accent)" />}
          </g>
        );
      })}

      {vehicles.map((v) => <Vehicle key={v.id} x={v.x} kind={v.kind} label={v.label} />)}

      {/* weather */}
      <g className="ambient" aria-hidden="true" style={{ pointerEvents: 'none' }}>
        {rain && [...Array(70)].map((_, i) => <rect key={i} className="fall" style={{ animationDuration: `${0.6 + rnd(i, 3) * 0.5}s`, animationDelay: `${-rnd(i, 2)}s` }} x={rnd(i, 1) * W} y={-20} width="1.5" height="16" fill="#b8d4ea" opacity=".5" />)}
        {winter && [...Array(60)].map((_, i) => <circle key={i} className="fall" style={{ animationDuration: `${6 + rnd(i, 3) * 6}s`, animationDelay: `${-rnd(i, 2) * 10}s` }} cx={rnd(i, 1) * W} cy={-10} r={1.5 + rnd(i, 4) * 2} fill="#fff" opacity=".85" />)}
        {smoke && [...Array(24)].map((_, i) => <circle key={i} className="rise" style={{ animationDuration: `${3 + rnd(i, 3) * 4}s`, animationDelay: `${-rnd(i, 2) * 6}s` }} cx={rnd(i, 1) * 500} cy={GROUND} r={2} fill="#fdba74" />)}
      </g>
      {smoke && <rect width={W} height={GROUND} fill="#7a4a30" opacity=".22" style={{ pointerEvents: 'none' }} />}
      {heat && !night && <rect width={W} height={GROUND} fill="#ff9d4d" opacity=".08" style={{ pointerEvents: 'none' }} />}
      {winter && d.hour > 4 && <rect x="0" y={GROUND - 4} width={W} height="8" rx="4" fill="#f4f8fc" opacity=".9" />}

      {selected && RESIDENT[selected] && (() => {
        const p = people.find((q) => q.r.id === selected);
        const text = (hz.length ? RESIDENT[selected].reactions[hz[hz.length - 1]] : RESIDENT[selected].reactions.calm) || '';
        const w = Math.min(340, text.length * 6.6 + 24);
        const bx = Math.min(W - w - 8, Math.max(8, p.x + PERSON_W / 2 - w / 2));
        return (
          <g aria-hidden="true">
            <g className="mover" style={{ transform: `translate(${bx}px, 0px)` }}>
              <rect x={0} y={GROUND - PERSON_H - 62} width={w} height="34" rx="10" fill="#eaf3ff" />
              <text x={12} y={GROUND - PERSON_H - 40} fontSize="12.5" fill="#0a0f1c">{text}</text>
            </g>
            <g className="mover" style={{ transform: `translate(${p.x + PERSON_W / 2 - 7}px, 0px)` }}>
              <path d={`M0 ${GROUND - PERSON_H - 28}l7 10l7 -10z`} fill="#eaf3ff" />
            </g>
          </g>
        );
      })()}
    </svg>
  );
});


