import { useEffect, useMemo, useState } from 'react';
import { Download, FileText, MapPin } from 'lucide-react';
import { scenarioLabel, useFilters, useSim } from '../store.jsx';
import { clockLabel } from '../sim/hazards.js';
import { BUILDING } from '../sim/city.js';
import { RESIDENT } from '../sim/residents.js';
import { NEEDS, RESOURCES } from '../sim/resources.js';
import { RATE, VOLUME, coverage, fmt, rankCounties, scenario } from '../data/stats.js';
import { api } from '../data/load.js';
import { BarRank, Bars, ChartFrame, DataTable, download } from '../components/charts.jsx';
import { MissionControl } from '../components/Missions.jsx';
import { EvacMap } from '../components/EvacMap.jsx';
import { HazardPicker, Timeline } from '../components/SimControls.jsx';
import { DataChip, I, Section, Seg, SimChip, Stat, Tabs } from '../components/ui.jsx';
import { CityStage, WithData } from './common.jsx';

const TABS = [
  { id: 'mission', label: 'Rescue mission' }, { id: 'map', label: 'Evacuation map' }, { id: 'outreach', label: 'County outreach' },
  { id: 'whatif', label: 'Outage what-if' }, { id: 'reliability', label: 'Reliability and range' }, { id: 'briefing', label: 'State briefing' },
];

function planMarkdown(state, d) {
  const lines = [`# AccessRescue simulated action plan`, '', `Scenario: ${scenarioLabel(state.hazards)} · ${clockLabel(d.hour)}`,
    'Fictional simulation for training. No real service was contacted.', '', '## Dispatched support', ''];
  if (!d.assignments.length) lines.push('- None yet');
  for (const a of d.assignments) lines.push(`- ${clockLabel(a.hour)}: ${RESOURCES[a.resource].short} to ${a.resident ? RESIDENT[a.resident].name : BUILDING[a.target]?.name || a.target} (${a.progress >= 1 ? 'arrived' : 'on the way'})`);
  lines.push('', '## Open requests', '');
  const open = d.requests.filter((q) => q.status === 'open');
  if (!open.length) lines.push('- None');
  for (const q of open) lines.push(`- ${RESIDENT[q.resident].name}: ${NEEDS[q.need].label}${q.urgent ? ' (urgent)' : ''}`);
  lines.push('', '## Resources still free', '', ...Object.entries(d.units).map(([k, u]) => `- ${RESOURCES[k].short}: ${u.available} of ${u.total}`));
  return lines.join('\n');
}

function Mission() {
  const { state, d } = useSim();
  return (
    <Section title="Rescue headquarters" chips={<SimChip />} intro="Requests appear as the emergency unfolds. Drag a resource onto a request, or select a resource and then a request. Each mismatch is explained. No real service is contacted."
      actions={<button type="button" className="btn" onClick={() => download(`accessrescue_action_plan_hour${Math.floor(d.hour)}.md`, planMarkdown(state, d), 'text/markdown')}>{I(FileText)}Export action plan</button>}>
      <HazardPicker compact />
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="stack"><CityStage compact /><Timeline /></div>
        <MissionControl compact />
      </div>
    </Section>
  );
}

