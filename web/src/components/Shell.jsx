import { Accessibility, Activity, Building2, ChevronsLeft, ChevronsRight, Database, Droplets, Hospital, Lightbulb, Map, Menu, MessageSquare,
  Moon, Network, PanelRight, Presentation, RotateCcw, ShieldAlert, Sun, Users, Volume2, VolumeX, WifiOff, Zap } from 'lucide-react';
import { scenarioLabel, useFilters, usePrefs, useSim } from '../store.jsx';
import { useOnline } from '../services/online.js';
import { clockLabel } from '../sim/hazards.js';
import { speak, stopSpeaking, stopAllSound, support } from '../services/feedback.js';
import { PAGE, PAGES } from '../pages/copy.js';
import { Drawer, I, Logo, SimChip, Switch, Wordmark } from './ui.jsx';
import { ResidentSummary } from './Missions.jsx';
import { ActivityFeed } from './SimControls.jsx';

const ICONS = { overview: Building2, disability: Users, electricity: Zap, healthcare: Hospital, 'action-planner': Map, decision: PanelRight, preparedness: Activity,
  clusters: Network, ask: MessageSquare, insights: Lightbulb, 'data-quality': Database };
const AGE = ['18–34', '35–49', '50–64', '65+'];
const INCOME = ['Under $25k', '$25k–<$50k', '$50k–<$100k', '$100k+'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function Sidebar({ current, open, collapsed, onCollapse, states }) {
  const { filters, set } = useFilters();
  const page = PAGE[current] || PAGES[0];
  const on = (k) => page.filters.includes(k);
  const groups = ['Situation', 'Planning', 'Reference'];
  const narrowed = ['state', 'age', 'income'].some((k) => on(k) && filters[k] !== 'All');
  const field = (k, label, options, fmt = (x) => x) => (
    <label className="field">{label}
      <select value={filters[k]} disabled={!on(k)} onChange={(e) => set({ [k]: typeof filters[k] === 'number' ? Number(e.target.value) : e.target.value })}
        title={on(k) ? undefined : 'Not used on this page'}>
        {options.map((o) => <option key={o} value={o}>{fmt(o)}</option>)}
      </select>
    </label>
  );
  return (
    <nav className={`side ${open ? 'open' : ''}`} aria-label="Main">
      <a className="brand" href="#/overview">
        <span className="brand-mark"><Logo size={30} /></span>
        <span className="brand-text stack" style={{ gap: 0 }}><span className="brand-name"><Wordmark /></span><span className="brand-sub">Disability-inclusive emergency preparedness</span></span>
      </a>
      {groups.map((g) => (
        <div key={g} className="stack" style={{ gap: 2 }}>
          <span className="nav-group">{g}</span>
          {PAGES.filter((p) => p.group === g).map((p) => {
            const Icon = ICONS[p.slug];
            return (
              <a key={p.slug} className="nav-item" href={`#/${p.slug}`} aria-current={p.slug === current ? 'page' : undefined} title={collapsed ? p.title : undefined}>
                {I(Icon, 18)}<span className="nav-label">{p.title}</span>
              </a>
            );
          })}
        </div>
      ))}
      <div className="filters" role="group" aria-labelledby="filters-h">
        <h2 id="filters-h">Data filters · historical data</h2>
        {field('year', 'Release year', [2023, 2022])}
        {field('state', 'State or territory', ['All', ...states])}
        {field('age', 'Age group · BRFSS', ['All', ...AGE])}
        {field('income', 'Household income · BRFSS', ['All', ...INCOME])}
        {field('month', 'Reporting month · HHS', [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1], (m) => MONTHS[m - 1])}
        {narrowed && <button type="button" className="btn sm ghost" onClick={() => set({ state: 'All', age: 'All', income: 'All' })}>Clear filters</button>}
        <p className="field-note">Greyed filters do not apply to this page. Filters never change the simulation.</p>
      </div>
      <a className="nav-item" href="#/kiosk" title={collapsed ? 'Crisis kiosk' : undefined} style={{ marginTop: 12 }}>
        {I(ShieldAlert, 18)}<span className="nav-label">Crisis kiosk</span>
      </a>
      <button type="button" className="btn ghost sm collapse-btn" style={{ marginTop: 16, justifySelf: 'start' }} onClick={onCollapse} aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}>
        {I(collapsed ? ChevronsRight : ChevronsLeft)}<span className="nav-label">Collapse</span>
      </button>
      <p className="side-foot brand-text">Research data: CDC BRFSS 2022–2023, HHS emPOWER 2022–2023. Residents, city and missions are fictional.</p>
    </nav>
  );
}

