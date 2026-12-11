// Simulated support resources. Counts, travel and service times are illustrative training values, not real
// capacity. Assigning one in the simulation does not contact any service and does not guarantee anyone's safety.

export const NEEDS = {
  power: { label: 'Backup power', text: 'Power for a device before its battery runs out' },
  medical: { label: 'Medical continuity', text: 'Equipment battery critically low: medical check' },
  stairs: { label: 'Step-free exit', text: 'Elevator out: assisted step-free evacuation' },
  evacuation: { label: 'Accessible evacuation', text: 'Home is in a hazard area: accessible transport out' },
  comms: { label: 'Accessible alert', text: 'Warning in the resident’s preferred format' },
  care: { label: 'Personal care', text: 'Continuity of daily personal care' },
  supplies: { label: 'Supplies and medicine', text: 'Food, water or medicine delivery' },
  welfare: { label: 'Welfare check', text: 'Lives alone: check in by visit or call' },
  cooling: { label: 'Cooling and shelter', text: 'Accessible cooling centre or shelter place' },
  quiet: { label: 'Quiet shelter space', text: 'Shelter place with a low-sensory room' },
};

// serves: needs it can meet. travel: true when a unit has to drive there. service: hours the unit stays busy
// after arrival (Infinity = stays with the resident). relocate: moves the resident to that destination.
export const RESOURCES = {
  vehicle: { label: 'Accessible rescue vehicle', short: 'Rescue vehicle', icon: 'van', count: 2, serves: ['stairs', 'evacuation'], travel: true, service: 2, relocate: 'shelter' },
  ambulance: { label: 'Ambulance', short: 'Ambulance', icon: 'ambulance', count: 1, serves: ['medical'], travel: true, service: 3, relocate: 'hospital' },
  generator: { label: 'Backup generator', short: 'Generator', icon: 'generator', count: 2, serves: ['power'], travel: true, service: Infinity, building: true },
  charger: { label: 'Portable charging station', short: 'Charger', icon: 'battery', count: 3, serves: ['power'], travel: true, service: Infinity },
  medteam: { label: 'Medical support team', short: 'Medical team', icon: 'medic', count: 1, serves: ['medical', 'care'], travel: true, service: 3 },
  carer: { label: 'Personal care assistant', short: 'Care assistant', icon: 'care', count: 2, serves: ['care'], travel: true, service: 4 },
  volunteer: { label: 'Community volunteer', short: 'Volunteer', icon: 'hand', count: 3, serves: ['supplies', 'welfare'], travel: true, service: 2 },
  comms: { label: 'Accessible communication device', short: 'Comms device', icon: 'phone', count: 3, serves: ['comms'], travel: true, service: Infinity },
  supplies: { label: 'Emergency supplies kit', short: 'Supplies', icon: 'box', count: 3, serves: ['supplies'], travel: true, service: Infinity },
  shelter: { label: 'Accessible shelter place', short: 'Shelter place', icon: 'home', count: 6, serves: ['cooling', 'quiet', 'evacuation'], travel: false, service: Infinity, relocate: 'shelter' },
  welfare: { label: 'Welfare check team', short: 'Welfare team', icon: 'check', count: 2, serves: ['welfare', 'comms'], travel: true, service: 1 },
};
export const RESOURCE_IDS = Object.keys(RESOURCES);

// Why a resource does not fit, in plain words, for the feedback message.
export function mismatchReason(resourceId, openNeeds, residentName) {
  const r = RESOURCES[resourceId];
  if (!openNeeds.length) return `${residentName} has no open request in the simulation right now.`;
  const wanted = openNeeds.map((n) => NEEDS[n].label.toLowerCase()).join(', ');
  const fits = [...new Set(openNeeds.flatMap((n) => RESOURCE_IDS.filter((id) => RESOURCES[id].serves.includes(n))))]
    .map((id) => RESOURCES[id].short.toLowerCase());
  return `A ${r.short.toLowerCase()} provides ${r.serves.map((n) => NEEDS[n].label.toLowerCase()).join(' or ')}, but ${residentName}'s open request is for ${wanted}. ` +
    (fits.length ? `Try: ${fits.join(', ')}.` : '');
}
