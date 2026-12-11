import { useMemo, useState } from 'react';
import { FileText, MapPin } from 'lucide-react';
import { feature } from 'topojson-client';
import { geoPath } from 'd3-geo';
import { loadCounties } from '../../data/load.js';
import { fmt } from '../../data/stats.js';
import { compare, context, MODE_LABEL, MODE_NOTE, MODE_SHORT, requirement, requirementCurve } from '../../decide/coverage.js';
import { afterAction, geojson, ics204 } from '../../decide/exporters.js';
import { BarRank, Bars, ChartFrame, DataTable, Scatter, download } from '../charts.jsx';
import { I, Section, Seg, Stat } from '../ui.jsx';
import { int, pct } from './shared.jsx';

const N_CHOICES = [10, 25, 50, 100, 200];
const COLUMNS = [
  { key: 'rank', label: '#', num: true },
  { key: 'county_label', label: 'County' },
  { key: 'state', label: 'State' },
  { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int },
  { key: 'medicare', label: 'Medicare base', num: true, format: fmt.int },
  { key: 'dependency_rate', label: 'Rate', num: true, format: fmt.pct2 },
  { key: 'profile', label: 'Profile' },
];

export default function Coverage({ data }) {
  const [n, setN] = useState(50);
  const [mode, setMode] = useState('balanced');
  const [reserve, setReserve] = useState(0.4);
  const [minRate, setMinRate] = useState(10);
  const [target, setTarget] = useState(0.8);
  const [teamsPerCounty, setTeamsPerCounty] = useState(1);
  const [batteriesPerBeneficiary, setBatteriesPerBeneficiary] = useState(0.25);

  const rows = useMemo(() => data.county_december.filter((c) => c.year === 2023), [data.county_december]);
  const ctx = useMemo(() => context(rows, { minRate }), [rows, minRate]);
  const plans = useMemo(() => compare(ctx, { n, reserve }), [ctx, n, reserve]);
  const chosen = plans.find((p) => p.mode === mode) || plans[2];
  const requirementPlan = useMemo(
    () => requirement(ctx, { target, mode, reserve, teamsPerCounty, batteriesPerBeneficiary, maxN: 500 }),
    [ctx, target, mode, reserve, teamsPerCounty, batteriesPerBeneficiary],
  );
  const curve = useMemo(() => requirementCurve(ctx, { mode, reserve, teamsPerCounty, maxN: 500 }), [ctx, mode, reserve, teamsPerCounty]);
  const frontier = useMemo(() => {
    const all = [];
    for (const m of ['volume', 'rate', 'balanced']) {
      for (const k of N_CHOICES) {
        const set = compare(ctx, { n: k, reserve }).find((x) => x.mode === m);
        all.push({ label: MODE_LABEL[m], n: k, share_pct: set.share, high_share_pct: set.highShare, name: `${MODE_LABEL[m]} · ${k} counties` });
      }
    }
    return all;
  }, [ctx, reserve]);

  const selected = useMemo(() => chosen.list.map((c, i) => ({ ...c, rank: i + 1 })), [chosen]);
  const mix = useMemo(() => {
    const map = new Map();
    for (const c of selected) map.set(c.profile || 'Not profiled', (map.get(c.profile || 'Not profiled') ?? 0) + 1);
    return [...map.entries()].map(([profile, counties]) => ({ profile, counties })).sort((a, b) => b.counties - a.counties);
  }, [selected]);

  const assumptions = {
    'Ranking rule': mode === 'rate' ? 'Highest dependency rate, base at least 1,000' : mode === 'balanced' ? `Reserve ${Math.round(reserve * 100)}% for counties at ${minRate}% or more, fill by volume` : 'Highest published beneficiary count',
    'High-rate definition': `${minRate}% or more, with at least 1,000 Medicare beneficiaries`,
    'Teams per county': teamsPerCounty,
    'Batteries per beneficiary': batteriesPerBeneficiary,
    'Denominator': 'Published county counts, December 2023. State totals differ and are never mixed in.',
  };

  const exportIcs = () => download('accessrescue_ics204.md', ics204({ period: 'December 2023', counties: selected, totals: chosen, assumptions }), 'text/markdown');
  const exportAar = () => {
    const notes = [
      { kind: 'good', text: `${MODE_LABEL[chosen.mode]} reached ${chosen.highCount} counties at or above ${minRate}% and ${pct(chosen.highShare)} of the beneficiaries in those counties.` },
      { kind: 'improve', text: `It reached ${pct(chosen.share)} of all published beneficiaries. A volume-only list would reach more people but fewer high-rate counties; the reserve is the lever.` },
      { kind: 'improve', text: 'Counties with fewer than 1,000 Medicare beneficiaries are excluded from the rate list. Verify them locally before assigning teams.' },
    ];
    download('accessrescue_after_action.md', afterAction({
      scenario: 'County outreach planning', period: 'December 2023',
      metrics: {
        'Strategy': MODE_LABEL[chosen.mode], 'Counties assigned': chosen.counties,
        'Beneficiaries reached': int(chosen.beneficiaries), 'Share of published total': pct(chosen.share),
        'High-rate counties': `${chosen.highCount} of ${chosen.highEligible}`, 'States touched': chosen.states,
      },
      notes,
    }), 'text/markdown');
  };
  const exportGeo = async () => {
    const topo = await loadCounties();
    const geo = feature(topo, topo.objects.counties);
    const path = geoPath();
    const centroids = new Map((geo.features || []).map((f) => [String(f.id), path.centroid(f)]));
    download('accessrescue_counties.geojson', geojson(selected.map((c) => ({ ...c, centroid: centroids.get(String(c.county_fips)) }))), 'application/geo+json');
  };

  const grouped = plans.flatMap((p) => [
    { strategy: MODE_SHORT[p.mode], measure: 'All published beneficiaries', value_pct: p.share },
    { strategy: MODE_SHORT[p.mode], measure: 'Beneficiaries in high-rate counties', value_pct: p.highShare },
  ]);

  return (
    <>
      <Section title="One decision, three lists" intro="The same published counts can justify very different outreach lists. Choose a strategy and a team count, then read the trade-off in people, not in a score.">
        <div className="grid g3" style={{ alignItems: 'end' }}>
          <label className="field">Counties your teams can reach: <b>{n}</b>
            <input className="range" type="range" min={1} max={300} step={1} value={n} onChange={(e) => setN(Number(e.target.value))} />
          </label>
          <label className="field">Reserve for high-rate counties: <b>{Math.round(reserve * 100)}%</b>
            <input className="range" type="range" min={0} max={100} step={5} value={Math.round(reserve * 100)} onChange={(e) => setReserve(Number(e.target.value) / 100)} />
          </label>
          <label className="field">High-rate threshold: <b>{minRate}%</b>
            <input className="range" type="range" min={6} max={20} step={1} value={minRate} onChange={(e) => setMinRate(Number(e.target.value))} />
          </label>
        </div>
        <Seg label="Ranking strategy" value={mode} onChange={setMode}
          options={[{ value: 'volume', label: MODE_LABEL.volume }, { value: 'rate', label: MODE_LABEL.rate }, { value: 'balanced', label: MODE_LABEL.balanced }]} />
        <p className="small text-2">{MODE_NOTE[mode]}</p>

        <div className="grid g4">
          <Stat label="Beneficiaries reached" value={int(chosen.beneficiaries)} note={`${pct(chosen.share)} of ${int(ctx.total)} published`} />
          <Stat label="High-rate counties" value={`${chosen.highCount} of ${chosen.highEligible}`} note={`${pct(chosen.highShare)} of their beneficiaries`} />
          <Stat label="States and territories" value={chosen.states} note={`${chosen.counties} counties, 1 team each`} />
          <Stat label="Reached per county" value={int(chosen.counties ? chosen.beneficiaries / chosen.counties : 0)} note="Average across the assigned list" />
        </div>

        <ChartFrame
          title="Volume and intensity are different goals"
          finding={`With ${n} counties, volume-first reaches ${pct(plans[0].share)} of all published beneficiaries but only ${plans[0].highCount} high-rate counties. The balanced list reaches ${pct(plans[2].share)} and ${plans[2].highCount}.`}
          meaning="Higher is better on both axes, but the two goals pull apart. No list wins on both without more teams."
          source="HHS emPOWER, December 2023, published county counts"
          period="December 2023"
          rows={grouped} columns={[{ key: 'strategy', label: 'Strategy' }, { key: 'measure', label: 'Measure' }, { key: 'value_pct', label: 'Value', num: true, format: fmt.pct1 }]}
          explain="Each pair of bars is the same team count under one strategy. The first bar counts every published beneficiary reached; the second counts only beneficiaries in counties at or above the high-rate threshold."
        >
          <Bars rows={grouped} x="strategy" y="value_pct" series="measure" label="Share reached" format={fmt.pct1} />
        </ChartFrame>

        <div className="grid g2">
          <ChartFrame
            title="The frontier at five team counts"
            finding="Moving up and to the right means more of both. The balanced line sits above volume-first on intensity for the same volume."
            source="HHS emPOWER, December 2023"
            rows={frontier} columns={[{ key: 'name', label: 'Plan' }, { key: 'share_pct', label: 'All beneficiaries', num: true, format: fmt.pct1 }, { key: 'high_share_pct', label: 'High-rate beneficiaries', num: true, format: fmt.pct1 }]}
          >
            <Scatter rows={frontier} x="share_pct" y="high_share_pct" name="name" color="label" xLabel="Share of all published beneficiaries" yLabel="Share of high-rate beneficiaries" />
          </ChartFrame>
          <ChartFrame
            title="What the list is made of"
            finding={`${mix[0]?.profile ?? 'No profile'} is the largest group in this list.`}
            source="HHS emPOWER with K-Means community profiles"
            rows={selected} columns={COLUMNS}
          >
            <BarRank rows={mix} x="profile" y="counties" label="Counties" />
          </ChartFrame>
        </div>
      </Section>

      <Section title="Start from the target, not the list" intro="Planners are usually told a coverage goal, not a number of counties. This inverts the question: how many counties, teams and spare batteries would it take?">
        <div className="grid g3" style={{ alignItems: 'end' }}>
          <label className="field">Reach this share of high-rate beneficiaries: <b>{Math.round(target * 100)}%</b>
            <input className="range" type="range" min={40} max={95} step={5} value={Math.round(target * 100)} onChange={(e) => setTarget(Number(e.target.value) / 100)} />
          </label>
          <label className="field">Teams per county: <b>{teamsPerCounty}</b>
            <input className="range" type="range" min={1} max={3} step={1} value={teamsPerCounty} onChange={(e) => setTeamsPerCounty(Number(e.target.value))} />
          </label>
          <label className="field">Spare batteries per beneficiary: <b>{batteriesPerBeneficiary}</b>
            <input className="range" type="range" min={0} max={1} step={0.05} value={batteriesPerBeneficiary} onChange={(e) => setBatteriesPerBeneficiary(Number(e.target.value))} />
          </label>
        </div>
        <div className="card stack">
          <p className="chart-finding">
            {requirementPlan.met
              ? `Covering ${Math.round(target * 100)}% of high-rate beneficiaries needs ${requirementPlan.counties} counties, ${requirementPlan.teams} teams and about ${int(requirementPlan.batteries)} spare batteries across ${requirementPlan.states} states.`
              : `Even the full published list reaches only ${pct(requirementPlan.highShare)} of high-rate beneficiaries.`}
          </p>
          <div className="grid g4">
            <Stat label="Counties assigned" value={int(requirementPlan.counties)} note={`of ${ctx.rows.length.toLocaleString('en-US')} published`} />
            <Stat label="High-rate coverage" value={pct(requirementPlan.highShare)} note={`target ${Math.round(target * 100)}%`} />
            <Stat label="Teams" value={int(requirementPlan.teams)} note={`${teamsPerCounty} per county`} />
            <Stat label="All beneficiaries reached" value={pct(requirementPlan.share)} note={int(requirementPlan.beneficiaries)} />
          </div>
          <p className="xs muted">Battery stock is an assumption, not a published quantity: {batteriesPerBeneficiary} per beneficiary reached. The county count is exact under this strategy and threshold.</p>
        </div>
        <ChartFrame
          title="Cost of a coverage target"
          finding="The curve steepens: the last few points of coverage cost many more counties."
          source="HHS emPOWER, December 2023" period="December 2023"
          rows={curve} columns={[{ key: 'target', label: 'Target', num: true, format: (v) => `${v}%` }, { key: 'counties', label: 'Counties', num: true }, { key: 'teams', label: 'Teams', num: true }, { key: 'share', label: 'All beneficiaries reached', num: true, format: fmt.pct1 }]}
          explain="Each bar is the smallest list that reaches that share of high-rate beneficiaries under the chosen strategy, starting from the top of the ranking."
        >
          <Bars rows={curve.map((r) => ({ ...r, label: `${r.target}%` }))} x="label" y="counties" label="Counties needed" format={fmt.int} />
        </ChartFrame>
      </Section>

      <Section title="The assignment list" intro="Every row is a published county with its real count. Download formats a county emergency office would recognise: an ICS 204 assignment list, a short after-action note and a GeoJSON layer." actions={
        <div className="row">
          <button type="button" className="btn sm" onClick={exportIcs}>{I(FileText)} ICS 204</button>
          <button type="button" className="btn sm" onClick={exportAar}>{I(FileText)} After-action</button>
          <button type="button" className="btn sm" onClick={exportGeo}>{I(MapPin)} GeoJSON</button>
        </div>
      }>
        <DataTable rows={selected} columns={COLUMNS} max={300} />
        <p className="xs muted">Counts are Medicare beneficiaries using electricity-dependent equipment. People with other coverage or none are not in this dataset. Suppressed or unpublished counties are null, never zero.</p>
      </Section>
    </>
  );
}
