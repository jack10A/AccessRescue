import { Tabs } from '../components/ui.jsx';
import { WithData } from './common.jsx';
import Coverage from '../components/decide/Coverage.jsx';
import BlindSpots from '../components/decide/BlindSpots.jsx';
import TimeToHarm from '../components/decide/TimeToHarm.jsx';
import Disagreement from '../components/decide/Disagreement.jsx';
import Exclusion from '../components/decide/Exclusion.jsx';
import Population from '../components/decide/Population.jsx';

const TABS = [
  { id: 'coverage', label: 'Coverage decision' },
  { id: 'blind', label: 'Blind spots' },
  { id: 'clock', label: 'Time to harm' },
  { id: 'stories', label: 'Two stories' },
  { id: 'cost', label: 'Cost of exclusion' },
  { id: 'people', label: 'Synthetic residents' },
];

export default function DecisionLab({ go, params }) {
  const tab = TABS.some((t) => t.id === params.tab) ? params.tab : 'coverage';
  return (
    <>
      <Tabs label="Decision lab sections" tabs={TABS} value={tab} onChange={(id) => go('decision', id)} />
      <WithData names={['county_december', 'county_month_2022', 'county_month_2023', 'survey', 'power_state']}>
        {(data) => (
          <>
            {tab === 'coverage' && <Coverage data={data} />}
            {tab === 'blind' && <BlindSpots data={data} />}
            {tab === 'clock' && <TimeToHarm data={data} />}
            {tab === 'stories' && <Disagreement data={data} />}
            {tab === 'cost' && <Exclusion data={data} />}
            {tab === 'people' && <Population data={data} />}
          </>
        )}
      </WithData>
    </>
  );
}
