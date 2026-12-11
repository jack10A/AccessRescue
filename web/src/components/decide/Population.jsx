import { useMemo, useState } from 'react';
import { useFilters } from '../../store.jsx';
import { fmt } from '../../data/stats.js';
import { AGES, INCOMES, PROXY, allocate, cells, samplePeople, summary } from '../../decide/population.js';
import { Bars, ChartFrame, DataTable } from '../charts.jsx';
import { Section, Stat } from '../ui.jsx';
import { CountyPicker, int, pct, useSelectedCounty } from './shared.jsx';

export default function Population({ data }) {
  const { filters } = useFilters();
  const rows = useMemo(() => data.county_december.filter((c) => c.year === 2023), [data.county_december]);
  const [fips, setFips] = useState('08065');
  const [proxy, setProxy] = useState('any_disability');
  const county = useSelectedCounty(rows, fips, filters.state);
  const state = county?.state ?? 'CO';

  const cellRows = useMemo(() => cells(data.survey.rows, 2023, state, proxy), [data.survey, state, proxy]);
  const allocated = useMemo(() => (county ? allocate(county, cellRows) : []), [county, cellRows]);
  const stats = useMemo(() => summary(allocated), [allocated]);
  const people = useMemo(() => (county ? samplePeople(county, cellRows, { n: 12 }) : []), [county, cellRows]);

  const cellColumns = [
    { key: 'age', label: 'Age' }, { key: 'income', label: 'Household income' },
    { key: 'people', label: 'Adults in cell (weighted)', num: true, format: fmt.int },
    { key: 'rate', label: `${PROXY[proxy]} rate`, num: true, format: fmt.pct1 },
    { key: 'expected', label: 'Expected beneficiaries', num: true, format: fmt.int },
  ];
  const sampleColumns = [
    { key: 'cell', label: 'Age · income' },
    { key: 'likely_disability', label: 'Likely difficulty', format: (v) => (v ? 'Yes' : 'No') },
    { key: 'cost_barrier', label: 'Cost barrier', format: (v) => (v ? 'Yes' : 'No') },
  ];

  return (
    <>
      <Section title="A population, not ten characters" intro="The city simulation uses ten fictional residents. This builds a synthetic county population instead: real age and income cells, real disability rates, calibrated to the county's published count. It is a planning model, not a register of real people.">
        <div className="grid g2" style={{ alignItems: 'end' }}>
          <CountyPicker counties={rows} value={county?.county_fips} onChange={setFips} state={filters.state}
            note="Uses the county's own state for survey cells, because BRFSS is state-level." />
          <label className="field">Allocate beneficiaries by
            <select value={proxy} onChange={(e) => setProxy(e.target.value)}>
              {Object.entries(PROXY).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
        </div>

        <div className="grid g4">
          <Stat label={county?.county_label ?? 'County'} value={int(county?.dependent ?? 0)} note="Published beneficiaries, December 2023" />
          <Stat label="65 and older" value={pct(stats.olderShare)} note="Share of the synthetic population" />
          <Stat label="Under $25k" value={pct(stats.lowIncomeShare)} note="Share of the synthetic population" />
          <Stat label="Synthetic sample" value={people.length} note="Deterministic, same every visit" />
        </div>

        <div className="card stack">
          <p className="chart-finding">
            {county ? `In ${county.county_label}, ${int(county.dependent)} beneficiaries are spread across ${allocated.length} age and income cells. ${pct(stats.lowIncomeShare)} fall under $25k and ${pct(stats.olderShare)} are 65 or older.` : 'Choose a county.'}
          </p>
          <p className="small text-2">
            Calibration: the expected counts in the table add up to the county's published total. The split between cells uses each cell's disability rate, because emPOWER does not publish age or income. That is an assumption, and the selector above lets you change which difficulty is used.
          </p>
        </div>

        <div className="grid g2">
          <ChartFrame
            title="Beneficiaries by age"
            finding={stats.byAge.length ? `${stats.byAge[0].age} holds ${pct(stats.byAge[0].share)} of the synthetic beneficiaries.` : ''}
            source="CDC BRFSS weighted age cells; HHS emPOWER county total"
            period="2023"
            rows={stats.byAge} columns={[{ key: 'age', label: 'Age' }, { key: 'expected', label: 'Beneficiaries', num: true, format: fmt.int }, { key: 'share', label: 'Share', num: true, format: fmt.pct1 }]}
            explain="Each bar is the number of the county's published beneficiaries expected in that age group, if beneficiaries follow the disability pattern of the state's survey cells."
          >
            <Bars rows={stats.byAge} x="age" y="expected" label="Beneficiaries" format={fmt.int} />
          </ChartFrame>
          <ChartFrame
            title="Beneficiaries by household income"
            finding={stats.byIncome.length ? `${pct(stats.lowIncomeShare)} of synthetic beneficiaries are under $25k, which matters for cost barriers and for who can afford a backup battery.` : ''}
            source="CDC BRFSS weighted income cells; HHS emPOWER county total"
            period="2023"
            rows={stats.byIncome} columns={[{ key: 'income', label: 'Income' }, { key: 'expected', label: 'Beneficiaries', num: true, format: fmt.int }, { key: 'share', label: 'Share', num: true, format: fmt.pct1 }]}
          >
            <Bars rows={stats.byIncome} x="income" y="expected" label="Beneficiaries" format={fmt.int} />
          </ChartFrame>
        </div>

        <div className="grid g2">
          <ChartFrame
            title="The cells behind the population"
            finding={`All ${allocated.length} cells come from published BRFSS estimates for ${state}. No cell is invented.`}
            source="CDC BRFSS, weighted" period="2023" rows={allocated} columns={cellColumns}
          >
            <DataTable rows={allocated} columns={cellColumns} max={16} />
          </ChartFrame>
          <ChartFrame
            title="Twelve synthetic beneficiaries"
            finding="The same county and the same seed always produce the same twelve people, so a demo can be repeated exactly."
            source="Synthetic sample" period="Deterministic"
            rows={people} columns={sampleColumns}
            explain="These are not records of real people. They are draws from the allocated cells, shown so the population can be inspected. The power-dependence flag is true for everyone here because the sample is drawn from the county's published beneficiary total."
          >
            <DataTable rows={people} columns={sampleColumns} max={12} />
          </ChartFrame>
        </div>

        <div className="card stack">
          <h3 className="chart-title">What this does and does not solve</h3>
          <p className="small text-2">
            It does not turn a state survey into a county measurement. It does give the project a population that is internally consistent with the published margins, which is enough to ask questions like “how many of these people are older, low-income or likely to have a mobility difficulty?”
          </p>
          <p className="small text-2">
            The synthetic people are useful for discussion and for testing how a plan distributes help. They must never be presented as residents, patients or a count of real individuals.
          </p>
        </div>
      </Section>
    </>
  );
}
