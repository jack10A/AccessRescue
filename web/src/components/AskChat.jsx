import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2 } from 'lucide-react';
import { useAnnounce, useFilters, usePrefs } from '../store.jsx';
import { formatFor } from '../data/stats.js';
import { DataTable } from './charts.jsx';
import { speak } from '../services/feedback.js';
import { I } from './ui.jsx';
import { useAsk } from './askStore.jsx';

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

function tableRows(t) { return t ? t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]]))) : []; }

// The conversation, the question box and the example questions.
// compact: the floating robot panel (shorter tables, examples only before the first question).
export default function AskChat({ compact = false, inputId = 'ask-q', autoFocus = false }) {
  const { examples, online, log, busy, ask, markSeen } = useAsk();
  useEffect(() => { markSeen(); }, [markSeen]); // answers shown here count as read
  const { filters } = useFilters();
  const { prefs } = usePrefs();
  const announce = useAnnounce();
  const [q, setQ] = useState('');
  const [listening, setListening] = useState(false);
  const rec = useRef(null);
  const end = useRef(null);
  const input = useRef(null);

  useEffect(() => { if (autoFocus) input.current?.focus(); }, [autoFocus]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [log, busy]);
  useEffect(() => () => rec.current?.stop(), []);

  const submit = (text) => {
    if (busy) return;
    if (text === undefined) { if (!q.trim()) return; ask(q); setQ(''); } else ask(text);
    // the example buttons disable while busy, which would drop focus to the page
    input.current?.focus();
  };

  const listen = () => {
    if (!Recognition) return;
    if (listening) { rec.current?.stop(); return; }
    const r = new Recognition();
    r.lang = 'en-US'; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e) => { const t = e.results[0][0].transcript; setQ(t); announce(`Heard: ${t}`); };
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); announce('Voice input stopped. Type your question instead.', 'warn'); };
    rec.current = r; r.start(); setListening(true);
  };

  const showExamples = !compact || !log.length;
  return (
    <div className={`ask-chat ${compact ? 'compact' : ''}`}>
      {online === false && <p className="note" role="status">The data API is not reachable. Questions need python server.py running; charts on the pages still work.</p>}
      <div className="feed ask-feed" role="log" aria-live="polite" aria-label="Conversation">
        {!log.length && <p className="small text-2">Ask about a state, a county, an outage length or a ZIP code. Answers come from the saved Spark tables for {filters.year} and name their source.</p>}
        {log.map((m, i) => (
          <div key={i} className={`ask-msg ${m.who}`}>
            <span className="xs muted">{m.who === 'you' ? 'You' : 'AccessRescue data tools'}</span>
            <p className="small">{m.text}</p>
            {m.table && tableRows(m.table).length > 0 && (
              <DataTable rows={tableRows(m.table)} max={compact ? 8 : 25} columns={m.table.columns.map((c) => ({ key: c, label: c.replace(/_/g, ' '), num: typeof m.table.rows[0]?.[m.table.columns.indexOf(c)] === 'number', format: (v) => (typeof v === 'number' ? formatFor(c)(v) : v ?? '—') }))} />
            )}
            {m.who === 'data' && (
              <div className="row xs muted">
                {m.sources?.length > 0 && <span>Sources: {m.sources.join('; ')}</span>}
                {!compact && m.args?.tool && <span className="mono">· {m.args.tool}</span>}
                {m.note && <span>· {m.note}</span>}
                <button type="button" className="btn sm ghost" onClick={() => speak(m.text, { rate: prefs.speechRate, volume: prefs.speechVolume })}>{I(Volume2)}Read aloud</button>
              </div>
            )}
          </div>
        ))}
        {busy && <p className="small muted" aria-busy="true">Looking it up</p>}
        <div ref={end} />
      </div>
      {showExamples && (
        <div className="row ask-examples" role="group" aria-label="Example questions">
          {examples.map((e) => <button key={e} type="button" className="btn sm" onClick={() => submit(e)} disabled={busy}>{e}</button>)}
        </div>
      )}
      <form className="row" style={{ flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className="sr-only" htmlFor={inputId}>Your question</label>
        <input ref={input} id={inputId} className="input" style={{ flex: 1, minWidth: 0 }} value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="Ask about counties, outages or ZIP codes" autoComplete="off" />
        {Recognition && <button type="button" className="btn icon" onClick={listen} aria-pressed={listening} aria-label={listening ? 'Stop voice input' : 'Ask by voice'}>{I(listening ? MicOff : Mic)}</button>}
        <button type="submit" className="btn primary" disabled={busy || !q.trim()} aria-label={compact ? 'Ask' : undefined}>{I(Send)}{!compact && 'Ask'}</button>
      </form>
    </div>
  );
}
