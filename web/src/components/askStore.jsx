import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAnnounce, useFilters, usePrefs } from '../store.jsx';
import { api } from '../data/load.js';
import { speak } from '../services/feedback.js';

// One conversation for the whole app: the floating robot and the Ask the data page show the same log.

// Same list as assistant.EXAMPLES; replaced by the server's copy when the API is running.
const FALLBACK = ['Which 5 counties in Texas should we contact first?', 'Which counties in Florida have the highest rate?',
  'How many beneficiaries would need support in a 48 hour outage in Ohio?', 'Show the largest ZIP codes in Harris, TX',
  'How reliable is the county ranking?', 'Give me a briefing for Georgia'];

const AskContext = createContext(null);

export function AskProvider({ children }) {
  const { filters } = useFilters();
  const { prefs } = usePrefs();
  const announce = useAnnounce();
  const [examples, setExamples] = useState(FALLBACK);
  const [online, setOnline] = useState(null);
  const [log, setLog] = useState([]);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);

  // Contact the API only once someone opens the chat, not on every page load.
  const connect = useCallback(() => {
    if (checked) return;
    setChecked(true);
    fetch(`${import.meta.env.BASE_URL}api/health`.replace(/^\.\//, '/')).then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => setOnline(j.ok ? j : false)).catch(() => setOnline(false));
    api('examples', {}).then((j) => j.ok && setExamples(j.examples)).catch(() => {});
  }, [checked]);

  const ask = useCallback(async (text) => {
    const question = (text || '').trim();
    if (!question || busy) return false;
    setBusy(true);
    setLog((l) => [...l, { who: 'you', text: question }]);
    try {
      const j = await api('ask', { question, year: filters.year });
      setLog((l) => [...l, { who: 'data', ...j }]);
      announce('Answer ready.');
      if (prefs.readAloud) speak(j.text, { rate: prefs.speechRate, volume: prefs.speechVolume });
    } catch (e) {
      setLog((l) => [...l, { who: 'data', ok: false, text: `The data API is not running, so questions cannot be answered here. Start it with python server.py, then ask again. (${e.message})` }]);
    } finally { setBusy(false); }
    return true;
  }, [busy, filters.year, prefs.readAloud, prefs.speechRate, prefs.speechVolume, announce]);

  // How many answers someone has had on screen, for the robot's "new answer" badge.
  const [seen, setSeen] = useState(0);
  const answers = log.filter((m) => m.who === 'data').length;
  const markSeen = useCallback(() => setSeen(answers), [answers]);

  const clear = useCallback(() => { setLog([]); setSeen(0); }, []);
  const value = useMemo(() => ({ examples, online, log, busy, ask, clear, connect, unread: Math.max(0, answers - seen), markSeen }),
    [examples, online, log, busy, ask, clear, connect, answers, seen, markSeen]);
  return <AskContext.Provider value={value}>{children}</AskContext.Provider>;
}

// Read the conversation without contacting the API (for the robot button's badge).
export function useAskState() { return useContext(AskContext); }

// For the chat itself: also checks the API the first time a chat is shown.
export function useAsk() {
  const v = useContext(AskContext);
  useEffect(() => { v?.connect(); }, [v]);
  return v;
}
