import { useMemo, useState } from 'react';
import { Accessibility, Ambulance, BatteryCharging, Box, CheckCircle2, HandHelping, HeartPulse, Home, Phone, PlugZap, Truck, Users } from 'lucide-react';
import { useAnnounce, usePrefs, useSim } from '../store.jsx';
import { checkAssignment } from '../sim/engine.js';
import { clockLabel } from '../sim/hazards.js';
import { RESIDENT, categoryLabel } from '../sim/residents.js';
import { NEEDS, RESOURCES, RESOURCE_IDS } from '../sim/resources.js';
import { cue, PATTERNS, vibrate } from '../services/feedback.js';
import { Dialog, Figure, I, SimChip, StatusDot, residentStatus } from './ui.jsx';

export const RES_ICON = { vehicle: Truck, ambulance: Ambulance, generator: PlugZap, charger: BatteryCharging, medteam: HeartPulse, carer: Accessibility,
  volunteer: HandHelping, comms: Phone, supplies: Box, shelter: Home, welfare: Users };

const STATUS_TEXT = { open: 'Open', enroute: 'On the way', supported: 'Addressed in simulation', cleared: 'No longer needed' };

export function useDispatch() {
  const { state, d, addEvent, playing, play } = useSim();
  const { prefs } = usePrefs();
  const announce = useAnnounce();
  return (residentId, resourceId) => {
    const check = checkAssignment(state, d, residentId, resourceId);
    if (!check.ok) {
      cue('error', prefs);
      announce(check.reason, 'warn', { speakIt: true });
      return false;
    }
    addEvent({ type: 'assign', resident: residentId, resource: resourceId, need: check.need });
    cue('confirm', prefs);
    vibrate(PATTERNS.assist, prefs);
    announce(`${RESOURCES[resourceId].label} dispatched to ${RESIDENT[residentId].name}. ${playing ? '' : 'The clock is running so the unit can travel.'}`, 'info', { speakIt: true });
    if (!playing) play();
    return true;
  };
}

