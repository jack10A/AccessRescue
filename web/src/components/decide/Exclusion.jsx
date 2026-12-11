import { useMemo, useState } from 'react';
import { fmt } from '../../data/stats.js';
import { MODE_SHORT, compare, context } from '../../decide/coverage.js';
import { COSTS, costOfExclusion, stock } from '../../decide/exclusion.js';
import { Bars, ChartFrame, DataTable } from '../charts.jsx';
import { Section, Stat } from '../ui.jsx';
import { int, money, moneyShort, pct } from './shared.jsx';

export default function Exclusion({ data }) {
  const rows = useMemo(() => data.county_december.filter((c) => c.year === 2023), [data.county_december]);
  const ctx = useMemo(() => context(rows, { minRate: 10 }), [rows]);
  const plans = useMemo(() => compare(ctx, { n: 50, reserve: 0.4 }), [ctx]);
  const [hours, setHours] = useState(12);
  const [noBackup, setNoBackup] = useState(0.5);
  const [urgent, setUrgent] = useState(0.15);
  const [perPerson, setPerPerson] = useState(1);

  const assumptions = { noBackupShare: noBackup, urgentShare: urgent };
  const priced = plans.map((p) => {
    const uncovered = Math.max(0, ctx.total - p.beneficiaries);
    return { ...p, uncovered, cost: costOfExclusion({ uncovered, hours, assumptions }) };
  });
  const chosen = priced[0];
  const stockNeed = stock({ uncovered: chosen.uncovered, sparePerPerson: perPerson });

  const table = priced.map((p) => ({
    strategy: p.label, uncovered: p.uncovered, atRisk: p.cost.atRisk, urgent: p.cost.urgent,
    deviceHours: p.cost.deviceHours, central: p.cost.central,
  }));

  const columns = [
    { key: 'strategy', label: 'Strategy' },
    { key: 'uncovered', label: 'Not reached', num: true, format: fmt.int },
    { key: 'atRisk', label: 'No backup', num: true, format: fmt.int },
    { key: 'urgent', label: 'Urgent', num: true, format: fmt.int },
    { key: 'deviceHours', label: 'Device-hours unserved', num: true, format: fmt.int },
    { key: 'central', label: 'Estimated cost', num: true, format: money },
  ];

  return (
    <>
      <Section title="What leaving people out costs" intro="A ranking ends with a list. A budget conversation ends with a number. This translates the counties you do not reach into device-hours, urgent episodes and a cost range, using assumptions you can see and change.">
        <div className="grid g3" style={{ alignItems: 'end' }}>
          <label className="field">Outage length: <b>{hours} hours</b>
            <input className="range" type="range" min={2} max={72} step={1} value={hours} onChange={(e) => setHours(Number(e.target.value))} />
          </label>
          <label className="field">Underserved households with no backup: <b>{Math.round(noBackup * 100)}%</b>
            <input className="range" type="range" min={10} max={90} step={5} value={Math.round(noBackup * 100)} onChange={(e) => setNoBackup(Number(e.target.value) / 100)} />
          </label>
          <label className="field">Share who become urgent: <b>{Math.round(urgent * 100)}%</b>
            <input className="range" type="range" min={5} max={50} step={5} value={Math.round(urgent * 100)} onChange={(e) => setUrgent(Number(e.target.value) / 100)} />
          </label>
        </div>

        <div className="grid g4">
          <Stat label="Not reached" value={int(chosen.uncovered)} note={`${pct(100 - chosen.share)} of ${int(ctx.total)} published beneficiaries`} />
          <Stat label="Without a backup" value={int(chosen.cost.atRisk)} note={`${Math.round(noBackup * 100)}% of those not reached`} />
          <Stat label="Urgent episodes" value={int(chosen.cost.urgent)} note={`${Math.round(urgent * 100)}% of the uncovered at-risk group`} />
          <Stat label="Estimated cost" value={money(chosen.cost.central)} note={`range ${money(chosen.cost.low)} – ${money(chosen.cost.high)}`} />
        </div>

        <ChartFrame
          title="The same 50 teams, priced differently"
          finding={`Volume-first leaves ${int(priced[0].uncovered)} beneficiaries out; the balanced list leaves ${int(priced[2].uncovered)}. The estimate moves from ${money(priced[0].cost.central)} to ${money(priced[2].cost.central)}.`}
          meaning="Lower is better here: this is the estimated cost of not reaching people, not the cost of the programme. The equity-balanced list reaches fewer people at the same team count, so it prices higher; that is the trade-off, not an error."
          source="HHS emPOWER counts with the assumption set below"
          period="December 2023"
          rows={table} columns={columns}
          explain="Device-hours are uncovered people without backup multiplied by outage hours. Care time, urgent transport and avoidable admissions are then priced with the assumptions listed below. It is an order-of-magnitude comparison, not a budget."
        >
          <Bars rows={table.map((r, i) => ({ ...r, strategy: MODE_SHORT[plans[i].mode], cost: r.central }))} x="strategy" y="cost" label="Estimated cost of exclusion" format={moneyShort} />
        </ChartFrame>

        <div className="grid g2">
          <div className="card stack">
            <h3 className="chart-title">Spare batteries to close part of the gap</h3>
            <label className="field">Spares per uncovered beneficiary: <b>{perPerson}</b>
              <input className="range" type="range" min={0.1} max={2} step={0.1} value={perPerson} onChange={(e) => setPerPerson(Number(e.target.value))} />
            </label>
            <div className="grid g2">
              <Stat label="Units needed" value={int(stockNeed.units)} note={`for ${int(chosen.uncovered)} uncovered beneficiaries`} />
              <Stat label="At $240 a unit" value={money(stockNeed.cost)} note="Assumption, not a quote" />
            </div>
            <p className="xs muted">This is deliberately simple: one spare per person is a planning rule, not a clinical recommendation. Some devices cannot be covered by a spare battery at all, such as home dialysis.</p>
          </div>
          <div className="card stack">
            <h3 className="chart-title">The assumptions, in full</h3>
            <ul className="small text-2">
              <li>Care and volunteer time: <b>${COSTS.caregiverPerHour}/hour</b>.</li>
              <li>Urgent transport or ambulance episode: <b>{money(COSTS.transportPerUrgent)}</b>.</li>
              <li>Avoidable admission: <b>{money(COSTS.hospitalPerUrgent)}</b>, applied to a quarter of urgent episodes.</li>
              <li>No backup: <b>{Math.round(noBackup * 100)}%</b>. Urgent: <b>{Math.round(urgent * 100)}%</b>. Outage: <b>{hours} hours</b>.</li>
            </ul>
            <p className="xs muted">Neither source contains costs, transports or admissions. These numbers are excluded from every headline claim and are shown here only to support a discussion about scale.</p>
          </div>
        </div>

        <DataTable rows={table} columns={columns} max={3} />
      </Section>
    </>
  );
}
