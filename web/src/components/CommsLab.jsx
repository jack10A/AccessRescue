import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, ExternalLink, Pause, Play, Send, Square, Volume2, Watch } from 'lucide-react';
import { useAnnounce, usePrefs, useSim } from '../store.jsx';
import { PATTERNS, cue, onSpeaking, speak, stopSpeaking, support, vibrate } from '../services/feedback.js';
import { HAZARDS, HAZARD_IDS, clockLabel } from '../sim/hazards.js';
import { RESIDENTS, RESIDENT } from '../sim/residents.js';
import { I, Seg, SimChip } from './ui.jsx';
import { HAZARD_ICON } from './SimControls.jsx';

// One message per emergency, written once and rendered in every format.
export const MESSAGES = {
  calm: { title: 'No emergency', short: 'All clear. No action needed.', steps: ['Check your emergency kit once a month.', 'Keep devices charged.', 'Save your support contacts.'] },
  outage: { title: 'Power outage', short: 'Power is off across the city. Keep medical devices on battery and charge them at the library hub.',
    steps: ['Switch medical equipment to its battery.', 'Note how many hours the battery lasts.', 'Go to the library charging hub, or ask for a charger.', 'Keep fridge doors closed.', 'Call your support contact if a battery is low.'] },
  fire: { title: 'Fire at Harbor Tower', short: 'Fire at Harbor Tower. Do not use elevators. Leave by the stairs or wait at the refuge point for helpers.',
    steps: ['Do not use the elevator.', 'Leave by the nearest stairs if you can.', 'If you cannot use stairs, go to the refuge point by stairwell B.', 'Close doors behind you.', 'Tell responders where you are.'] },
  flood: { title: 'Flood warning', short: 'Flood warning for the River district. Move to higher ground. River Road is closing.',
    steps: ['Move to an upper floor or higher ground.', 'Do not walk or drive through water.', 'Take medicines and chargers.', 'Use Bridge Street or Hill Road to reach the shelter.', 'Ask for accessible transport if you need it.'] },
  wildfire: { title: 'Wildfire smoke and evacuation warning', short: 'Wildfire to the west. Keep windows closed. Western streets may need to evacuate.',
    steps: ['Close windows and doors.', 'Pack your go-bag, medicines and chargers.', 'Plan your route east, away from the fire.', 'Ask for help early if you need transport.', 'Follow official evacuation orders.'] },
  winter: { title: 'Winter storm', short: 'Winter storm. Steep roads are closed and power cuts are likely. Stay warm and charge devices now.',
    steps: ['Charge phones and medical devices now.', 'Stay indoors and keep warm.', 'Avoid Hill Road and Ridge Road.', 'Check on neighbours by phone.', 'Ask for a welfare visit if you are cold or alone.'] },
  heat: { title: 'Extreme heat', short: 'Extreme heat. Drink water, stay cool, and use the cooling centre at Lincoln Community Center.',
    steps: ['Drink water every hour.', 'Stay in the coolest room.', 'Keep medicines cool.', 'Go to the cooling centre if your home is hot.', 'Call someone if you feel unwell.'] },
};

const CHANNELS = [
  { value: 'phone', label: 'Smartphone' }, { value: 'speaker', label: 'Smart speaker' }, { value: 'sign', label: 'Public display' },
  { value: 'wear', label: 'Wearable' }, { value: 'easy', label: 'Easy read' }, { value: 'asl', label: 'Sign language' },
];
const PREF_CHANNEL = { text: 'phone', app: 'phone', audio: 'speaker', braille: 'speaker', visual: 'sign', sign: 'asl', easy: 'easy', aac: 'phone' };