export function TopBar({ current, onMenu, onDock, onPanel, onTour, onDemo }) {
  const { state, reset } = useSim();
  const { filters } = useFilters();
  const { prefs, set } = usePrefs();
  const online = useOnline();
  const page = PAGE[current] || PAGES[0];
  const readPage = () => {
    const easy = prefs.easy ? page.easy : page.summary;
    speak(`${page.title}. ${easy}`, { rate: prefs.speechRate, volume: prefs.speechVolume });
  };
  return (
    <header className="top">
      <button type="button" className="btn ghost icon menu-btn" onClick={onMenu} aria-label="Open navigation">{I(Menu, 18)}</button>
      <span className="top-title">{page.title}</span>
      <div className="top-meta">
        {!online && <span className="chip sim keep" title="No connection: pages, maps and saved county data come from the copy made on the last visit"><WifiOff size={13} strokeWidth={1.5} aria-hidden="true" /> Offline · saved data</span>}
        <span className="chip sim keep" title="Current simulation scenario">{scenarioLabel(state.hazards)} · {clockLabel(state.hour)}</span>
        <span className="chip data" title="Historical data period for this page">{page.source}{page.filters.includes('year') ? ` · ${filters.year}` : ''}{filters.state !== 'All' && page.filters.includes('state') ? ` · ${filters.state}` : ''}</span>
      </div>
      <div className="top-actions">
        <button type="button" className="btn ghost icon hide-sm" onClick={readPage} aria-label="Read this page aloud" title="Read this page aloud" disabled={!support.speech}>{I(Volume2, 18)}</button>
        <button type="button" className="btn ghost icon" onClick={() => { const v = !prefs.sound; set({ sound: v }); if (!v) stopAllSound(); }} aria-pressed={prefs.sound}
          aria-label={prefs.sound ? 'Sound on. Turn sound off' : 'Sound off. Turn sound on'} title={prefs.sound ? 'Sound on' : 'Sound off'}>{I(prefs.sound ? Volume2 : VolumeX, 18)}</button>
        <button type="button" className="btn ghost icon hide-sm" onClick={() => set({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })} aria-label={`Switch to ${prefs.theme === 'dark' ? 'light' : 'dark'} theme`}>{I(prefs.theme === 'dark' ? Sun : Moon, 18)}</button>
        <button type="button" className="btn ghost icon" onClick={onDock} aria-label="Accessibility settings" title="Accessibility settings">{I(Accessibility, 18)}</button>
        <button type="button" className="btn ghost icon hide-sm" onClick={onPanel} aria-label="Open context panel" title="Selection, requests and activity">{I(PanelRight, 18)}</button>
        <button type="button" className="btn ghost hide-sm" onClick={() => { stopSpeaking(); reset(); }} title="Reset the simulation: emergencies, actions and time">{I(RotateCcw)}Reset</button>
        <button type="button" className="btn hide-sm" onClick={onDemo} title="A five-minute walkthrough of one flood and one resident (Alt + D)">{I(Droplets)}Flood demo</button>
        <button type="button" className="btn primary" onClick={onTour}>{I(Presentation)}<span className="hide-sm">Experience AccessRescue</span></button>
      </div>
    </header>
  );
}

