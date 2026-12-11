import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AnnounceProvider, FiltersProvider, PrefsProvider, SimProvider, useSim } from './store.jsx';
import { useData } from './data/load.js';
import { PAGE, PAGES } from './pages/copy.js';
import { AccessibilityDock, ContextPanel, KeyHelp, Sidebar, TopBar } from './components/Shell.jsx';
import { ErrorBoundary, Loading } from './components/ui.jsx';
import { FLOOD_DEMO, Tour } from './Tour.jsx';
import { AskProvider } from './components/askStore.jsx';
import { AskBot } from './components/AskBot.jsx';

// Pages without the floating robot: Ask the data already shows the chat; the kiosk and the
// county card are crisis and print views that should stay uncluttered.
const NO_BOT = new Set(['ask', 'kiosk', 'card']);

const VIEWS = {
  overview: lazy(() => import('./pages/Overview.jsx')),
  disability: lazy(() => import('./pages/Disability.jsx')),
  electricity: lazy(() => import('./pages/Electricity.jsx')),
  healthcare: lazy(() => import('./pages/Healthcare.jsx')),
  'action-planner': lazy(() => import('./pages/ActionPlanner.jsx')),
  decision: lazy(() => import('./pages/DecisionLab.jsx')),
  preparedness: lazy(() => import('./pages/Preparedness.jsx')),
  clusters: lazy(() => import('./pages/Clusters.jsx')),
  ask: lazy(() => import('./pages/AskData.jsx')),
  insights: lazy(() => import('./pages/Insights.jsx')),
  'data-quality': lazy(() => import('./pages/DataQuality.jsx')),
  kiosk: lazy(() => import('./pages/Kiosk.jsx')),
  card: lazy(() => import('./pages/CountyCard.jsx')),
  scenario: lazy(() => import('./pages/Scenario.jsx')),
};

function parseHash() {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [slug, query = ''] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(query));
  return { slug: VIEWS[slug] ? slug : 'overview', params };
}

function Shell() {
  const [route, setRoute] = useState(parseHash);
  const [nav, setNav] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [dock, setDock] = useState(false);
  const [keys, setKeys] = useState(false);
  const [panel, setPanel] = useState(false);
  // false, 'story' (Experience AccessRescue) or 'flood' (the five-minute flood demo)
  const [tour, setTour] = useState(() => (parseHash().params.present === 'flood' ? 'flood' : false));
  const sim = useSim();
  const { data } = useData('meta');
  const states = data?.meta.states || [];

  useEffect(() => {
    const on = () => {
      const next = parseHash();
      setRoute(next);
      setNav(false);
      // Pasting #/overview?present=flood into a tab that is already open starts the demo too.
      if (next.params.present === 'flood') setTour('flood');
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const go = useCallback((slug, tab, focus) => {
    const q = new URLSearchParams();
    if (tab) q.set('tab', tab);
    if (focus) q.set('focus', focus);
    const hash = `#/${slug}${q.toString() ? `?${q}` : ''}`;
    if (window.location.hash === hash) setRoute(parseHash()); else window.location.hash = hash;
  }, []);

  // page title, focus and scroll on navigation
  useEffect(() => {
    document.title = `${PAGE[route.slug].title} · AccessRescue`;
    const t = setTimeout(() => {
      if (route.params.focus) document.getElementById(route.params.focus)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else window.scrollTo({ top: 0 });
      if (!tour) document.getElementById('main-heading')?.focus({ preventScroll: true });
    }, 120);
    return () => clearTimeout(t);
  }, [route, tour]);

  useEffect(() => {
    const onKey = (e) => {
      if (!e.altKey || e.target.closest?.('input, textarea, select')) return;
      const k = e.key.toLowerCase();
      if (k === 'p') { e.preventDefault(); sim.playing ? sim.pause() : sim.play(); }
      if (k === 'r') { e.preventDefault(); sim.reset(); }
      if (k === 'a') { e.preventDefault(); setDock(true); }
      if (k === 'e') { e.preventDefault(); setTour((v) => (v ? false : 'story')); }
      if (k === 'd') { e.preventDefault(); setTour((v) => (v ? false : 'flood')); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sim]);

  const View = VIEWS[route.slug];
  const page = PAGE[route.slug];
  const props = useMemo(() => ({ go, params: route.params, page }), [go, route.params, page]);
  return (
    <div className={`app ${collapsed ? 'collapsed' : ''}`}>
      <a className="skip" href="#main">Skip to content</a>
      <Sidebar current={route.slug} open={nav} collapsed={collapsed} onCollapse={() => setCollapsed((c) => !c)} states={states} />
      {nav && <div className="backdrop" onClick={() => setNav(false)} style={{ zIndex: 60 }} />}
      <div className="main">
        <TopBar current={route.slug} onMenu={() => setNav(true)} onDock={() => setDock(true)} onPanel={() => setPanel(true)} onTour={() => setTour((v) => (v ? false : 'story'))} onDemo={() => setTour((v) => (v ? false : 'flood'))} />
        <main id="main" className="content" style={tour ? { paddingBottom: 260 } : undefined}>
          <header className="page-head">
            <span className="xs muted">{page.group} · {page.env}</span>
            <h1 id="main-heading" tabIndex={-1}>{page.title}</h1>
            <p className="lede">{page.summary}</p>
            <p className="easy" aria-label="Easy-read summary">{page.easy}</p>
          </header>
          <ErrorBoundary resetKey={route.slug} onReset={sim.reset}>
            <Suspense fallback={<Loading what="page" />}>
              <View {...props} />
            </Suspense>
          </ErrorBoundary>
          <footer className="xs muted" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
            AccessRescue is an academic research and preparedness simulation, not a certified emergency response system. It contacts no emergency service.
            Historical figures come from CDC BRFSS 2022–2023 and HHS emPOWER 2022–2023 as processed by the project’s PySpark pipeline. People, places, routes and resources in the simulation are fictional.
            For current operations use official sources such as the live HHS emPOWER Map.
          </footer>
        </main>
      </div>
      {dock && <AccessibilityDock onClose={() => setDock(false)} onKeys={() => { setDock(false); setKeys(true); }} />}
      {keys && <KeyHelp onClose={() => setKeys(false)} />}
      {panel && <ContextPanel onClose={() => setPanel(false)} go={go} />}
      {tour === 'story' && <Tour go={go} onExit={() => setTour(false)} />}
      {tour === 'flood' && <Tour go={go} onExit={() => setTour(false)} chapters={FLOOD_DEMO} label="Flood demonstration, guided presentation" />}
      {!tour && !NO_BOT.has(route.slug) && <AskBot go={go} />}
    </div>
  );
}

export default function App() {
  return (
    <PrefsProvider>
      <AnnounceProvider>
        <FiltersProvider>
          <SimProvider>
            <AskProvider>
              <Shell />
            </AskProvider>
          </SimProvider>
        </FiltersProvider>
      </AnnounceProvider>
    </PrefsProvider>
  );
}

export { PAGES };

