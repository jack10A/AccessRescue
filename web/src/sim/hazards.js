// Educational hazard progressions. Every onset, curve and link below is illustrative: chosen to show how an
// emergency can unfold for training and discussion, not a validated model or a prediction of any real event.

export const HORIZON = 72;      // simulated hours on the timeline
export const START_CLOCK = 8;   // hour 0 is 08:00 on day 1

export const HAZARDS = {
  outage: {
    name: 'Power outage', short: 'Outage', icon: 'bolt', color: 'var(--amber)',
    summary: 'The main electricity supply fails across the city and stays off until crews restore it.',
    events: [
      [0, 'Normal morning. All districts on the main supply.'],
      [2, 'Main supply fails in every district (simulated).'],
      [4, 'Mobile phone sites switch to their own batteries.'],
      [8, 'Home medical-device batteries begin to run low.'],
      [12, 'Utility schedules staged restoration (simulated).'],
      [24, 'Food and medicine needing refrigeration become a concern.'],
    ],
    grid: [{ district: 'all', from: 2, to: Infinity }],
  },
  fire: {
    name: 'Structural fire', short: 'Fire', icon: 'flame', color: 'var(--coral)',
    summary: 'A fire at Harbor Tower: elevators are recalled, stairwells are the main exit and nearby streets close.',
    events: [
      [1, 'Fire alarm at Harbor Tower. Elevators return to the ground floor.'],
      [2, 'Smoke on upper floors. Market Street east closes around the building.'],
      [6, 'Fire contained. Harbor Tower stays closed while it is inspected.'],
      [12, 'Market Street east reopens.'],
    ],
    zone: { center: [520, 240], radius: () => 95, from: 1, to: 12 },
    building: { id: 'tower', from: 1, to: 24 },
    grid: [],
  },
  flood: {
    name: 'Flood', short: 'Flood', icon: 'water', color: 'var(--flood)',
    summary: 'Heavy rain raises the river. Low roads close first, then Riverside and its substation take on water.',
    events: [
      [0, 'Heavy rain warning.'],
      [6, 'River rising. Low sections of River Road start to flood.'],
      [14, 'West Avenue south and Harbor Lane south under water.'],
      [20, 'River district substation floods: River district loses power.'],
      [36, 'Water peaks.'],
      [54, 'Water receding. Roads reopen after inspection.'],
    ],
    grid: [{ district: 'river', from: 20, to: 54 }],
  },
  wildfire: {
    name: 'Wildfire', short: 'Wildfire', icon: 'tree', color: 'var(--coral)',
    summary: 'A wildfire to the west spreads smoke over the city and forces a precautionary power shutoff in the north.',
    events: [
      [0, 'Red-flag fire weather warning.'],
      [4, 'Wildfire reported west of the city.'],
      [10, 'Smoke reduces air quality citywide.'],
      [16, 'Precautionary power shutoff in the North district (simulated).'],
      [30, 'Evacuation warning for western streets.'],
      [48, 'Fire line holds. Shutoff lifted later in the day.'],
    ],
    zone: { center: [-60, 260], radius: (h) => Math.max(0, Math.min(330, (h - 4) * 9)), from: 4, to: HORIZON },
    grid: [{ district: 'north', from: 16, to: 52 }],
  },
  winter: {
    name: 'Winter storm', short: 'Winter', icon: 'snow', color: 'var(--snow)',
    summary: 'Snow and ice close steep roads, slow every vehicle and bring down power lines.',
    events: [
      [0, 'Snow begins.'],
      [8, 'Steep roads closed to vehicles and wheelchairs.'],
      [10, 'Ice on power lines: outages in every district.'],
      [20, 'Homes without heat fall below safe indoor temperatures (simulated).'],
      [40, 'Snow stops. Main roads being cleared.'],
      [60, 'Power restored in stages (simulated).'],
    ],
    grid: [{ district: 'all', from: 10, to: 60 }],
  },
  heat: {
    name: 'Heatwave', short: 'Heat', icon: 'sun', color: 'var(--amber)',
    summary: 'Days of extreme heat strain the grid and make cooling and medication storage urgent.',
    events: [
      [0, 'Heat advisory issued.'],
      [6, 'Afternoon peak: 41 °C (simulated).'],
      [26, 'Second day of extreme heat. Cooling centre open at Lincoln Community Center.'],
      [30, 'Grid strain: rolling outages in every district.'],
      [38, 'Rolling outages end.'],
    ],
    grid: [{ district: 'all', from: 30, to: 38 }],
  },
};
export const HAZARD_IDS = Object.keys(HAZARDS);