function Outreach({ data, year, state }) {
  const { county_december: dec, meta } = data;
  const [mode, setMode] = useState(VOLUME);
  const scope = useMemo(() => dec.filter((c) => c.year === year && (state === 'All' || c.state === state)), [dec, year, state]);
  const { ranked, summary } = useMemo(() => rankCounties(scope, mode, meta.prompts), [scope, mode, meta]);
  const most = ranked.length;
  const [reach, setReach] = useState(10);
  const n = Math.max(1, Math.min(reach, most, 100));
  const share = coverage(ranked, summary.total, n);
  const view = ranked.slice(0, n).map((c) => ({ ...c, name: c.county_label }));
  const [zipFor, setZipFor] = useState(null);
  const [zips, setZips] = useState(null);
  const place = state === 'All' ? 'the United States' : state;
  useEffect(() => {
    if (!zipFor) return;
    let alive = true;
    setZips({ loading: true });
    api('zips', { county_fips: zipFor.county_fips, year }).then((j) => alive && setZips(j)).catch((e) => alive && setZips({ error: e.message }));
    return () => { alive = false; };
  }, [zipFor, year]);
  if (!most) return <p className="card">No county counts are published for {place}.</p>;
  const cols = [{ key: 'rank', label: 'Rank', num: true }, { key: 'county_label', label: 'County' }, { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int },
    { key: 'dependency_rate', label: 'Rate', num: true, format: fmt.pct2 }, { key: 'cumulative_share_pct', label: 'Cumulative share', num: true, format: fmt.pct1 }, { key: 'profile', label: 'Community profile' }];
  const prompts = [...new Map(view.map((c) => [c.profile, c.planning_prompt])).entries()];
  const zipRows = zips?.table ? zips.table.rows.map((r) => Object.fromEntries(zips.table.columns.map((c, i) => [c, r[i]]))) : [];
  return (
    <Section title="Which counties to contact first" chips={<DataChip />} intro={meta.banner.replace('{year}', year)}>
      <div className="row">
        <Seg label="Rank counties by" value={mode} onChange={setMode} options={[VOLUME, RATE]} />
        <label className="field" style={{ minWidth: 260 }}>Counties your teams can reach: {n}
          <input type="range" className="range" min="1" max={Math.min(100, most)} value={n} onChange={(e) => setReach(Number(e.target.value))} />
        </label>
      </div>
      <div className="grid g4">
        <Stat label="Counties reached" value={`${n} of ${summary.counties}`} note="Counties with a published count" />
        <Stat label="Beneficiaries in those counties" value={fmt.int(view.reduce((s, c) => s + c.dependent, 0))} note={`December ${year}`} />
        <Stat label="Share of published counts" value={fmt.pct1(share)} note={`Compared with all of ${place}`} />
        <Stat label="Counties not ranked" value={fmt.int(summary.excluded + summary.suppressed)} note="Suppressed, or under 1,000 Medicare when ranking by rate" />
      </div>
      <p className="readout">The first {n} counties by {mode.toLowerCase()} hold {share.toFixed(0)}% of published power-dependent beneficiaries in {place}. Share and rate answer different questions, so check both before assigning teams.</p>
      <ChartFrame title={`Top counties by ${mode.toLowerCase()}`} finding="Select a county to see its ZIP codes" source="HHS emPOWER December" period={`${year}`} rows={view} columns={cols} csv={`outreach_${state}_${year}`}>
        <BarRank rows={view.slice(0, 25)} x="name" y={mode === VOLUME ? 'dependent' : 'dependency_rate'} label={mode === VOLUME ? 'Beneficiaries' : 'Rate'}
          format={mode === VOLUME ? fmt.int : fmt.pct2} selected={zipFor?.county_label} onPick={(name) => setZipFor(view.find((c) => c.county_label === name))} />
      </ChartFrame>
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <h3 className="chart-title">Planning prompts by community profile</h3>
          <p className="xs muted">Questions to take to partners, not findings from the data.</p>
          {prompts.map(([p, text]) => <p key={p} className="small"><b style={{ fontWeight: 500 }}>{p}</b> · {text}</p>)}
          <p className="xs muted">{meta.limits}</p>
        </div>
        <div className="card stack" aria-live="polite">
          <h3 className="chart-title">{I(MapPin)} ZIP codes {zipFor ? `in ${zipFor.county_label}` : ''}</h3>
          <label className="field">County
            <select value={zipFor?.county_fips || ''} onChange={(e) => setZipFor(view.find((c) => c.county_fips === e.target.value) || null)}>
              <option value="">Choose a county</option>
              {view.map((c) => <option key={c.county_fips} value={c.county_fips}>{c.county_label}</option>)}
            </select>
          </label>
          {!zipFor && <p className="small text-2">ZIP-level counts come from the Python data API (server.py).</p>}
          {zips?.loading && <p className="small muted">Loading ZIP codes</p>}
          {zips?.error && <p className="small" role="alert">ZIP codes need the local data API. Start it with python server.py. ({zips.error})</p>}
          {zips?.ok && (zipRows.length ? <DataTable rows={zipRows.slice(0, 15)} columns={[{ key: 'zip', label: 'ZIP' }, { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int }, { key: 'share_pct', label: 'Share', num: true, format: fmt.pct1 }]} />
            : <p className="small text-2">No ZIP counts are published for this county.</p>)}
        </div>
      </div>
      <DataTable rows={view} columns={cols} />
    </Section>
  );
}

