// The fictional neighbourhood every simulated view shares: buildings, districts and a small road graph.
// It is an illustration for training and discussion. Nothing here is a real place or a verified route.

export const DISTRICTS = {
  north: 'North district',
  center: 'Center district',
  river: 'River district',
  hill: 'Hill district',
};

// x/w: position in the side-view skyline (viewBox 1200 wide). node: where the building meets the road map.
export const BUILDINGS = [
  { id: 'hospital', name: 'Northgate General Hospital', short: 'Hospital', district: 'north', kind: 'hospital', floors: 6, elevator: true,
    backup: true, x: 70, w: 150, h: 230, node: 'n3', note: 'Emergency department, inpatient wards and a configured backup generator.' },
  { id: 'maple', name: 'Maple Court', short: 'Maple Court', district: 'north', kind: 'home', floors: 3, elevator: false,
    x: 240, w: 110, h: 150, node: 'n2', note: 'Three-storey walk-up with no elevator. Ground-floor flats have a step-free entrance.' },
  { id: 'tower', name: 'Harbor Tower apartments', short: 'Harbor Tower', district: 'center', kind: 'home', floors: 8, elevator: true,
    x: 370, w: 120, h: 290, node: 'c2', note: 'Eight-storey block with two elevators and two stairwells.' },
  { id: 'pharmacy', name: 'Corner pharmacy', short: 'Pharmacy', district: 'center', kind: 'pharmacy', floors: 1, elevator: false,
    x: 505, w: 80, h: 80, node: 'c3', note: 'Step-free entrance. Keeps a short list of residents who use home delivery.' },
  { id: 'library', name: 'Public library charging hub', short: 'Library hub', district: 'center', kind: 'charging', floors: 2, elevator: true,
    backup: true, x: 600, w: 110, h: 120, node: 'c3', note: 'Solar battery bank and outlets for medical devices and phones (simulated).' },
  { id: 'transit', name: 'Accessible transit hub', short: 'Transit hub', district: 'center', kind: 'transit', floors: 1, elevator: false,
    x: 725, w: 95, h: 70, node: 'c2', note: 'Low-floor buses and paratransit pick-up. Rescue headquarters stages vehicles here.' },
  { id: 'riverside', name: 'Riverside apartments', short: 'Riverside', district: 'river', kind: 'home', floors: 4, elevator: true,
    low: true, x: 835, w: 130, h: 180, node: 's2', note: 'Four storeys on low ground beside the river. One elevator.' },
  { id: 'brookside', name: 'Brookside homes', short: 'Brookside', district: 'hill', kind: 'home', floors: 1, elevator: false,
    x: 980, w: 95, h: 95, node: 's4', note: 'Single-storey homes, most with ramps.' },
  { id: 'shelter', name: 'Lincoln Community Center', short: 'Shelter', district: 'hill', kind: 'shelter', floors: 2, elevator: true,
    backup: true, x: 1090, w: 100, h: 130, node: 'c4', note: 'Accessible shelter and cooling centre with a quiet room, backup power and accessible toilets.' },
];
export const BUILDING = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));

// Top-down map (viewBox 1000 x 600). Coordinates are schematic.
export const NODES = {
  n1: [110, 110], n2: [380, 110], n3: [660, 110], n4: [900, 110],
  c1: [110, 300], c2: [380, 300], c3: [660, 300], c4: [900, 300],
  s1: [110, 480], s2: [380, 480], s3: [660, 480], s4: [900, 480],
};
export const NODE_NAMES = {
  n1: 'Pine Road west', n2: 'Maple Court corner', n3: 'Hospital entrance', n4: 'Ridge Road north',
  c1: 'Market Street west', c2: 'Harbor Tower / transit hub', c3: 'Library and pharmacy', c4: 'Lincoln Community Center',
  s1: 'River Road west', s2: 'Riverside apartments', s3: 'River Road bridge', s4: 'Brookside homes',
};

// low: floods first; steep: closed for vehicles and wheelchairs in snow, and never wheelchair-friendly; stairs: pedestrian steps.
export const EDGES = [
  { id: 'n1-n2', a: 'n1', b: 'n2', name: 'Pine Road' },
  { id: 'n2-n3', a: 'n2', b: 'n3', name: 'Pine Road east' },
  { id: 'n3-n4', a: 'n3', b: 'n4', name: 'Ridge Road', steep: true },
  { id: 'c1-c2', a: 'c1', b: 'c2', name: 'Market Street' },
  { id: 'c2-c3', a: 'c2', b: 'c3', name: 'Market Street east' },
  { id: 'c3-c4', a: 'c3', b: 'c4', name: 'Hill Road', steep: true },
  { id: 's1-s2', a: 's1', b: 's2', name: 'River Road', low: 0.35 },
  { id: 's2-s3', a: 's2', b: 's3', name: 'River Road central', low: 0.5 },
  { id: 's3-s4', a: 's3', b: 's4', name: 'River Road east', low: 0.7 },
  { id: 'n1-c1', a: 'n1', b: 'c1', name: 'West Avenue north' },
  { id: 'c1-s1', a: 'c1', b: 's1', name: 'West Avenue south', low: 0.8 },
  { id: 'n2-c2', a: 'n2', b: 'c2', name: 'Harbor Lane' },
  { id: 'c2-s2', a: 'c2', b: 's2', name: 'Harbor Lane south', low: 0.6 },
  { id: 'n3-c3', a: 'n3', b: 'c3', name: 'Hospital Hill steps', stairs: true },
  { id: 'c3-s3', a: 'c3', b: 's3', name: 'Bridge Street' },
  { id: 'n4-c4', a: 'n4', b: 'c4', name: 'Ridge Road south' },
  { id: 'c4-s4', a: 'c4', b: 's4', name: 'Brook Lane ramp path' },
  { id: 'c2-n3', a: 'c2', b: 'n3', name: 'Hospital Drive (step-free)', curve: true },
];

export const DEPOT = 'c2';   // rescue headquarters stages at the transit hub

export const DESTINATIONS = {
  shelter: { label: 'Accessible shelter', node: 'c4', building: 'shelter' },
  hospital: { label: 'Hospital', node: 'n3', building: 'hospital' },
  charging: { label: 'Charging hub', node: 'c3', building: 'library' },
  transit: { label: 'Accessible transit hub', node: 'c2', building: 'transit' },
};

export function edgeLength(e) {
  const [x1, y1] = NODES[e.a];
  const [x2, y2] = NODES[e.b];
  return Math.hypot(x2 - x1, y2 - y1) * (e.curve ? 1.25 : 1);
}

export function edgeMid(e) {
  const [x1, y1] = NODES[e.a];
  const [x2, y2] = NODES[e.b];
  return [(x1 + x2) / 2, (y1 + y2) / 2];
}
