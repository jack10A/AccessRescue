import { scenarioLabel, useAnnounce, useSim } from '../store.jsx';
import { BUILDING } from '../sim/city.js';
import { clockLabel } from '../sim/hazards.js';
import { RESIDENT } from '../sim/residents.js';
import { LivingCity } from '../components/LivingCity.jsx';
import { useData } from '../data/load.js';
import { Loading } from '../components/ui.jsx';

export const LABELS = {
  any_disability: 'Any disability', multiple: 'Two or more difficulties', hearing: 'Hearing', vision: 'Vision', cognitive: 'Cognitive',
  mobility: 'Mobility', self_care: 'Self-care', independent_living: 'Independent living', cost_barrier: 'Skipped care because of cost',
};
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const scopeLabel = (f, keys = ['state', 'age', 'income']) =>
  keys.filter((k) => f[k] !== 'All').map((k) => f[k]).join(' · ') || 'All states and territories';

// Fetch named exports; render a loading or error card until they arrive.
export function WithData({ names, children }) {
  const { data, error } = useData(...names);
  if (!data) return <Loading error={error} what="historical data" />;
  return children(data);
}

// The shared living city, bound to the simulation store.
export function CityStage({ onResident, compact, children, title }) {
  const sim = useSim();
  const announce = useAnnounce();
  const { d, state } = sim;
  const onBuilding = (id) => {
    const b = BUILDING[id];
    const s = d.buildings[id];
    const parts = [s.powered ? (s.generator ? 'running on a generator' : 'main power on') : 'no power'];
    if (b.elevator) parts.push(s.elevator ? 'elevator working' : 'elevator out of service');
    if (s.onFire) parts.push('fire on an upper floor');
    if (s.flooded) parts.push('ground floor flooded');
    const people = Object.entries(d.residents).filter(([, r]) => r.loc === id).map(([rid]) => RESIDENT[rid].name.split(' ')[0]);
    announce(`${b.name}: ${parts.join(', ')}.${people.length ? ` Residents here: ${people.join(', ')}.` : ''}`);
  };
  const cycleSky = () => sim.setSky({ auto: 'day', day: 'night', night: 'auto' }[state.sky] || 'auto');
  return (
    <div className="scene">
      <LivingCity d={d} sky={state.sky} selected={state.selected} compact={compact} title={title}
        onResident={(id) => { sim.select(id); onResident?.(id); }} onBuilding={onBuilding} onSky={cycleSky} />
      <div className="scene-bar">
        <span className="chip sim scene-tag">Simulation · fictional city</span>
        <span className="chip scene-tag mono">{clockLabel(d.hour)}</span>
        <span className="chip scene-tag">{scenarioLabel(state.hazards)}</span>
        {children}
      </div>
    </div>
  );
}

// Prior-year comparison for 2023; 2022 is the first year in scope.
export function delta(now, before, digits = 1, unit = ' pts') {
  if (now == null || before == null) return null;
  const v = now - before;
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}${unit} vs 2022`;
}
