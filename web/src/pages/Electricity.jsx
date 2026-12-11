import { useMemo, useState } from 'react';
import { useFilters, useSim } from '../store.jsx';
import { RESIDENTS } from '../sim/residents.js';
import { fmt, powerLocations, powerTotals, powerTrend, ranking } from '../data/stats.js';
import { useData } from '../data/load.js';
import { BarRank, ChartFrame, LineChart, Scatter, StateMap } from '../components/charts.jsx';
import MonthlyMap from '../components/MonthlyMap.jsx';
import { GridRoom } from '../components/Scenes.jsx';
import { Timeline } from '../components/SimControls.jsx';
import { DataChip, Loading, Section, SimChip, Stat } from '../components/ui.jsx';
import { MONTHS, WithData, delta } from './common.jsx';

function Control() {
  const sim = useSim();
  const { d, state } = sim;
  const [sel, setSel] = useState(null);
  const powered = RESIDENTS.filter((r) => r.devices.some((x) => x.drain > 0));
  return (
    <Section title="Grid control room" chips={<SimChip />} intro="Switch the main supply off and on by district, send the two simulated generators, and watch device batteries. Hour 0 is 08:00 on day one.">
      <GridRoom onSelect={setSel} selected={sel} />
      <Timeline />
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <h3 className="chart-title">Device batteries</h3>
          <p className="xs muted">Charge at the start of the scenario. Drain rates are illustrative, not device specifications.</p>
          {powered.map((r) => r.devices.filter((x) => x.drain > 0).map((dev) => {
            const now = d.residents[r.id].battery[dev.id];
            const start = state.config.battery[r.id] ?? dev.start;
            return (
              <div key={`${r.id}-${dev.id}`} className="stack" style={{ gap: 4 }}>
                <div className="spread small"><span>{r.name.split(' ')[0]} · {dev.name}</span><span className="num">{Math.round(now * 100)}% now</span></div>
                <div className="bar-cell" aria-hidden="true"><i style={{ width: `${Math.round(now * 100)}%`, background: now < 0.2 ? 'var(--coral)' : now < 0.4 ? 'var(--amber)' : 'var(--accent)' }} /></div>
                <label className="field">Starting charge {Math.round(start * 100)}%
                  <input type="range" className="range" min="0.1" max="1" step="0.05" value={start}
                    onChange={(e) => sim.config({ battery: { [r.id]: Number(e.target.value) } })} />
                </label>
              </div>
            );
          }))}
        </div>
      </div>
    </Section>
  );
}

function Counties({ year, month, state }) {
  const { data, error } = useData(`county_month_${year}`);
  if (!data) return <Loading error={error} what="county data" />;
  const cm = data[`county_month_${year}`];
  const rows = cm.rows.filter((r) => r.month === month).map((r) => ({ ...r, county: cm.labels[r.county_fips]?.[0], state: cm.labels[r.county_fips]?.[1] }))
    .filter((r) => state === 'All' || r.state === state);
  const top = [...rows].sort((a, b) => b.dependency_rate - a.dependency_rate).slice(0, 15).map((r) => ({ ...r, name: `${r.county}, ${r.state}` }));
  const big = [...rows].sort((a, b) => b.medicare - a.medicare).slice(0, 500).map((r) => ({ ...r, name: `${r.county}, ${r.state}` }));
  const columns = [{ key: 'name', label: 'County' }, { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int }, { key: 'medicare', label: 'Medicare', num: true, format: fmt.int }, { key: 'dependency_rate', label: 'Rate', num: true, format: fmt.pct2 }];
  return (
    <div className="grid g2">
      <ChartFrame title="Highest county dependency rates" finding={top.length ? `${top[0].name} is highest at ${fmt.pct2(top[0].dependency_rate)}` : 'No county meets the size rule in this scope'}
        source="HHS emPOWER, counties with at least 1,000 Medicare beneficiaries" period={`${MONTHS[month - 1]} ${year}`} rows={top} columns={columns}
        explain="Small counties are left out because a rate on a small base swings widely. Rate means equipment users as a share of Medicare beneficiaries.">
        <BarRank rows={top} x="name" y="dependency_rate" label="Dependency rate" format={fmt.pct2} />
      </ChartFrame>
      <ChartFrame title="Size against rate, 500 largest counties" finding="Large counties hold the most people; smaller ones can have higher rates" source="HHS emPOWER" period={`${MONTHS[month - 1]} ${year}`} rows={big} columns={columns}>
        <Scatter rows={big} x="medicare" y="dependency_rate" name="name" xLabel="Medicare beneficiaries" yLabel="Dependency rate" logX />
      </ChartFrame>
    </div>
  );
}

