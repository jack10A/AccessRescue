import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Printer, WifiOff } from 'lucide-react';
import { useData } from '../data/load.js';
import { useOnline } from '../services/online.js';
import { Loading, Section, Stat } from '../components/ui.jsx';
import { int, pct } from '../components/decide/shared.jsx';

export default function Kiosk({ go }) {
  const { data, error } = useData('county_december');
  const online = useOnline();
  const [fips, setFips] = useState('08065');
  const [step, setStep] = useState(null);
  const counties = useMemo(() => {
    if (!data) return [];
    const rows = data.county_december.filter((c) => c.year === 2023 && c.dependent != null);
    return [...rows].sort((a, b) => a.county_label.localeCompare(b.county_label));
  }, [data]);
  const county = counties.find((c) => c.county_fips === fips) || counties.find((c) => c.county_label === 'Lake, CO') || counties[0];

  if (!data) return <Loading error={error} what="the saved county data" />;

  const script = county
    ? `I am calling about a resident in ${county.county_label} who uses electricity-dependent medical equipment. They need power for their equipment and a plan for the next 12 hours. ${int(county.dependent)} Medicare beneficiaries in this county use powered equipment, which is ${pct(county.dependency_rate, 2)} of the local Medicare population. This is a planning estimate from published historical data, not a current count.`
    : '';

  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className={`chip ${online ? 'data' : 'sim'}`}>
          {online ? 'Online' : 'Offline — using saved data'} {!online && <WifiOff size={14} strokeWidth={1.5} aria-hidden="true" />}
        </span>
      </div>

      <Section title="Start here" intro="A large-target mode for a shelter tablet. It uses only saved data, so it keeps working when the connection does not. It contacts no emergency service and sends nothing.">
        <div className="kiosk">
          <label className="field kiosk-field">Which county are you in?
            <select value={county?.county_fips ?? ''} onChange={(e) => { setFips(e.target.value); setStep(null); }}>
              {counties.map((c) => <option key={c.county_fips} value={c.county_fips}>{c.county_label}</option>)}
            </select>
          </label>

          {county && (
            <div className="kiosk-numbers" aria-live="polite">
              <Stat label="County" value={county.county_label} note="HHS emPOWER, December 2023" />
              <Stat label="People using powered equipment" value={int(county.dependent)} note={`${pct(county.dependency_rate, 2)} of local Medicare beneficiaries`} />
            </div>
          )}

          <div className="kiosk-grid">
            <button type="button" className="big-btn" aria-expanded={step === 'script'} onClick={() => setStep(step === 'script' ? null : 'script')}>
              <AlertTriangle size={22} strokeWidth={1.5} aria-hidden="true" />
              What do I tell the dispatcher?
            </button>
            <button type="button" className="big-btn" onClick={() => window.print()}>
              <Printer size={22} strokeWidth={1.5} aria-hidden="true" />
              Print this page
            </button>
            <button type="button" className="big-btn" onClick={() => { window.location.hash = `#/card?fips=${county?.county_fips ?? ''}`; }}>
              County card <ArrowRight size={20} strokeWidth={1.5} aria-hidden="true" />
            </button>
            <button type="button" className="big-btn" onClick={() => go?.('preparedness', 'challenges')}>
              Practise a plan <ArrowRight size={20} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          {step === 'script' && (
            <div className="kiosk-script" role="region" aria-label="What to say">
              <h3>Say this</h3>
              <p>{script}</p>
              <h3>Then</h3>
              <ol>
                <li>Say whether the person has oxygen, a ventilator, home dialysis or another device.</li>
                <li>Say how long their battery lasts, and whether they have a spare.</li>
                <li>Say whether they can leave the building without an elevator.</li>
                <li>Give the address and the best phone number, and ask when help will arrive.</li>
              </ol>
              <p className="small text-2">This text is a template. Change it to what the local emergency plan asks for.</p>
            </div>
          )}

          <div className="card stack" style={{ marginTop: 16 }}>
            <h3 className="chart-title">If the power goes out now</h3>
            <ol className="small" style={{ paddingLeft: 20 }}>
              <li>Check the equipment is running on battery and note the time.</li>
              <li>Move to the coolest or warmest safe room, whichever the weather needs.</li>
              <li>Tell one neighbour and one family member where you are.</li>
              <li>Keep the phone charged and the printed card in the same place as the equipment.</li>
            </ol>
            <p className="xs muted">Planning aid only. For a real emergency, use the official service for your area; this page dials nothing and sends nothing.</p>
          </div>
        </div>
      </Section>
    </>
  );
}
