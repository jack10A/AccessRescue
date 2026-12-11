import { Component, useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { FIGURES, SHADOW } from './figures.js';

export const I = (Icon, size = 16) => <Icon size={size} strokeWidth={1.5} aria-hidden="true" />;

// The AccessRescue mark: a shield (protection in an emergency) carrying two braille cells that spell
// "ar", AccessRescue. Cell 1 is "a" (dot 1), drawn amber like a beacon; cell 2 is "r" (dots 1, 2, 3, 5).
// The same drawing is in public/favicon.svg and scripts/make_icons.py: change all three together.
export const LOGO_SHIELD = 'M16 1.6 28.6 6.2V16.4C28.6 25 23.4 30.9 16 34.4 8.6 30.9 3.4 25 3.4 16.4V6.2Z';
export const LOGO_DOTS = [[18.6, 10], [18.6, 16], [18.6, 22], [24, 16]];
export const LOGO_BEACON = [8, 10];
export function Logo({ size = 32, fill = 'var(--accent)', ink = 'var(--accent-ink)', title }) {
  return (
    <svg width={size} height={size * 1.125} viewBox="0 0 32 36" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}>
      <path d={LOGO_SHIELD} fill={fill} stroke={fill} strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx={LOGO_BEACON[0]} cy={LOGO_BEACON[1]} r="2.35" fill="#ffb547" />
      {LOGO_DOTS.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.35" fill={ink} />)}
    </svg>
  );
}

// The name as a wordmark: "Rescue" carries the weight.
export function Wordmark() {
  return <span className="wordmark">Access<b>Rescue</b></span>;
}

export const SimChip = ({ children = 'Simulation' }) => <span className="chip sim" title="Fictional, illustrative simulation: not real data and not a prediction">{children}</span>;
export const DataChip = ({ children = 'Historical data' }) => <span className="chip data" title="Published historical data">{children}</span>;

export function Stat({ label, value, note, help }) {
  return (
    <div className="stat" title={help}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

export function Seg({ options, value, onChange, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => {
        const v = typeof o === 'object' ? o.value : o;
        const l = typeof o === 'object' ? o.label : o;
        return <button type="button" key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{o.icon}{l}</button>;
      })}
    </div>
  );
}

export function Tabs({ tabs, value, onChange, label }) {
  const refs = useRef([]);
  const idx = tabs.findIndex((t) => t.id === value);
  const onKey = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    const n = (idx + d + tabs.length) % tabs.length;
    onChange(tabs[n].id); refs.current[n]?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={onKey}>
      {tabs.map((t, i) => (
        <button key={t.id} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}

export function Switch({ label, checked, onChange, hint, disabled }) {
  return (
    <label className="switch" title={hint}>
      <input type="checkbox" role="switch" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

const STATUS = {
  ok: { color: 'var(--ok)', label: 'No request' },
  needs: { color: 'var(--amber)', label: 'Needs support' },
  urgent: { color: 'var(--coral)', label: 'Urgent request' },
  enroute: { color: 'var(--flood)', label: 'Help on the way' },
  supported: { color: 'var(--accent)', label: 'Support arrived' },
};
export function residentStatus(d, id) {
  const reqs = d.requests.filter((q) => q.resident === id && q.status !== 'cleared');
  if (reqs.some((q) => q.status === 'open' && q.urgent)) return 'urgent';
  if (reqs.some((q) => q.status === 'open')) return 'needs';
  if (reqs.some((q) => q.status === 'enroute')) return 'enroute';
  if (reqs.length) return 'supported';
  return 'ok';
}
export function StatusDot({ status, withLabel = true }) {
  const s = STATUS[status];
  return <span className="status"><i className="dot" style={{ background: s.color }} aria-hidden="true" />{withLabel ? s.label : <span className="sr-only">{s.label}</span>}</span>;
}
export const STATUS_COLORS = STATUS;

export function Figure({ kind, height = 120, title }) {
  return (
    <svg viewBox="0 0 120 200" height={height} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}
      style={{ overflow: 'visible' }} dangerouslySetInnerHTML={{ __html: SHADOW + FIGURES[kind] }} />
  );
}

// Accessible dialog: focus moves in, Tab cycles inside, Escape closes, focus returns to the opener.
export function Dialog({ title, onClose, children, wide }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const opener = document.activeElement;
    const el = ref.current;
    const first = el.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    (first || el).focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key !== 'Tab') return;
      const items = [...el.querySelectorAll('button:not(:disabled), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')];
      if (!items.length) return;
      const a = items[0]; const z = items[items.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    el.addEventListener('keydown', onKey);
    return () => { el.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, [onClose]);
  return (
    <>
      <div className="backdrop" onClick={onClose} />
      <div className="dialog" ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} style={wide ? { width: 'min(1040px, calc(100vw - 32px))' } : undefined}>
        <div className="spread">
          <h2 id={id} style={{ fontSize: '1.25rem' }}>{title}</h2>
          <button type="button" className="btn ghost icon" onClick={onClose} aria-label="Close dialog">{I(X, 18)}</button>
        </div>
        {children}
      </div>
    </>
  );
}

export function Drawer({ title, onClose, children, side = 'right' }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const opener = document.activeElement;
    ref.current?.querySelector('button')?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, [onClose]);
  return (
    <>
      <div className="backdrop" onClick={onClose} />
      <aside className="drawer" ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} style={side === 'left' ? { left: 0, right: 'auto' } : undefined}>
        <div className="drawer-head">
          <h2 id={id} style={{ fontSize: '1rem' }}>{title}</h2>
          <button type="button" className="btn ghost icon" onClick={onClose} aria-label={`Close ${title}`}>{I(X, 18)}</button>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  );
}

export class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card stack" role="alert">
        <h2>This section could not be shown</h2>
        <p className="text-2 small">{String(this.state.error.message || this.state.error)}</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => this.setState({ error: null })}>Try again</button>
          {this.props.onReset && <button type="button" className="btn" onClick={() => { this.props.onReset(); this.setState({ error: null }); }}>Reset simulation</button>}
        </div>
      </div>
    );
  }
}

export function Loading({ error, what = 'data' }) {
  if (error) return <div className="card" role="alert"><p>Could not load the {what}. {String(error.message)}</p></div>;
  return <div className="card" aria-busy="true"><p className="muted small">Loading {what}</p></div>;
}

export function Section({ title, intro, chips, children, actions, id: given }) {
  const auto = useId();
  const id = given || auto;
  return (
    <section className="section" aria-labelledby={id}>
      <div className="section-head">
        <div className="stack" style={{ gap: 4 }}>
          <div className="row"><h2 className="section-title" id={id}>{title}</h2>{chips}</div>
          {intro && <p>{intro}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