// Illustrative relationships for the network view. kind: how the link is supported.
export const LINKS = [
  { from: 'winter', to: 'grid', text: 'Ice and wind bring down power lines' },
  { from: 'heat', to: 'grid', text: 'Peak cooling demand strains the grid' },
  { from: 'wildfire', to: 'grid', text: 'Precautionary power shutoffs' },
  { from: 'flood', to: 'grid', text: 'Substations take on water' },
  { from: 'outage', to: 'grid', text: 'Supply failure' },
  { from: 'grid', to: 'devices', text: 'Home medical equipment runs on battery only' },
  { from: 'grid', to: 'elevators', text: 'Elevators stop' },
  { from: 'grid', to: 'comms', text: 'Phones, internet and TV alerts depend on power' },
  { from: 'devices', to: 'backup', text: 'Backup power and charging needed' },
  { from: 'elevators', to: 'evac', text: 'Step-free exit needs assisted evacuation' },
  { from: 'flood', to: 'roads', text: 'Low roads close' },
  { from: 'winter', to: 'roads', text: 'Steep roads close, travel slows' },
  { from: 'wildfire', to: 'roads', text: 'Roads in the hazard zone close' },
  { from: 'fire', to: 'elevators', text: 'Elevators recalled during a fire' },
  { from: 'roads', to: 'evac', text: 'Accessible transport takes longer routes' },
  { from: 'heat', to: 'health', text: 'Heat illness and medicine storage' },
  { from: 'wildfire', to: 'health', text: 'Smoke affects breathing' },
  { from: 'roads', to: 'health', text: 'Care visits and pharmacy deliveries delayed' },
  { from: 'comms', to: 'alerts', text: 'Alerts must reach people in several formats' },
];
export const EFFECT_NODES = {
  grid: 'Electricity disruption', devices: 'Medical equipment continuity', elevators: 'Elevator outage',
  comms: 'Communication disruption', backup: 'Backup power planning', evac: 'Accessible evacuation',
  roads: 'Transport disruption', health: 'Healthcare disruption', alerts: 'Multichannel alerts',
};

export function clockLabel(hour) {
  const total = START_CLOCK + hour;
  const day = Math.floor(total / 24) + 1;
  const h = Math.floor(total % 24);
  const m = Math.floor((hour % 1) * 60);
  return `Day ${day}, ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function isNight(hour, sky = 'auto') {
  if (sky === 'day') return false;
  if (sky === 'night') return true;
  const h = (START_CLOCK + hour) % 24;
  return h < 6 || h >= 19;
}

export function floodDepth(hour) {
  // Rises to a peak at hour 36, holds, then recedes from hour 54. 0..1.
  if (hour < 4) return 0;
  if (hour < 36) return Math.min(1, (hour - 4) / 32);
  if (hour < 54) return 1;
  return Math.max(0, 1 - (hour - 54) / 18);
}

export function temperature(hazards, hour) {
  const h = (START_CLOCK + hour) % 24;
  const daily = Math.sin(((h - 9) / 24) * 2 * Math.PI);   // peak mid-afternoon
  if (hazards.includes('heat')) return Math.round(33 + 8 * Math.max(0, daily) + (hour > 24 && hour < 48 ? 2 : 0));
  if (hazards.includes('winter')) return Math.round(-6 + 3 * daily - (hour > 20 && hour < 40 ? 3 : 0));
  return Math.round(18 + 6 * daily);
}
