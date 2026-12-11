import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useFilters } from '../../store.jsx';
import { fmt } from '../../data/stats.js';
import { ASSUMPTIONS, DEVICES, fmtHour, survival } from '../../decide/timetoharm.js';
import { BarRank, Bars, ChartFrame, DataTable, LineChart } from '../charts.jsx';
import { I, Section, Stat } from '../ui.jsx';
import { CountyPicker, int, useSelectedCounty } from './shared.jsx';

const COLUMNS = [
  { key: 'county_label', label: 'County' }, { key: 'state', label: 'State' },
  { key: 'dependent', label: 'Beneficiaries', num: true, format: fmt.int },
  { key: 'medicare', label: 'Base', num: true, format: fmt.int },
  { key: 'dependency_rate', label: 'Rate', num: true, format: fmt.pct2 },
];

export default function TimeToHarm({ data }) {
  const { filters } = useFilters();
  const rows = useMemo(() => data.county_december.filter((c) => c.year === 2023), [data.county_december]);
  const [fips, setFips] = useState('08065');
  const county = useSelectedCounty(rows, fips, filters.state);
  const [devices, setDevices] = useState(DEVICES);
  const [spare, setSpare] = useState(ASSUMPTIONS.spareRate);
  const [outageHour, setOutageHour] = useState(ASSUMPTIONS.outageHour);
  const [horizon, setHorizon] = useState(ASSUMPTIONS.horizon);

  const dependent = county?.dependent ?? 0;
  const s = useMemo(() => survival(dependent, devices, { spareRate: spare, outageHour, horizon }), [dependent, devices, spare, outageHour, horizon]);
  const byTwelve = s.rows.find((r) => r.hour === 12)?.cumulative ?? 0;
  const byFour = s.rows.find((r) => r.hour === 4)?.cumulative ?? 0;

  const deviceRows = s.byDevice.map((d) => ({ ...d, at_risk: d.atRisk, fail_label: fmtHour(outageHour + d.failAt) }));

  const setShare = (id, pct) => setDevices((list) => list.map((d) => (d.id === id ? { ...d, share: Math.max(0, Number(pct) || 0) / 100 } : d)));
  const setHours = (id, hours) => setDevices((list) => list.map((d) => (d.id === id ? { ...d, hours: Math.max(0, Number(hours) || 0) } : d)));

  return (
    <>
      <Section title="Who runs out first?" intro="A count says how many people depend on powered equipment. A clock says when their equipment stops. This converts one into the other using an assumption set you can edit, because the published data has no device-type split.">
        <div className="grid g2" style={{ alignItems: 'end' }}>
          <CountyPicker counties={rows} value={county?.county_fips} onChange={setFips} state={filters.state}
            note="The picker offers the largest and highest-rate counties. Change the state filter in the sidebar to narrow it." />
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <label className="field">Spare battery or backup plan: <b>{Math.round(spare * 100)}%</b>
              <input className="range" type="range" min={0} max={60} step={5} value={Math.round(spare * 100)} onChange={(e) => setSpare(Number(e.target.value) / 100)} />
            </label>
            <label className="field">Grid fails at
              <select value={outageHour} onChange={(e) => setOutageHour(Number(e.target.value))}>
                {[0, 6, 12, 18, 22].map((h) => <option key={h} value={h}>{fmtHour(h)}</option>)}
              </select>
            </label>
            <label className="field">Chart
              <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
                {[12, 24, 48].map((h) => <option key={h} value={h}>next {h} hours</option>)}
              </select>
            </label>
          </div>
        </div>

        <div className="grid g4">
          <Stat label={county?.county_label ?? 'County'} value={int(dependent)} note="Published beneficiaries, December 2023" />
          <Stat label="Without a backup" value={int(s.atRisk)} note={`${int(s.coveredBySpare)} have a spare or a plan`} />
          <Stat label="At risk within 4 hours" value={int(byFour)} note={fmtHour(outageHour + 4)} />
          <Stat label="At risk within 12 hours" value={int(byTwelve)} note={fmtHour(outageHour + 12)} />
        </div>

        <div className="card stack">
          <p className="chart-finding">
            {s.first
              ? `If the grid fails at ${fmtHour(outageHour).toLowerCase()}, the first group at risk is ${s.first.label.toLowerCase()} (${int(s.first.atRisk)} people without a spare) at ${fmtHour(outageHour + s.firstAt).toLowerCase()}.`
              : 'This county has no published beneficiaries, so there is nothing to plot.'}
          </p>
          <p className="small text-2">
            {s.hardest ? `The largest single group is ${s.hardest.label.toLowerCase()}: ${int(s.hardest.atRisk)} people, at risk from ${fmtHour(outageHour + s.hardest.failAt).toLowerCase()}.` : ''}
            {' '}Editable below. Device mix and runtimes are assumptions, not measurements.
          </p>
        </div>

        <div className="grid g2">
          <ChartFrame
            title="Beneficiaries without power, hour by hour"
            finding={s.rows.length ? `${int(s.rows[s.rows.length - 1].cumulative)} of ${int(dependent)} beneficiaries are without a working device by ${fmtHour(outageHour + horizon).toLowerCase()}.` : ''}
            source="HHS emPOWER count; device mix is an on-screen assumption set" period="December 2023"
            rows={s.rows} columns={[{ key: 'hour', label: 'Hour after failure', num: true }, { key: 'cumulative', label: 'Cumulative without a device', num: true, format: fmt.int }]}
            explain="Cumulative means everyone who has reached the end of their battery or spare and has no backup plan. Spare batteries delay a failure by one runtime, not forever, so the curve treats them as coverage rather than a second curve."
          >
            <LineChart rows={s.rows} x="hour" y="cumulative" label="Without a device" format={fmt.int} />
          </ChartFrame>
          <ChartFrame
            title="Which device groups fail, and when"
            finding={s.first ? `${s.first.label} fails first; ${s.byDevice.filter((d) => d.atRisk > 0).length} of ${s.byDevice.length} groups have people without a spare.` : ''}
            source="Assumption set, editable" period="On-screen weights"
            rows={deviceRows} columns={[
              { key: 'label', label: 'Device group' }, { key: 'people', label: 'People', num: true, format: fmt.int },
              { key: 'withSpare', label: 'With a spare', num: true, format: fmt.int },
              { key: 'atRisk', label: 'Without a spare', num: true, format: fmt.int },
              { key: 'fail_label', label: 'At risk from' },
            ]}
          >
            <DataTable rows={deviceRows} columns={[
              { key: 'label', label: 'Device group' }, { key: 'people', label: 'People', num: true, format: fmt.int },
              { key: 'withSpare', label: 'Spare', num: true, format: fmt.int },
              { key: 'atRisk', label: 'No spare', num: true, format: fmt.int },
              { key: 'fail_label', label: 'At risk from' },
            ]} max={8} />
          </ChartFrame>
        </div>

        <ChartFrame
          title="The assumption set, in the open"
          finding="Change a share or a runtime and the clock moves. Nothing here is hidden in code."
          source="Planning assumptions" period="Editable"
          rows={deviceRows} columns={[{ key: 'label', label: 'Device group' }, { key: 'share', label: 'Share', num: true, format: (v) => `${Math.round(v * 100)}%` }, { key: 'hours', label: 'Runtime (hours)', num: true }, { key: 'note', label: 'Why' }]}
        >
          <div className="table-wrap" role="region" aria-label="Editable device assumptions" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Device group</th><th scope="col" className="r">Share</th><th scope="col" className="r">Runtime (h)</th><th scope="col">Note</th></tr></thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.id}>
                    <td>{d.label}</td>
                    <td className="r"><input className="input" type="number" min={0} max={100} step={1} value={Math.round(d.share * 100)} aria-label={`${d.label} share percent`} onChange={(e) => setShare(d.id, e.target.value)} style={{ width: 72 }} /></td>
                    <td className="r"><input className="input" type="number" min={0} max={48} step={1} value={d.hours} aria-label={`${d.label} runtime hours`} onChange={(e) => setHours(d.id, e.target.value)} style={{ width: 72 }} /></td>
                    <td className="small text-2">{d.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <button type="button" className="btn sm ghost" onClick={() => { setDevices(DEVICES); setSpare(ASSUMPTIONS.spareRate); setOutageHour(ASSUMPTIONS.outageHour); setHorizon(ASSUMPTIONS.horizon); }}>{I(RotateCcw)} Reset assumptions</button>
            <span className="xs muted">Shares are normalised to 100% when the chart is drawn.</span>
          </div>
        </ChartFrame>

        <div className="card stack">
          <h3 className="chart-title">What this can and cannot tell you</h3>
          <p className="small text-2">
            emPOWER publishes one total per county: Medicare beneficiaries using electricity-dependent equipment. It does not publish which equipment, how long each battery lasts, or how many people keep a spare. Those are the assumptions above, and they are the reason this page is labelled as a planning aid.
          </p>
          <p className="small text-2">
            Use it to start a conversation with a utility or an emergency manager: ask which device groups are actually common locally, and replace the defaults with local numbers. Do not present the clock as a prediction.
          </p>
        </div>
      </Section>
    </>
  );
}
