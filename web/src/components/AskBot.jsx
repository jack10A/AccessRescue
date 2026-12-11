import { Suspense, lazy, useEffect, useId, useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { I, Loading } from './ui.jsx';
import { useAskState } from './askStore.jsx';

// The chat (and the table code it needs) loads the first time the robot is opened.
const AskChat = lazy(() => import('./AskChat.jsx'));

// A small robot face. Its eyes blink and it floats; both stop under reduced motion.
export function Robot({ size = 34 }) {
  return (
    <svg className="robot" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <line x1="20" y1="4" x2="20" y2="10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle className="robot-light" cx="20" cy="4" r="2.6" fill="#ffd280" />
      <rect x="5" y="10" width="30" height="24" rx="9" fill="currentColor" />
      <rect x="2" y="18" width="3.5" height="8" rx="1.75" fill="currentColor" />
      <rect x="34.5" y="18" width="3.5" height="8" rx="1.75" fill="currentColor" />
      <rect x="9" y="15" width="22" height="13" rx="6" fill="var(--robot-face)" />
      <g className="robot-eyes" fill="var(--robot-eye)">
        <circle cx="15.5" cy="21" r="2.4" />
        <circle cx="24.5" cy="21" r="2.4" />
      </g>
      <path d="M17 25.5q3 2 6 0" stroke="var(--robot-eye)" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function AskBot({ go }) {
  const [open, setOpen] = useState(false);
  const state = useAskState();
  const unread = open ? 0 : state?.unread || 0;
  const button = useRef(null);
  const panel = useRef(null);
  const id = useId();

  const close = () => { setOpen(false); button.current?.focus(); };

  // Escape closes the panel when focus is in it, on the robot, or nowhere in particular. The panel is
  // not modal, so Escape pressed inside a drawer or the page is left to them.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      const a = document.activeElement;
      if (e.key === 'Escape' && (panel.current?.contains(a) || a === button.current || !a || a === document.body)) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {open && (
        <section ref={panel} className="askbot-panel" role="dialog" aria-labelledby={id}>
          <header className="askbot-head">
            <span className="askbot-avatar"><Robot size={26} /></span>
            <div className="stack" style={{ gap: 0, flex: 1, minWidth: 0 }}>
              <h2 id={id}>Ask the data</h2>
              <span className="xs muted">Answers from the saved Spark tables</span>
            </div>
            <button type="button" className="btn ghost icon" onClick={() => { setOpen(false); go('ask'); }} aria-label="Open Ask the data as a full page" title="Open as a full page">{I(Maximize2, 16)}</button>
            <button type="button" className="btn ghost icon" onClick={close} aria-label="Close Ask the data" title="Close">{I(X, 18)}</button>
          </header>
          <div className="askbot-body">
            <Suspense fallback={<Loading what="chat" />}>
              <AskChat compact inputId="askbot-q" autoFocus />
            </Suspense>
          </div>
          <p className="xs muted askbot-foot">No advice about a specific home or person. No predictions of real events.</p>
        </section>
      )}
      <button ref={button} type="button" className={`askbot-fab ${open ? 'open' : ''}`} onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open} aria-label={unread ? `Ask the data, ${unread} new answer${unread > 1 ? 's' : ''}` : 'Ask the data'} title="Ask the data">
        {open ? I(X, 24) : <Robot />}
        {unread > 0 && <span className="askbot-badge" aria-hidden="true">{unread}</span>}
      </button>
    </>
  );
}