function WhatIf({ data, year, state }) {
  const { county_december: dec } = data;
  const total = useMemo(() => dec.filter((c) => c.year === year && (state === 'All' || c.state === state) && c.dependent != null).reduce((s, c) => s + c.dependent, 0), [dec, year, state]);
  const [v, setV] = useState({ hours: 24, area: 50, backup: 30, runtime: 8, interval: 12, minutes: 10 });
  const rows = scenario(total, v.hours, v.area / 100, v.backup / 100, v.runtime, v.interval, v.minutes).map((r) => ({ ...r, area_pct: 100 * r.area }));
  const c = rows[1];
  const place = state === 'All' ? 'the United States' : state;
  const slider = (k, label, min, max, step = 1, unit = '') => (
    <label className="field" key={k}>{label}: <b className="num" style={{ fontWeight: 500 }}>{v[k]}{unit}</b>
      <input type="range" className="range" min={min} max={max} step={step} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} />
    </label>
  );
  return (
    <Section title="Outage what-if" chips={<><DataChip>Published count</DataChip><SimChip>Your assumptions</SimChip></>}
      intro={`An illustration for ${place}. Only the beneficiary count (${fmt.int(total)}, December ${year}) comes from emPOWER. Every other input is your assumption, and the result is a floor because emPOWER covers Medicare beneficiaries only.`}>
      <div className="grid g3">
        {slider('hours', 'Outage length', 1, 168, 1, ' h')}
        {slider('area', 'Share of the area without power', 5, 100, 5, '%')}
        {slider('backup', 'Beneficiaries with no backup of their own', 0, 100, 5, '%')}
        {slider('runtime', 'Typical backup runtime', 1, 72, 1, ' h')}
        {slider('interval', 'Check-in interval', 1, 24, 1, ' h')}
        {slider('minutes', 'Minutes per check-in call', 2, 30, 1, ' min')}
      </div>
      <div className="grid g3">
        <Stat label="Beneficiaries needing support, central" value={fmt.int(c.exposed)} help="Beneficiaries × area share × (no-backup share + backup share if the outage outlasts the backup runtime)" />
        <Stat label="Check-in calls, central" value={fmt.int(c.calls)} help="Exposed beneficiaries × one call at the start of each check-in interval" />
        <Stat label="Staff hours, central" value={c.staff_hours.toLocaleString('en-US', { maximumFractionDigits: 1 })} help="Calls × minutes per call ÷ 60" />
      </div>
      <ChartFrame title="Low, central and high cases" finding="Low and High halve and raise by half the share of the area without power, the least certain input"
        rows={rows} columns={[{ key: 'Case', label: 'Case' }, { key: 'area_pct', label: 'Area without power %', num: true, format: (x) => `${Math.round(x)}%` }, { key: 'exposed', label: 'Needing support', num: true, format: fmt.int }, { key: 'calls', label: 'Calls', num: true, format: fmt.int }, { key: 'staff_hours', label: 'Staff hours', num: true }]}>
        <Bars rows={rows} x="Case" y="exposed" label="Beneficiaries needing support" format={fmt.int} highlight="Central" />
      </ChartFrame>
    </Section>
  );
}