export function AccessibilityDock({ onClose, onKeys }) {
  const { prefs, set, reset } = usePrefs();
  return (
    <Drawer title="Accessibility settings" onClose={onClose}>
      <p className="xs muted">Saved on this device and kept on every page. Several can be on together.</p>
      <div className="stack" style={{ gap: 12 }}>
        <h3 className="small text-2">Display</h3>
        <div className="seg" role="group" aria-label="Theme">
          {['dark', 'light'].map((t) => <button key={t} type="button" aria-pressed={prefs.theme === t} onClick={() => set({ theme: t })}>{t === 'dark' ? 'Dark' : 'Light'}</button>)}
        </div>
        <Switch label="High contrast" checked={prefs.contrast} onChange={(v) => set({ contrast: v })} />
        <label className="field">Text size {Math.round(prefs.textScale * 100)}%
          <input className="range" type="range" min={1} max={1.5} step={0.05} value={prefs.textScale} onChange={(e) => set({ textScale: Number(e.target.value) })} />
        </label>
        <div className="row"><button type="button" className="btn sm" onClick={() => set({ textScale: 1.25 })}>Large text</button><button type="button" className="btn sm ghost" onClick={() => set({ textScale: 1 })}>Default size</button></div>
        <Switch label="Reduce motion" checked={prefs.reduceMotion} onChange={(v) => set({ reduceMotion: v })} hint="Stops weather, flow and walking animations. The simulation still works." />
        <Switch label="Calm mode" checked={prefs.calm} onChange={(v) => set({ calm: v })} hint="Softer colours, no ambient effects, no sound cues." />
        <Switch label="Easy read" checked={prefs.easy} onChange={(v) => set({ easy: v })} hint="Shows a plain-language summary first on every page." />
      </div>
      <div className="stack" style={{ gap: 12 }}>
        <h3 className="small text-2">Sound, speech and touch</h3>
        <Switch label="Sound cues" checked={prefs.sound} onChange={(v) => { set({ sound: v }); if (!v) stopAllSound(); }} hint="Off until you turn it on." />
        <Switch label="Weather ambience" checked={prefs.ambient} onChange={(v) => set({ ambient: v })} disabled={!prefs.sound} hint="Rain and wind follow the emergency. Needs sound cues on." />
        <label className="field">Volume {Math.round(prefs.volume * 100)}%
          <input className="range" type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={(e) => set({ volume: Number(e.target.value) })} disabled={!prefs.sound} />
        </label>
        <button type="button" className="btn sm" onClick={stopAllSound}>Stop all sound</button>
        <Switch label="Read announcements aloud" checked={prefs.readAloud} onChange={(v) => set({ readAloud: v })} disabled={!support.speech} hint={support.speech ? 'Speaks mission feedback and key changes.' : 'Speech is not supported in this browser.'} />
        <label className="field">Speaking speed {prefs.speechRate.toFixed(1)}×
          <input className="range" type="range" min={0.6} max={1.6} step={0.1} value={prefs.speechRate} onChange={(e) => set({ speechRate: Number(e.target.value) })} />
        </label>
        <Switch label="Captions" checked={prefs.captions} onChange={(v) => set({ captions: v })} hint="Shows spoken text on screen during narration and voice previews." />
        <Switch label="Vibration" checked={prefs.haptics} onChange={(v) => set({ haptics: v })} disabled={!support.vibrate} hint={support.vibrate ? 'Optional vibration patterns for alerts.' : 'This device or browser cannot vibrate.'} />
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <h3 className="small text-2">Sign language and keyboard</h3>
        <a href="https://www.ready.gov/disability" target="_blank" rel="noreferrer" className="small">Ready.gov preparedness videos with open captions and ASL (external)</a>
        <button type="button" className="btn sm" onClick={onKeys}>Keyboard shortcuts</button>
      </div>
      <button type="button" className="btn ghost sm" onClick={reset}>Restore default settings</button>
    </Drawer>
  );
}

export function KeyHelp({ onClose }) {
  const rows = [['Tab / Shift+Tab', 'Move between controls'], ['Enter or Space', 'Activate a button, building, resident or chart mark'], ['Arrow keys', 'Inside a chart or map: read the next value'],
    ['Escape', 'Close a dialog or panel'], ['Alt + P', 'Play or pause the simulation'], ['Alt + R', 'Reset the simulation'], ['Alt + A', 'Open accessibility settings'], ['Alt + E', 'Start or exit the guided experience'], ['Alt + D', 'Start or exit the five-minute flood demo']];
  return (
    <Drawer title="Keyboard shortcuts" onClose={onClose}>
      <table className="table"><tbody>{rows.map(([k, v]) => <tr key={k}><td><kbd className="chip">{k}</kbd></td><td>{v}</td></tr>)}</tbody></table>
      <p className="xs muted">Every drag-and-drop action also has a button. Charts have a Table view.</p>
    </Drawer>
  );
}

export function ContextPanel({ onClose, go }) {
  const { state, d } = useSim();
  const open = d.requests.filter((q) => q.status === 'open');
  return (
    <Drawer title="Context" onClose={onClose}>
      <SimChip>Simulation state</SimChip>
      {state.selected ? <ResidentSummary id={state.selected} onHome={() => { go('disability'); onClose(); }} onRoute={() => { go('action-planner', 'map'); onClose(); }} />
        : <p className="small text-2">No resident selected. Select a person in the city or the gallery.</p>}
      <div className="stack">
        <h3 className="small text-2">Available resources</h3>
        <p className="small num">{Object.entries(d.units).filter(([, u]) => u.total).map(([k, u]) => `${k} ${u.available}/${u.total}`).join(' · ')}</p>
      </div>
      <div className="stack">
        <h3 className="small text-2">Suggested next action</h3>
        <p className="small">{!state.hazards.length ? 'Choose an emergency on the Overview and press play.' : open.length ? `${open.length} open requests. Go to the Action planner to assign support.` : 'No open requests. Move the timeline forward or add another emergency.'}</p>
        {open.length > 0 && <button type="button" className="btn sm" onClick={() => { go('action-planner', 'mission'); onClose(); }}>Open Mission Control</button>}
      </div>
      <div className="stack"><h3 className="small text-2">Recent activity</h3><ActivityFeed max={12} /></div>
    </Drawer>
  );
}

export const NavIcons = ICONS;