export function CommsLab() {
  const { state, addEvent, d } = useSim();
  const { prefs, set } = usePrefs();
  const announce = useAnnounce();
  const [hazard, setHazard] = useState(state.hazards[state.hazards.length - 1] || 'outage');
  const [channel, setChannel] = useState('phone');
  const [who, setWho] = useState(state.selected || 'daniel');
  const [large, setLarge] = useState(false);
  const [step, setStep] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [buzz, setBuzz] = useState(false);
  useEffect(() => onSpeaking(setSpeaking), []);
  useEffect(() => { setStep(0); }, [hazard]);
  const m = MESSAGES[hazard];
  const r = RESIDENT[who];
  const full = `${m.title}. ${m.short} ${m.steps.join(' ')}`;
  const commsOpen = d.requests.some((q) => q.resident === who && q.need === 'comms' && q.status === 'open');

  const say = (text) => {
    if (!speak(text, { rate: prefs.speechRate, volume: prefs.speechVolume })) announce('Speech is not supported in this browser. The written message is shown instead.', 'warn');
  };
  const buzzIt = () => {
    const ok = vibrate(PATTERNS[hazard], { ...prefs, haptics: true });
    setBuzz(true); setTimeout(() => setBuzz(false), 1600);
    if (!ok) announce('Vibration is not available on this device. The bars show the pattern instead.');
  };
  const send = () => {
    addEvent({ type: 'alert', resident: who, channel: CHANNELS.find((c) => c.value === PREF_CHANNEL[r.comms[0]])?.label || 'preferred channel' });
    cue('alert', prefs);
    announce(`Accessible alert sent to ${r.name} in ${r.comms.join(' and ')} format (simulation).`);
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row" role="group" aria-label="Emergency message">
          {['calm', ...HAZARD_IDS].map((id) => (
            <button key={id} type="button" className="btn sm" aria-pressed={hazard === id} onClick={() => setHazard(id)}>
              {id !== 'calm' && I(HAZARD_ICON[id])}{id === 'calm' ? 'No emergency' : HAZARDS[id].short}
            </button>
          ))}
        </div>
        <SimChip>Preview only · no real alert is sent</SimChip>
      </div>
      <Seg options={CHANNELS} value={channel} onChange={setChannel} label="Communication channel" />

      <div className="grid g-wide" style={{ alignItems: 'start' }}>
        <div className="card" style={{ display: 'grid', placeItems: 'center', minHeight: 480 }}>
          {channel === 'phone' && (
            <div className="phone" aria-label="Smartphone preview">
              <div className="phone-screen">
                <div className="spread xs" style={{ opacity: 0.7 }}><span>{clockLabel(d.hour).split(', ')[1]}</span><span>Emergency alert</span></div>
                <div className={`notif ${large ? 'large' : ''}`} role="alert">
                  <div className="row" style={{ gap: 6 }}>{I(AlertTriangle, 18)}<strong style={{ fontWeight: 600 }}>{m.title}</strong></div>
                  <p>{m.short}</p>
                  <p className="xs" style={{ opacity: 0.75 }}>AccessRescue simulation · captions on · tap to hear</p>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn sm" onClick={() => say(full)}>{I(Volume2)}Read aloud</button>
                  <button type="button" className="btn sm" onClick={() => setLarge((v) => !v)} aria-pressed={large}>Large text</button>
                </div>
              </div>
            </div>
          )}
          {channel === 'speaker' && (
            <div className="stack" style={{ justifyItems: 'center', gap: 16, width: '100%' }}>
              <svg width="160" height="180" viewBox="0 0 160 180" role="img" aria-label={speaking ? 'Smart speaker, speaking' : 'Smart speaker, idle'}>
                <rect x="30" y="20" width="100" height="150" rx="40" fill="var(--raised-2)" />
                <ellipse cx="80" cy="32" rx="40" ry="10" fill={speaking ? 'var(--accent)' : 'var(--line-strong)'} />
                {[0, 1, 2, 3, 4].map((i) => <circle key={i} cx={56 + i * 12} cy={100} r={3} fill="var(--muted)" />)}
              </svg>
              <div className="row">
                <button type="button" className="btn primary" onClick={() => say(full)} disabled={!support.speech}>{I(Play)}Speak guidance</button>
                <button type="button" className="btn" onClick={() => say(m.short)} disabled={!support.speech}>Replay summary</button>
                <button type="button" className="btn" onClick={stopSpeaking} disabled={!support.speech}>{I(Square)}Stop</button>
              </div>
              <div className="grid g2" style={{ width: '100%', maxWidth: 420 }}>
                <label className="field">Speaking speed {prefs.speechRate.toFixed(1)}×
                  <input className="range" type="range" min={0.6} max={1.6} step={0.1} value={prefs.speechRate} onChange={(e) => set({ speechRate: Number(e.target.value) })} /></label>
                <label className="field">Volume {Math.round(prefs.speechVolume * 100)}%
                  <input className="range" type="range" min={0.1} max={1} step={0.1} value={prefs.speechVolume} onChange={(e) => set({ speechVolume: Number(e.target.value) })} /></label>
              </div>
              {!support.speech && <p className="small text-2">This browser has no speech synthesis. The caption below carries the same message.</p>}
              {prefs.captions && <p className="caption-bar" aria-live="polite">{m.short}</p>}
            </div>
          )}
          {channel === 'sign' && (
            <div className="signboard" style={{ width: '100%', maxWidth: 560 }} role="alert">
              <div className="row" style={{ gap: 10, fontSize: '1.5rem' }}>{I(HAZARD_ICON[hazard] || AlertTriangle, 32)}<strong style={{ fontWeight: 600 }}>{m.title}</strong></div>
              <p style={{ fontSize: '1.25rem', lineHeight: 1.5 }}>{m.short}</p>
              <p className="small" style={{ opacity: 0.8 }}>Persistent display: the message stays until cleared. No flashing.</p>
            </div>
          )}
          {channel === 'wear' && (
            <div className="stack" style={{ justifyItems: 'center', gap: 16 }}>
              <svg width="140" height="180" viewBox="0 0 140 180" role="img" aria-label="Wearable alert preview">
                <rect x="45" y="0" width="50" height="40" rx="8" fill="var(--raised-2)" /><rect x="45" y="140" width="50" height="40" rx="8" fill="var(--raised-2)" />
                <rect x="25" y="35" width="90" height="110" rx="24" fill="#05070d" stroke="var(--line-strong)" />
                <text x="70" y="85" textAnchor="middle" fill="#eaf3ff" fontSize="13">{HAZARDS[hazard]?.short || 'All clear'}</text>
                <text x="70" y="105" textAnchor="middle" fill="var(--accent)" fontSize="11">Tap for steps</text>
              </svg>
              <div className="vib" aria-hidden="true">{(PATTERNS[hazard] || PATTERNS.calm).map((ms, i) => <i key={i} style={{ height: Math.max(6, ms / 25), background: i % 2 ? 'var(--raised-2)' : buzz ? 'var(--accent)' : 'var(--text-2)' }} />)}</div>
              <button type="button" className="btn primary" onClick={buzzIt}>{I(Watch)}Play vibration pattern</button>
              <p className="xs muted" style={{ maxWidth: 320, textAlign: 'center' }}>{support.vibrate ? 'Uses your device’s vibration where the browser allows it.' : 'This device or browser cannot vibrate. The bars show the on and off pattern.'}</p>
            </div>
          )}
          {channel === 'easy' && (
            <div className="stack" style={{ gap: 16, width: '100%', maxWidth: 520 }}>
              <p className="xs muted">Step {step + 1} of {m.steps.length}</p>
              <div className="card" style={{ background: 'var(--raised)', fontSize: '1.375rem', lineHeight: 1.45, minHeight: 140, display: 'grid', alignItems: 'center' }} aria-live="polite">
                <div className="row" style={{ gap: 16, flexWrap: 'nowrap' }}>
                  <span className="num" style={{ fontSize: '2.5rem', color: 'var(--accent-text)', minWidth: 48 }}>{step + 1}</span>
                  <span>{m.steps[step]}</span>
                </div>
              </div>
              <div className="row">
                <button type="button" className="btn" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>{I(ChevronLeft)}Back</button>
                <button type="button" className="btn primary" onClick={() => setStep((s) => Math.min(m.steps.length - 1, s + 1))} disabled={step === m.steps.length - 1}>Next step{I(ChevronRight)}</button>
                <button type="button" className="btn" onClick={() => say(m.steps[step])}>{I(Volume2)}Hear this step</button>
              </div>
              <label className="switch"><input type="checkbox" checked={prefs.calm} onChange={(e) => set({ calm: e.target.checked })} />Calm mode (fewer effects, no sound)</label>
            </div>
          )}
          {channel === 'asl' && (
            <div className="stack" style={{ gap: 12, maxWidth: 560 }}>
              <h3>Sign language</h3>
              <p className="small">AccessRescue does not generate signing. Computer-made hand shapes can be wrong and unsafe in an emergency, so this panel points to professionally produced videos instead.</p>
              <a className="btn" href="https://www.ready.gov/disability" target="_blank" rel="noreferrer">{I(ExternalLink)}Ready.gov: videos with open captions and ASL</a>
              <p className="xs muted">Checked December 2026: the page lists preparedness videos with open captions and American Sign Language, plus tips for people who are Deaf or hard of hearing. External site, opens in a new tab and needs an internet connection.</p>
              <div className="note">Written alternative: {m.short}</div>
              <p className="small text-2">In a real plan, include qualified interpreters, video relay services and Deaf-led organisations in alert design and shelters.</p>
            </div>
          )}
        </div>

        <div className="card stack" style={{ gap: 12 }}>
          <h3>Send to a resident</h3>
          <label className="field">Resident
            <select value={who} onChange={(e) => setWho(e.target.value)}>{RESIDENTS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </label>
          <p className="small text-2">Prefers: {r.prefers}</p>
          <p className="small">Best channel for {r.name.split(' ')[0]}: <b style={{ fontWeight: 500 }}>{CHANNELS.find((c) => c.value === PREF_CHANNEL[r.comms[0]])?.label}</b></p>
          <button type="button" className="btn" onClick={() => setChannel(PREF_CHANNEL[r.comms[0]])}>Preview in that channel</button>
          <button type="button" className="btn primary" onClick={send}>{I(Send)}Send accessible alert (simulation)</button>
          <p className="xs muted">{commsOpen ? `${r.name.split(' ')[0]} has an open request for an accessible alert. Sending it addresses that request in the simulation.` : 'Sending is recorded on the timeline and in the activity feed.'}</p>
          <hr style={{ border: 0, borderTop: '1px solid var(--line)', width: '100%' }} />
          <h3>Written message</h3>
          <p className="small">{m.short}</p>
          <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>{m.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <p className="xs muted">Same message, every format: a warning that reaches one channel only misses people.</p>
        </div>
      </div>
    </div>
  );
}