function Reliability({ data, state }) {
  const { tables } = data;
  const t = tables.backtest;
  const top25 = t.volume_top_n.find((r) => r.n === 25);
  const rate25 = t.rate_top_n.find((r) => r.n === 25);
  const [base, best] = t.models;
  const reach = t.volume_top_n.flatMap((r) => [{ n: String(r.n), list: 'List built from 2022', share: r.picked_share }, { n: String(r.n), list: 'Best possible list for 2023', share: r.best_share }]);
  const sim = tables.simulation_states;
  const row = sim.rows.find((r) => r.state === state);
  const place = state === 'All' ? 'the United States' : state;
  const counties = tables.simulation_counties.filter((c) => state === 'All' || c.state === state)
    .sort((a, b) => b.p50 - a.p50 || (a.county_fips < b.county_fips ? -1 : 1)).slice(0, 10).map((c) => ({ ...c, range: `${fmt.int(c.p10)} to ${fmt.int(c.p90)}` }));
  const r = sim.ranges;
  return (
    <>
      <Section title="Does a 2022 list still work in 2023?" chips={<DataChip>Backtest</DataChip>}
        intro={`Backtest on ${fmt.int(Number(t.counties))} counties with all twelve 2022 months published. One year pair only, so treat it as evidence of stability, not a guarantee. The forecast is a Spark MLlib linear regression fitted on ${fmt.int(Number(t.train))} counties and scored on ${fmt.int(Number(t.test))} held-out counties.`}>
        <div className="grid g4">
          <Stat label="Rank agreement" value={Number(t.volume_spearman).toFixed(3)} help="Spearman correlation between the December 2022 and December 2023 county rankings by beneficiaries" />
          <Stat label="Top-25 overlap" value={`${Math.round(100 * top25.overlap)}%`} note="Of the 2023 top 25 already in the 2022 top 25" />
          <Stat label="Forecast error" value={fmt.pct1(best.wape_pct)} note={`Repeating December 2022 scores ${base.wape_pct.toFixed(1)}%`} />
          <Stat label="Rate-ranking overlap, top 25" value={`${Math.round(100 * rate25.overlap)}%`} note="Counties with at least 1,000 Medicare" />
        </div>
        <ChartFrame title="Share of 2023 beneficiaries reached by the top N counties" finding="The two lists reach almost the same share, so the 2022 ranking lost little"
          rows={reach} columns={[{ key: 'n', label: 'Top N' }, { key: 'list', label: 'List' }, { key: 'share', label: 'Share %', num: true, format: fmt.pct1 }]}>
          <Bars rows={reach} x="n" y="share" series="list" label="Share reached" format={fmt.pct1} colors={['var(--text-2)', 'var(--accent)']} />
        </ChartFrame>
        <DataTable rows={t.models} columns={[{ key: 'model', label: 'Forecast' }, { key: 'rmse', label: 'RMSE', num: true, format: fmt.num3 }, { key: 'mae', label: 'MAE', num: true, format: fmt.num3 }, { key: 'r2', label: 'R²', num: true, format: fmt.num3 }, { key: 'wape_pct', label: 'Weighted error %', num: true, format: fmt.num3 }]} />
        <p className="xs muted">{t.note}</p>
      </Section>
      <Section title="Simulated range for a power outage" chips={<SimChip>Spark Monte Carlo</SimChip>}
        intro={`${fmt.int(Number(sim.scenarios))} simulated outages across every county, run in Spark. Each draws an outage length (${r.outage_hours[0]} to ${r.outage_hours[1]} hours), backup runtime (${r.backup_runtime_hours[0]} to ${r.backup_runtime_hours[1]} hours), no-backup share (${100 * r.no_backup_share[0]}% to ${100 * r.no_backup_share[1]}%) and a severity. These ranges are assumptions, and the result is a floor because emPOWER covers Medicare beneficiaries only.`}>
        {row && (
          <div className="grid g4">
            <Stat label="Beneficiaries in scope" value={fmt.int(row.dependent)} note={`December 2023, ${place}`} />
            <Stat label="Needing support, typical" value={fmt.int(row.p50)} note="Median across simulated outages" />
            <Stat label="Needing support, mild" value={fmt.int(row.p10)} note="10th percentile" />
            <Stat label="Needing support, severe" value={fmt.int(row.p90)} note="90th percentile" />
          </div>
        )}
        <ChartFrame title={`Typical beneficiaries needing support by county, ${place}`} finding="Counties ranked by the median across simulated outages" rows={counties}
          columns={[{ key: 'county_label', label: 'County' }, { key: 'p50', label: 'Typical', num: true, format: fmt.int }, { key: 'range', label: '10th to 90th percentile' }, { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int }]}>
          <BarRank rows={counties} x="county_label" y="p50" label="Typical needing support" format={fmt.int} />
        </ChartFrame>
        <p className="xs muted">{sim.note}</p>
      </Section>
    </>
  );
}