export function MissionControl({ compact }) {
  const { state, d, select, setHour, pause, play, playing, replace } = useSim();
  const dispatch = useDispatch();
  const [target, setTarget] = useState(null);
  const [armed, setArmed] = useState(null);
  const [over, setOver] = useState(null);
  const [summary, setSummary] = useState(false);
  const reqs = d.requests.filter((q) => q.status !== 'cleared');
  const byResident = useMemo(() => {
    const m = new Map();
    for (const q of reqs) { if (!m.has(q.resident)) m.set(q.resident, []); m.get(q.resident).push(q); }
    return [...m.entries()];
  }, [reqs]);
  const pct = d.progress.total ? Math.round((100 * d.progress.supported) / d.progress.total) : 0;

  const assign = (resident, resource) => { if (dispatch(resident, resource)) { setArmed(null); } };
  const restartMission = () => {
    pause();
    replace({ ...state, hour: 0, events: state.events.filter((e) => e.type !== 'assign') });
  };

  return (
    <div className="grid" style={{ gridTemplateColumns: compact ? '1fr' : 'minmax(0, 1.3fr) minmax(0, 1fr)', alignItems: 'start' }}>
      <div className="card stack" style={{ gap: 12 }}>
        <div className="spread">
          <div className="row"><h3>Assistance requests</h3><SimChip /></div>
          <span className="xs muted num">{d.progress.open} open · {d.progress.enroute} on the way · {d.progress.supported} addressed</span>
        </div>
        <div aria-label={`Mission progress ${pct}%`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}
          style={{ height: 6, borderRadius: 3, background: 'var(--raised-2)', overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent)', transition: 'width 300ms var(--ease)' }} />
        </div>
        {!state.hazards.length && <p className="small text-2">No emergency is active. Choose one above (or several) and press play: requests appear as residents’ situations change.</p>}
        {state.hazards.length > 0 && !reqs.length && <p className="small text-2">No requests yet at {clockLabel(d.hour)}. Press play to move time forward.</p>}
        <div className="stack" style={{ maxHeight: compact ? 360 : 520, overflowY: 'auto', paddingRight: 4 }}>
          {byResident.map(([rid, list]) => {
            const r = RESIDENT[rid];
            const open = list.filter((q) => q.status === 'open');
            const isTarget = target === rid;
            return (
              <div key={rid} className={`req ${over === rid ? 'drop' : ''}`} aria-current={isTarget}
                onDragOver={(e) => { e.preventDefault(); setOver(rid); }} onDragLeave={() => setOver(null)}
                onDrop={(e) => { e.preventDefault(); setOver(null); const res = e.dataTransfer.getData('text/resource'); if (res) assign(rid, res); }}>
                <Figure kind={r.figure} height={52} />
                <div className="stack" style={{ gap: 4, minWidth: 0 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <strong style={{ fontWeight: 500 }}>{r.name}</strong>
                    <StatusDot status={residentStatus(d, rid)} />
                  </div>
                  <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 2 }}>
                    {list.map((q) => (
                      <li key={q.id} className="xs" style={{ color: q.status === 'open' ? 'var(--text)' : 'var(--muted)' }}>
                        {q.urgent && <span style={{ color: 'var(--coral)' }}>Urgent · </span>}{NEEDS[q.need].label}
                        <span className="muted"> · {STATUS_TEXT[q.status]}{q.assignment ? ` (${RESOURCES[q.assignment.resource].short})` : ''} · since {clockLabel(q.opened).split(', ')[1]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="stack" style={{ gap: 4, justifyItems: 'end' }}>
                  <button type="button" className="btn sm" aria-pressed={isTarget} disabled={!open.length}
                    onClick={() => { setTarget(isTarget ? null : rid); select(rid); if (armed) assign(rid, armed); }}>
                    {isTarget ? 'Selected' : armed ? 'Send here' : 'Select'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card stack" style={{ gap: 12 }}>
        <div className="spread"><h3>Resources</h3><span className="xs muted">Simulated availability</span></div>
        <p className="xs muted">Drag a resource onto a request, or select a request and then a resource. Keyboard: Tab to a request, press Select, then press a resource.</p>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
          {RESOURCE_IDS.map((id) => {
            const u = d.units[id];
            const Icon = RES_ICON[id];
            return (
              <button key={id} type="button" className="res-tile" draggable={u.available > 0} disabled={u.available <= 0}
                aria-pressed={armed === id}
                aria-label={`${RESOURCES[id].label}, ${u.available} of ${u.total} available. Serves: ${RESOURCES[id].serves.map((n) => NEEDS[n].label).join(', ')}.`}
                onDragStart={(e) => { e.dataTransfer.setData('text/resource', id); e.dataTransfer.effectAllowed = 'copy'; }}
                onClick={() => { if (target) assign(target, id); else setArmed(armed === id ? null : id); }}
                title={RESOURCES[id].serves.map((n) => NEEDS[n].label).join(', ')}>
                {I(Icon, 18)}<span>{RESOURCES[id].short}</span><span className="mono xs muted num">{u.available}/{u.total}</span>
              </button>
            );
          })}
        </div>
        {armed && !target && <p className="xs" role="status">{RESOURCES[armed].label} ready: choose “Send here” on a request.</p>}
        <div className="row">
          {playing ? <button type="button" className="btn sm" onClick={pause}>Pause mission</button> : <button type="button" className="btn sm" onClick={play}>Resume mission</button>}
          <button type="button" className="btn sm" onClick={() => { setHour(0); play(); }}>Replay from start</button>
          <button type="button" className="btn sm" onClick={restartMission}>Restart mission</button>
          <button type="button" className="btn sm primary" onClick={() => setSummary(true)}>{I(CheckCircle2)}Mission summary</button>
        </div>
        <p className="xs muted">Assignments here contact no real service. Addressing a request in the simulation does not mean anyone would be safe in a real emergency.</p>
      </div>
      {summary && <MissionSummary onClose={() => setSummary(false)} />}
    </div>
  );
}

export function MissionSummary({ onClose }) {
  const { d, state } = useSim();
  const reqs = d.requests.filter((q) => q.status !== 'cleared');
  const done = reqs.filter((q) => q.status === 'supported' && q.assignment);
  const avg = done.length ? done.reduce((s, q) => s + (q.assignment.arrival - q.opened), 0) / done.length : null;
  const used = d.assignments.reduce((m, a) => ({ ...m, [a.resource]: (m[a.resource] || 0) + 1 }), {});
  const open = reqs.filter((q) => q.status === 'open');
  return (
    <Dialog title="Mission summary" onClose={onClose}>
      <p className="small text-2">At {clockLabel(d.hour)}, scenario: {state.hazards.length ? state.hazards.join(' + ') : 'calm day'}. <SimChip /></p>
      <div className="grid g3">
        <div className="stat"><span className="stat-label">Requests addressed</span><span className="stat-value">{d.progress.supported} of {d.progress.total}</span></div>
        <div className="stat"><span className="stat-label">Average time to arrival</span><span className="stat-value">{avg === null ? '—' : `${avg.toFixed(1)} h`}</span><span className="stat-note">From request to unit arrival, simulated hours</span></div>
        <div className="stat"><span className="stat-label">Units dispatched</span><span className="stat-value">{d.assignments.length}</span></div>
      </div>
      {open.length > 0 && (
        <div className="stack"><h3>Still open</h3>
          <ul className="small" style={{ margin: 0 }}>{open.map((q) => <li key={q.id}>{RESIDENT[q.resident].name}: {NEEDS[q.need].label}{q.urgent ? ' (urgent)' : ''}</li>)}</ul></div>
      )}
      {Object.keys(used).length > 0 && <p className="small">Resources used: {Object.entries(used).map(([k, v]) => `${RESOURCES[k].short} × ${v}`).join(', ')}.</p>}
      <p className="note sim">This is a training exercise on a fictional neighbourhood. Real response depends on local plans, staffing and the people involved. Use it to discuss priorities, not to measure performance.</p>
    </Dialog>
  );
}

// A compact profile card for the context panel and the resident gallery.
export function ResidentSummary({ id, onHome, onRoute }) {
  const { d } = useSim();
  const dispatch = useDispatch();
  const r = RESIDENT[id];
  const s = d.residents[id];
  const open = d.requests.filter((q) => q.resident === id && q.status === 'open');
  const fits = [...new Set(open.flatMap((q) => RESOURCE_IDS.filter((rid) => RESOURCES[rid].serves.includes(q.need))))];
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ alignItems: 'flex-end', gap: 12 }}>
        <Figure kind={r.figure} height={96} />
        <div className="stack" style={{ gap: 2 }}>
          <strong style={{ fontWeight: 500, fontSize: '1.0625rem' }}>{r.name}, {r.age}</strong>
          <span className="xs muted">{categoryLabel(r)}</span>
          <StatusDot status={residentStatus(d, id)} />
        </div>
      </div>
      <SimChip>Fictional resident</SimChip>
      <p className="small">{r.story}</p>
      <p className="small text-2"><b style={{ fontWeight: 500 }}>Prefers:</b> {r.prefers}</p>
      <p className="small text-2"><b style={{ fontWeight: 500 }}>Location now:</b> {s.loc === r.home ? `home (floor ${r.floor})` : s.loc === 'shelter' ? 'accessible shelter' : 'hospital'}</p>
      {r.devices.filter((dv) => dv.drain > 0).map((dv) => (
        <div key={dv.id} className="stack" style={{ gap: 4 }}>
          <div className="spread xs"><span>{dv.name}</span><span className="num">{Math.round(s.battery[dv.id] * 100)}% (simulated)</span></div>
          <div style={{ height: 6, borderRadius: 3, background: 'var(--raised-2)' }} role="img" aria-label={`${dv.name} battery ${Math.round(s.battery[dv.id] * 100)} percent, simulated`}>
            <div style={{ width: `${s.battery[dv.id] * 100}%`, height: '100%', borderRadius: 3, background: s.battery[dv.id] < 0.25 ? 'var(--coral)' : s.battery[dv.id] < 0.5 ? 'var(--amber)' : 'var(--accent)' }} />
          </div>
        </div>
      ))}
      {open.length > 0 && <p className="small"><b style={{ fontWeight: 500 }}>Open requests:</b> {open.map((q) => NEEDS[q.need].label).join(', ')}</p>}
      {fits.length > 0 && (
        <div className="row">{fits.map((rid) => <button key={rid} type="button" className="btn sm" onClick={() => dispatch(id, rid)} disabled={d.units[rid].available <= 0}>{I(RES_ICON[rid])}Send {RESOURCES[rid].short.toLowerCase()}</button>)}</div>
      )}
      <div className="row">
        {onHome && <button type="button" className="btn sm" onClick={onHome}>Enter home</button>}
        {onRoute && <button type="button" className="btn sm" onClick={onRoute}>Evacuation routes</button>}
      </div>
    </div>
  );
}
