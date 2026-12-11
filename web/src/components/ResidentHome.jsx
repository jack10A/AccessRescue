import { useEffect, useState } from 'react';
import { Send, Volume2 } from 'lucide-react';
import { useAnnounce, usePrefs, useSim } from '../store.jsx';
import { speak, vibrate, PATTERNS, cue } from '../services/feedback.js';
import { BUILDING } from '../sim/city.js';
import { planRoute } from '../sim/engine.js';
import { RESIDENT, OBJECTS, categoryLabel } from '../sim/residents.js';
import { NEEDS } from '../sim/resources.js';
import { MESSAGES } from './CommsLab.jsx';
import { Figure, I, SimChip, StatusDot, residentStatus } from './ui.jsx';
import { FIGURES } from './figures.js';

const SLOTS = [[110, 300], [250, 220], [640, 300], [780, 230], [900, 300], [480, 120]];
const STREET = new Set(['pharmacy', 'transport', 'grocery']);

function Shape({ kind, lit, level }) {
  const s = { fill: 'none', stroke: '#dce6f0', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' };
  switch (kind) {
    case 'lamp': return <g>{lit && <circle cx="0" cy="-58" r="42" fill="#ffd280" opacity=".18" />}<path d="M-18 -50h36l-10 -26h-16z" fill={lit ? '#ffd280' : '#46506a'} /><path d="M0 -50v50M-14 0h28" {...s} /></g>;
    case 'battery': return <g><rect x="-26" y="-34" width="52" height="30" rx="5" {...s} /><rect x="26" y="-24" width="6" height="10" rx="2" fill="#dce6f0" /><rect x="-22" y="-30" width={44 * level} height="22" rx="3" fill={level < 0.25 ? '#ff786f' : level < 0.5 ? '#ffd280' : '#65e6c6'} /></g>;
    case 'phone': case 'aac': return <g><rect x="-16" y="-52" width={kind === 'aac' ? 44 : 32} height={kind === 'aac' ? 36 : 52} rx="6" fill="#0b1726" stroke="#dce6f0" strokeWidth="2" /><rect x="-12" y="-46" width={kind === 'aac' ? 36 : 24} height={kind === 'aac' ? 24 : 36} rx="2" fill="#65e6c6" opacity=".8" /></g>;
    case 'speaker': return <g><rect x="-18" y="-56" width="36" height="56" rx="16" fill="#3a4560" /><ellipse cx="0" cy="-52" rx="16" ry="5" fill="#65e6c6" opacity=".8" /></g>;
    case 'backpack': return <g><rect x="-24" y="-56" width="48" height="56" rx="12" fill="#d55e00" /><rect x="-14" y="-30" width="28" height="18" rx="4" fill="#a94a00" /><path d="M-10 -56c0-12 20-12 20 0" {...s} /></g>;
    case 'door': return <g><rect x="-34" y="-130" width="68" height="130" rx="3" fill="#5a4636" /><circle cx="22" cy="-62" r="4" fill="#ffd280" /><rect x="-34" y="-4" width="90" height="6" fill="#8a9bb3" opacity=".6" /></g>;
    case 'medical': return <g><rect x="-30" y="-70" width="60" height="70" rx="8" fill="#dce6f0" /><rect x="-20" y="-60" width="40" height="18" rx="3" fill={lit ? '#65e6c6' : '#46506a'} /><circle cx="-12" cy="-22" r="6" fill="#8a9bb3" /><circle cx="12" cy="-22" r="6" fill="#8a9bb3" /></g>;
    case 'contact': return <g><rect x="-26" y="-60" width="52" height="44" rx="6" fill="#f4e4c1" /><circle cx="0" cy="-44" r="9" fill="#8d5a3b" /><path d="M-14 -22c4-10 24-10 28 0" fill="#8d5a3b" /></g>;
    case 'elevator': return <g><rect x="-36" y="-140" width="72" height="140" rx="3" fill="#2b3550" /><path d="M0 -136v136" stroke="#0b1324" strokeWidth="3" /><circle cx="48" cy="-70" r="7" fill={lit ? '#4cc38a' : '#ff786f'} /></g>;
    case 'charger': return <g><rect x="-20" y="-40" width="40" height="40" rx="6" fill="#3a4560" /><path d="M-4 -30l-6 12h8l-4 12" stroke={lit ? '#ffd280' : '#56657a'} strokeWidth="3" fill="none" /></g>;
    case 'tactile': return <g><rect x="-40" y="-90" width="80" height="60" rx="4" fill="#f4e4c1" />{[...Array(12)].map((_, i) => <circle key={i} cx={-30 + (i % 6) * 12} cy={-76 + Math.floor(i / 6) * 22} r="3" fill="#8a6b45" />)}</g>;
    case 'alarm': return <g><rect x="-22" y="-100" width="44" height="30" rx="6" fill="#3a4560" /><rect x="-14" y="-94" width="28" height="18" rx="4" fill={lit ? '#ffd280' : '#56657a'} /></g>;
    case 'tv': return <g><rect x="-60" y="-110" width="120" height="72" rx="6" fill="#0b1726" stroke="#3a4560" strokeWidth="3" /><rect x="-52" y="-56" width="104" height="12" rx="2" fill={lit ? '#eaf3ff' : '#1a2133'} /></g>;
    case 'schedule': return <g><rect x="-44" y="-120" width="88" height="80" rx="6" fill="#eaf3ff" />{[0, 1, 2].map((i) => <g key={i}><rect x="-36" y={-110 + i * 24} width="16" height="16" rx="3" fill={['#65e6c6', '#ffd280', '#79bfff'][i]} /><rect x="-14" y={-104 + i * 24} width="48" height="4" rx="2" fill="#56657a" /></g>)}</g>;
    case 'checklist': return <g><rect x="-26" y="-70" width="52" height="66" rx="5" fill="#f8fafc" />{[0, 1, 2].map((i) => <path key={i} d={`M-16 ${-54 + i * 18}l4 4l6 -8M0 ${-52 + i * 18}h16`} stroke="#13263b" strokeWidth="2.5" fill="none" />)}</g>;
    case 'medkit': return <g><rect x="-30" y="-44" width="60" height="44" rx="6" fill="#eaf3ff" /><path d="M0 -36v28M-14 -22h28" stroke="#e5484d" strokeWidth="6" /></g>;
    case 'pharmacy': return <g><rect x="-60" y="-120" width="120" height="120" rx="4" fill="#2b3550" /><path d="M0 -104v28M-14 -90h28" stroke="#4cc38a" strokeWidth="7" /><rect x="-20" y="-50" width="40" height="50" fill={lit ? '#ffd280' : '#152036'} /></g>;
    case 'grocery': return <g><rect x="-60" y="-100" width="120" height="100" rx="4" fill="#3a4560" /><rect x="-50" y="-90" width="100" height="16" rx="3" fill="#d55e00" /><rect x="-40" y="-60" width="80" height="40" fill={lit ? '#ffd280' : '#152036'} /></g>;
    case 'transport': return <g><path d="M0 0v-110" {...s} /><rect x="-22" y="-130" width="44" height="28" rx="6" fill="#79bfff" /><path d="M-12 -122h24M-12 -112h16" stroke="#0a0f1c" strokeWidth="3" /></g>;
    case 'headphones': return <g><path d="M-22 -20a22 22 0 0 1 44 0" stroke="#c2b2f5" strokeWidth="6" fill="none" /><rect x="-28" y="-24" width="12" height="20" rx="5" fill="#c2b2f5" /><rect x="16" y="-24" width="12" height="20" rx="5" fill="#c2b2f5" /></g>;
    default: return null;
  }
}

function useChecks(id) {
  const k = `accessrescue-kit-${id}`;
  const [checks, setChecks] = useState(() => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch { return {}; } });
  useEffect(() => { try { localStorage.setItem(k, JSON.stringify(checks)); } catch { /* ignore */ } }, [k, checks]);
  return [checks, (item) => setChecks((c) => ({ ...c, [item]: !c[item] }))];
}