function Briefing({ year, state }) {
  const { set } = useFilters();
  const [out, setOut] = useState(null);
  useEffect(() => {
    if (state === 'All') { setOut(null); return undefined; }
    let alive = true;
    setOut({ loading: true });
    api('briefing', { state, year }).then((j) => alive && setOut(j)).catch((e) => alive && setOut({ error: e.message }));
    return () => { alive = false; };
  }, [state, year]);
  return (
    <Section title="State briefing" chips={<DataChip />} intro="A plain-text briefing written from the saved tables by the same code the classic dashboard and the WhatsApp bot use.">
      {state === 'All' && (
        <div className="card stack">
          <p className="small">Choose a state in the sidebar filters to build a briefing.</p>
          <div className="row">{['TX', 'FL', 'OH', 'GA', 'WV'].map((s) => <button key={s} type="button" className="btn sm" onClick={() => set({ state: s })}>{s}</button>)}</div>
        </div>
      )}
      {out?.loading && <p className="card small muted">Writing the briefing</p>}
      {out?.error && <p className="card small" role="alert">The briefing needs the local data API. Start it with python server.py. ({out.error})</p>}
      {out?.ok && (
        <article className="card stack">
          <div className="spread"><DataChip>emPOWER December {year} · BRFSS {year}</DataChip>
            <button type="button" className="btn sm" onClick={() => download(`accessrescue_briefing_${state}_${year}.md`, out.text, 'text/markdown')}>{I(Download)}Download Markdown</button></div>
          <pre className="small" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0 }}>{out.text}</pre>
        </article>
      )}
    </Section>
  );
}

export default function ActionPlanner({ go, params }) {
  const tab = TABS.some((t) => t.id === params.tab) ? params.tab : 'mission';
  const { filters } = useFilters();
  const { state } = useSim();
  return (
    <>
      <Tabs label="Action planner sections" tabs={TABS} value={tab} onChange={(id) => go('action-planner', id)} />
      {tab === 'mission' && <Mission />}
      {tab === 'map' && (
        <Section title="Accessible evacuation map" chips={<SimChip />} intro="Choose a resident, a route preference and a destination. Closed roads explain why they are closed. Routes avoid stairs and steep slopes when the preference asks for it.">
          <EvacMap initialResident={state.selected || 'maya'} />
        </Section>
      )}
      {['outreach', 'whatif', 'reliability'].includes(tab) && (
        <WithData names={['county_december', 'tables', 'meta']}>
          {(data) => (tab === 'outreach' ? <Outreach data={data} year={filters.year} state={filters.state} />
            : tab === 'whatif' ? <WhatIf data={data} year={filters.year} state={filters.state} />
              : <Reliability data={data} state={filters.state} />)}
        </WithData>
      )}
      {tab === 'briefing' && <Briefing year={filters.year} state={filters.state} />}
    </>
  );
}