function Evidence({ data }) {
  const { filters, set } = useFilters();
  const { power_state: power, tables, meta } = data;
  const { year, month, state } = filters;
  const p = useMemo(() => powerTotals(power.month, power.annual, year, month, state), [power, year, month, state]);
  const prev = useMemo(() => (year === 2023 ? powerTotals(power.month, power.annual, 2022, month, state) : null), [power, year, month, state]);
  const loc = useMemo(() => powerLocations(power.month, year, month), [power, year, month]);
  const trend = useMemo(() => powerTrend(power.month, year, state), [power, year, state]);
  const growth = power.annual.filter((r) => r.year === year && r.annual_growth_pct != null);
  const q11 = tables.q11.filter((r) => r.counties_reporting > 5).sort((a, b) => b.top5_share_pct - a.top5_share_pct);
  const pick = (code) => set({ state: code === state ? 'All' : code });
  const depRank = ranking(loc, 'state', 'dependent', state, 15, fmt.int);
  const rateRank = ranking(loc, 'state', 'dependency_rate', state, 15, fmt.pct2);
  const growthRank = ranking(growth, 'state', 'annual_growth_pct', state, 15, (v) => fmt.signed(v));
  const q11Rank = ranking(q11, 'state', 'top5_share_pct', state, 15, fmt.pct1);
  const period = `${MONTHS[month - 1]} ${year}`;
  const locCols = [{ key: 'state', label: 'State' }, { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int }, { key: 'medicare', label: 'Medicare', num: true, format: fmt.int }, { key: 'dependency_rate', label: 'Rate', num: true, format: fmt.pct2 }];
  return (
    <>
    <Section id="evidence" title="Electricity-dependent beneficiaries" chips={<DataChip />} intro={`${state === 'All' ? 'All states and territories' : state} · HHS emPOWER ${period}. Medicare beneficiaries only.`}>
      <div className="grid g4">
        <Stat label="Beneficiaries using powered equipment" value={fmt.int(p.dependent)} note={prev?.dependent ? `${fmt.signed((100 * (p.dependent - prev.dependent)) / prev.dependent)} vs ${MONTHS[month - 1]} 2022` : `${p.reporting} reporting`} />
        <Stat label="Share of Medicare beneficiaries" value={fmt.pct2(p.rate)} note={prev ? delta(p.rate, prev.rate, 2) : 'Where both counts are published'} />
        <Stat label="Change since previous December" value={fmt.signed(p.growth)} note={year === 2022 ? 'Dec 2021 to Dec 2022' : 'Dec 2022 to Dec 2023'} />
        <Stat label="States and territories reporting" value={p.reporting} note={period} />
      </div>
      <div className="grid g2">
        <ChartFrame title="Dependency rate by state" finding={rateRank.finding} source="HHS emPOWER" period={period} rows={loc} columns={locCols} selected={state} selKey="state"
          explain="Darker amber means a larger share of Medicare beneficiaries rely on electricity-dependent equipment such as ventilators, oxygen concentrators or home dialysis.">
          <StateMap rows={loc} value="dependency_rate" selected={state} onPick={pick} label="Dependency rate" format={fmt.pct2} />
        </ChartFrame>
        <ChartFrame title="Most beneficiaries" finding={depRank.finding} source="HHS emPOWER" period={period}>
          <BarRank rows={depRank.shown} x="state" y="dependent" selected={state} onPick={pick} label="Beneficiaries" format={fmt.int} />
        </ChartFrame>
      </div>
      <ChartFrame title="Monthly beneficiaries" finding={trend.length > 1 ? `${fmt.signed((100 * (trend[trend.length - 1].dependent - trend[0].dependent)) / trend[0].dependent)} from January to December ${year}` : ''}
        source="HHS emPOWER" period={meta.periods.empower} rows={trend} columns={[{ key: 'date', label: 'Month' }, { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int }]}>
        <LineChart rows={trend} x="date" y="dependent" label="Beneficiaries" format={fmt.int} marker={`${year}-${String(month).padStart(2, '0')}`} />
      </ChartFrame>
      <Counties year={year} month={month} state={state} />
      <div className="grid g2">
        <ChartFrame title="Annual growth" finding={growthRank.finding || 'No published growth for this year'} source="HHS emPOWER, December to December" period={`${year}`}
          rows={growth} columns={[{ key: 'state', label: 'State' }, { key: 'annual_growth_pct', label: 'Growth', num: true, format: (v) => fmt.signed(v) }]} selected={state} selKey="state">
          {growthRank.shown.length ? <BarRank rows={growthRank.shown} x="state" y="annual_growth_pct" selected={state} onPick={pick} label="Growth" format={(v) => fmt.signed(v)} /> : <p className="small text-2">Growth needs the previous December, so it is published from December 2022.</p>}
        </ChartFrame>
        <ChartFrame title="How concentrated each state is" finding={q11Rank.finding} source="HHS emPOWER, saved Spark query q11" period="December"
          rows={q11} columns={[{ key: 'state', label: 'State' }, { key: 'top5_share_pct', label: 'Top five counties share', num: true, format: fmt.pct1 }, { key: 'counties_reporting', label: 'Counties', num: true }]}
          explain="The share of a state's beneficiaries who live in its five largest counties. A high share means outreach can start in a few places. States with five or fewer reporting counties are left out.">
          <BarRank rows={q11Rank.shown} x="state" y="top5_share_pct" selected={state} onPick={pick} label="Top five share" format={fmt.pct1} />
        </ChartFrame>
      </div>
    </Section>
    <Section title="Twenty-four months, one frame at a time" chips={<DataChip />} intro="The same county map, drawn once per published month. Playing it shows how the geography of need moves, and where a single December snapshot would have hidden a swing.">
      <MonthlyMap tables={data} state={state} />
    </Section>
    </>
  );
}

export default function Electricity() {
  return (
    <>
      <Control />
      <WithData names={['power_state', 'tables', 'meta', 'county_month_2022', 'county_month_2023']}>{(data) => <Evidence data={data} />}</WithData>
    </>
  );
}