const KIT = ['Water for three days', 'Medicines for a week and a written list', 'Device chargers and a power bank', 'Copies of ID and care plan', 'Torch and spare batteries', 'Contact list on paper'];

export function ResidentHome({ id, onRoute, onComms }) {
  const { d, state, addEvent } = useSim();
  const { prefs } = usePrefs();
  const announce = useAnnounce();
  const r = RESIDENT[id];
  const s = d.residents[id];
  const b = BUILDING[r.home];
  const power = d.buildings[r.home].powered;
  const [obj, setObj] = useState(null);
  const [lampOff, setLampOff] = useState(false);
  const [checks, toggleCheck] = useChecks(id);
  const street = r.objects.some((o) => STREET.has(o));
  const hz = state.hazards[state.hazards.length - 1] || 'calm';
  const msg = MESSAGES[hz];
  const device = r.devices.find((dv) => dv.drain > 0);
  const level = device ? s.battery[device.id] : 1;
  const away = s.loc !== r.home;
  useEffect(() => { setObj(null); }, [id]);

  const lit = (k) => {
    if (k === 'lamp') return power && !lampOff;
    if (k === 'elevator') return d.buildings[r.home].elevator;
    if (k === 'pharmacy' || k === 'grocery') return d.buildings.pharmacy.powered;
    return power;
  };
  const say = (text) => { if (!speak(text, { rate: prefs.speechRate, volume: prefs.speechVolume })) announce('Speech is not supported here; the text is shown instead.', 'warn'); };

  const panel = (() => {
    if (!obj) return <p className="small text-2">Select an object in {r.name.split(' ')[0]}’s {street ? 'neighbourhood' : 'home'} to see what it does. Each one responds to the current emergency.</p>;
    const head = <h3>{OBJECTS[obj].label}</h3>;
    switch (obj) {
      case 'lamp': return <>{head}<p className="small">{power ? (lampOff ? 'Lamp switched off.' : `Lamp on: ${d.buildings[r.home].source === 'grid' ? 'main supply' : d.buildings[r.home].source + ' power'}.`) : 'No power in this building: the lamp stays dark. A torch from the emergency backpack helps.'}</p>
        <button type="button" className="btn sm" disabled={!power} onClick={() => setLampOff((v) => !v)}>{lampOff ? 'Switch on' : 'Switch off'}</button></>;
      case 'battery': case 'medical': case 'charger': case 'aac': {
        if (!device) return <>{head}<p className="small">No battery-powered equipment in this profile.</p></>;
        const hours = device.drain ? level / device.drain : Infinity;
        return <>{head}<p className="small">{device.name}: <b className="num" style={{ fontWeight: 500 }}>{Math.round(level * 100)}%</b> {power || s.charging ? '(charging)' : '(on battery)'}.</p>
          <p className="small">Roughly {Number.isFinite(hours) ? `${hours.toFixed(1)} hours` : 'unlimited time'} left at the illustrative use rate of {Math.round(device.drain * 100)}% per hour.</p>
          {obj === 'aac' && <button type="button" className="btn sm" onClick={() => say('I need help. I use a speech device. Please text me or wait for me to type.')}>{I(Volume2)}Speak prepared message</button>}
          <p className="note sim">Illustrative battery curve, not a device specification. Real runtimes vary: check the device manual and the supplier.</p></>;
      }
      case 'phone': return <>{head}<div className="notif" role="alert"><strong style={{ fontWeight: 600 }}>{msg.title}</strong><p className="small">{msg.short}</p></div>
        <p className="xs muted">Preferred format: {r.comms.join(', ')}.</p>
        <div className="row"><button type="button" className="btn sm" onClick={() => { addEvent({ type: 'alert', resident: id, channel: r.comms[0] }); cue('alert', prefs); vibrate(PATTERNS.assist, prefs); announce(`Alert delivered to ${r.name} (simulation).`); }}>{I(Send)}Deliver alert</button>
          {onComms && <button type="button" className="btn sm" onClick={onComms}>Open communication lab</button>}</div></>;
      case 'speaker': return <>{head}<p className="small">{msg.short}</p><button type="button" className="btn sm" onClick={() => say(`${msg.title}. ${msg.short} ${msg.steps.join(' ')}`)}>{I(Volume2)}Speak guidance</button></>;
      case 'backpack': return <>{head}<p className="xs muted">Tick what is packed. Saved on this device only.</p>
        {KIT.map((k) => <label key={k} className="row small" style={{ gap: 8 }}><input type="checkbox" checked={!!checks[k]} onChange={() => toggleCheck(k)} />{k}</label>)}
        <p className="xs muted">{KIT.filter((k) => checks[k]).length} of {KIT.length} packed. Checklist adapted from general preparedness guidance; a personal plan should be made with the person.</p></>;
      case 'door': {
        const p = planRoute(d, id, r.brfss.includes('mobility') ? 'wheelchair' : 'stepfree', 'shelter');
        return <>{head}<p className="small">{p.text}</p>{p.notes.map((n) => <p key={n} className="note sim">{n}</p>)}
          {onRoute && <button type="button" className="btn sm" onClick={onRoute}>Explore routes on the map</button>}</>;
      }
      case 'contact': return <>{head}<p className="small">Ask for help. The request appears in Mission Control. No real service is contacted.</p>
        <div className="row">{['care', 'welfare', 'supplies', 'power', 'evacuation'].map((n) => (
          <button key={n} type="button" className="btn sm" onClick={() => { addEvent({ type: 'call', resident: id, need: n }); cue('alert', prefs); announce(`${r.name} asked for ${NEEDS[n].label.toLowerCase()} (simulation).`); }}>{NEEDS[n].label}</button>
        ))}</div></>;
      case 'elevator': return <>{head}<p className="small">{d.buildings[r.home].elevator ? 'Working.' : d.buildings[r.home].onFire ? 'Recalled to the ground floor because of the fire.' : 'Out of service: no power.'} {r.name.split(' ')[0]} lives on floor {r.floor}.</p></>;
      case 'tactile': return <>{head}<p className="small">Raised lines show the two exits, the steps at the front and the ramp at the side. Braille labels name each door.</p></>;
      case 'alarm': return <>{head}<p className="small">{power ? 'Light and bed-shaker alert ready. Steady light, never strobing.' : 'No power: the visual alarm is off. The phone’s vibration is the backup.'}</p>
        <button type="button" className="btn sm" onClick={() => { const ok = vibrate(PATTERNS[hz] || PATTERNS.calm, { ...prefs, haptics: true }); announce(ok ? 'Vibration pattern played.' : 'Vibration unavailable on this device.'); }}>Test vibration</button></>;
      case 'tv': return <>{head}<p className="small">{power ? `Captioned broadcast: “${msg.short}”` : 'No power: the TV is off. Captions, texts and visual alarms need another source.'}</p></>;
      case 'schedule': case 'checklist': return <>{head}<ol className="small" style={{ margin: 0, paddingLeft: 18 }}>{msg.steps.map((x) => <li key={x}>{x}</li>)}</ol>
        <button type="button" className="btn sm" onClick={() => say(msg.steps[0])}>{I(Volume2)}Hear the first step</button></>;
      case 'medkit': return <>{head}<p className="small">Seven days of personal-care supplies, a written routine and the care agency’s number. If Grace relocates, the routine goes with her so a new aide can follow it.</p></>;
      case 'pharmacy': return <>{head}<p className="small">{d.buildings.pharmacy.powered ? 'Open. Delivery runs while roads are clear.' : 'Closed: no power. Medicines needing refrigeration are at risk.'}</p></>;
      case 'grocery': return <>{head}<p className="small">{state.hazards.length ? 'Shelves thinning; deliveries delayed by the emergency (simulated).' : 'Open as usual.'}</p></>;
      case 'transport': {
        const closed = Object.values(d.roads.edges).filter((e) => !e.open).length;
        return <>{head}<p className="small">{closed ? `${closed} road sections closed: buses are diverted and paratransit needs booking.` : 'Buses running normally. Low-floor bus every 20 minutes.'}</p></>;
      }
      case 'headphones': return <>{head}<p className="small">Noise-cancelling headphones, sunglasses and a written plan. At the shelter: ask for the quiet room before it fills.</p></>;
      default: return null;
    }
  })();

  return (
    <div className="grid g-wide" style={{ alignItems: 'start' }}>
      <div className="home" style={{ background: 'var(--bg-deep)' }}>
        <svg viewBox="0 0 1000 420" role="group" aria-label={`${r.name}'s ${street ? 'neighbourhood' : 'home'}. ${r.objects.length} objects to explore.`}>
          {street ? (
            <><rect width="1000" height="420" fill={d.night ? 'var(--sky-night-1)' : 'var(--sky-day-1)'} /><rect y="330" width="1000" height="90" fill="var(--ground)" /><rect y="340" width="1000" height="30" fill="#151d2e" /></>
          ) : (
            <><rect width="1000" height="330" fill={power && !lampOff ? '#2a3550' : '#141b2b'} style={{ transition: 'fill 400ms' }} />
              <rect y="330" width="1000" height="90" fill="#3b2f27" />
              <rect x="560" y="40" width="200" height="140" rx="6" fill={d.night ? 'var(--sky-night-1)' : 'var(--sky-day-1)'} stroke="#56657a" strokeWidth="6" />
              {state.hazards.includes('winter') && <rect x="560" y="160" width="200" height="20" fill="#f4f8fc" opacity=".8" />}
              {state.hazards.includes('wildfire') && <rect x="560" y="40" width="200" height="140" fill="#8a4a2c" opacity=".45" />}
              {state.hazards.includes('flood') && b.low && d.roads.depth > 0.2 && <rect x="0" y={420 - d.roads.depth * 90} width="1000" height={d.roads.depth * 90} fill="#3f7fc4" opacity=".55" />}
              <path d="M660 40v140M560 110h200" stroke="#56657a" strokeWidth="4" /></>
          )}
          <g transform="translate(330 206) scale(.62)" dangerouslySetInnerHTML={{ __html: FIGURES[r.figure] }} />
          {r.objects.map((o, i) => {
            const [x, y] = SLOTS[i];
            const yy = street && STREET.has(o) ? 330 : o === 'door' || o === 'elevator' ? 330 : y + 30;
            return (
              <g key={o} role="button" tabIndex={0} className="clickable" aria-label={`${OBJECTS[o].label}: ${OBJECTS[o].hint}`} aria-pressed={obj === o}
                transform={`translate(${x} ${yy})`} onClick={() => setObj(o)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setObj(o); } }}>
                <rect className="hit" x="-70" y="-150" width="140" height="160" rx="10" />
                <Shape kind={o} lit={lit(o)} level={level} />
                <text y="24" textAnchor="middle" fontSize="13" fill={obj === o ? 'var(--accent)' : '#c9d4e2'}>{OBJECTS[o].label}</text>
              </g>
            );
          })}
          <rect x="16" y="16" width={away ? 330 : 250} height="28" rx="6" fill="rgba(7,11,22,.75)" />
          <text x="28" y="35" fontSize="13" fill="#eaf3ff">{away ? `${r.name.split(' ')[0]} has relocated to the ${s.loc}` : `${b.name}${r.floor ? `, floor ${r.floor}` : ''}`}</text>
        </svg>
      </div>
      <div className="card stack" style={{ gap: 12 }} aria-live="polite">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Figure kind={r.figure} height={72} />
          <div className="stack" style={{ gap: 2 }}>
            <strong style={{ fontWeight: 500 }}>{r.name}, {r.age}</strong>
            <span className="xs muted">{categoryLabel(r)}</span>
            <StatusDot status={residentStatus(d, id)} />
          </div>
        </div>
        <div className="bubble">{state.hazards.length ? r.reactions[hz] : r.reactions.calm}</div>
        {panel}
        <SimChip>Fictional resident and home</SimChip>
      </div>
    </div>
  );
}
