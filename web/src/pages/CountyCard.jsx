import { useMemo } from 'react';
import { Download, Printer } from 'lucide-react';
import { useData } from '../data/load.js';
import { fmt, surveyTotals } from '../data/stats.js';
import { countyCard } from '../decide/exporters.js';
import { download } from '../components/charts.jsx';
import { Loading, Logo, Section, Stat } from '../components/ui.jsx';
import { int, pct } from '../components/decide/shared.jsx';

export default function CountyCard({ params }) {
  const { data, error } = useData('county_december', 'survey');
  const county = useMemo(() => {
    if (!data) return null;
    const rows = data.county_december.filter((c) => c.year === 2023);
    return rows.find((c) => c.county_fips === params?.fips) || rows.find((c) => c.county_label === 'Lake, CO') || rows[0];
  }, [data, params?.fips]);

  if (!data) return <Loading error={error} what="the saved county data" />;

  const context = county ? surveyTotals(data.survey.rows, 2023, county.state) : null;
  const generated = new Date();

  return (
    <Section title="County planning card" intro="A printable one-pager for a shelter desk or a home folder. Every number is a published historical estimate with a source; nothing on it is a live count." actions={
      <div className="row">
        <button type="button" className="btn sm primary" onClick={() => window.print()}>
          <Printer size={16} strokeWidth={1.5} aria-hidden="true" /> Print
        </button>
        <button type="button" className="btn sm" onClick={() => download(`accessrescue_${county?.county_fips}_card.md`, countyCard({ county, state: county?.state, context: { limits: 'Published historical counts, not a live register. County counts can be suppressed; a blank is unknown, not zero.' }, generated }), 'text/markdown')}>
          <Download size={16} strokeWidth={1.5} aria-hidden="true" /> Markdown
        </button>
        <button type="button" className="btn sm ghost" onClick={() => { window.location.hash = '#/kiosk'; }}>Back to kiosk</button>
      </div>
    }>
      <article className="card-sheet">
        <header className="card-sheet-head">
          <div className="stack" style={{ gap: 2 }}>
            <span className="xs muted row" style={{ gap: 6 }}><Logo size={16} />AccessRescue · planning card</span>
            <h2>{county?.county_label}</h2>
            <span className="small text-2">December 2023 · HHS emPOWER and CDC BRFSS</span>
          </div>
          <span className="chip data">Historical data</span>
        </header>

        <div className="grid g4">
          <Stat label="Uses powered equipment" value={int(county?.dependent)} note="Medicare beneficiaries" />
          <Stat label="Medicare base" value={int(county?.medicare)} note="Beneficiaries in the county" />
          <Stat label="Dependency rate" value={pct(county?.dependency_rate, 2)} note="Published rate" />
          <Stat label="Community profile" value={county?.profile ?? 'Not profiled'} note="K-Means group" />
        </div>

        <div className="grid g2">
          <div className="stack">
            <h3>What to say when you call</h3>
            <p>
              “I am calling about a resident in {county?.county_label} who uses electricity-dependent medical equipment.
              They need power for their equipment and a plan for the next 12 hours. {int(county?.dependent)} Medicare beneficiaries
              in this county use powered equipment, which is {pct(county?.dependency_rate, 2)} of the local Medicare population.
              This is a planning estimate, not a current count.”
            </p>
            <h3>Before the next outage</h3>
            <ul>
              <li>Charge every backup battery and test the equipment on battery power.</li>
              <li>Keep this printed card next to the equipment, with the device list.</li>
              <li>Register with the local utility’s medical-baseline or priority-service programme where one exists.</li>
              <li>Tell one neighbour and one family member the plan.</li>
            </ul>
          </div>
          <div className="stack">
            <h3>State context · {county?.state}</h3>
            <p className="small text-2">
              {context ? `${pct(context.any_disability_pct)} of adults report any disability and ${pct(context.cost_barrier_pct)} skipped care because of cost (BRFSS ${2023}, weighted state estimate).` : 'State survey context is not available for this area.'}
            </p>
            <p className="small text-2">State survey estimates are not county estimates. They describe the state, not this county.</p>
            <h3>Where the numbers come from</h3>
            <p className="small text-2">
              HHS emPOWER historical dataset, December 2023 snapshot: Medicare beneficiaries using electricity-dependent equipment.
              County counts can be suppressed; a blank is unknown, not zero. CDC BRFSS 2023 for the state context.
            </p>
            <p className="xs muted">Generated {generated.toISOString().slice(0, 10)} by AccessRescue. Not an official document.</p>
          </div>
        </div>
      </article>
    </Section>
  );
}
