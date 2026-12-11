// What does it cost to leave people out? Every input below is an explicit assumption, exposed on
// screen, because neither dataset contains costs, transports or device-hours. The output is a
// range for a discussion, not a bill.

export const COSTS = {
  caregiverPerHour: 32,      // paid home-care or volunteer time per hour
  transportPerUrgent: 1200,  // an ambulance or accessible transport episode
  urgentShare: 0.15,         // share of uncovered beneficiaries who need help within the outage
  noBackupShare: 0.5,        // share of uncovered beneficiaries with no charged backup
  hospitalPerUrgent: 1800,   // cost of an avoidable admission that a backup plan could prevent
};

// Uncovered: beneficiaries outside the outreach list. hours: outage length on the clock.
export function costOfExclusion({ uncovered, hours = 12, assumptions = {} } = {}) {
  const a = { ...COSTS, ...assumptions };
  const person = Math.max(0, uncovered || 0);
  const h = Math.max(0, hours || 0);
  const atRisk = person * a.noBackupShare;
  const urgent = atRisk * a.urgentShare;
  const deviceHours = atRisk * h;
  const care = deviceHours * a.caregiverPerHour;
  const transports = urgent;
  const transportCost = transports * a.transportPerUrgent;
  const admissions = urgent * 0.25;
  const hospital = admissions * a.hospitalPerUrgent;
  const central = care + transportCost + hospital;
  return {
    atRisk: Math.round(atRisk), urgent: Math.round(urgent), deviceHours: Math.round(deviceHours),
    care: Math.round(care), transportCost: Math.round(transportCost), admissions: Math.round(admissions),
    hospital: Math.round(hospital), central: Math.round(central),
    low: Math.round(central * 0.6), high: Math.round(central * 1.6),
    assumptions: a,
  };
}

// The same calculation for each strategy at the same team count, so the trade-off has a price tag.
export function compareCosts(plans, total, hours) {
  return plans.map((p) => {
    const uncovered = Math.max(0, total - p.beneficiaries);
    return { mode: p.mode, label: p.label, uncovered, ...costOfExclusion({ uncovered, hours }) };
  });
}

// Battery stock needed to close part of the gap: one spare per share of uncovered beneficiaries.
export function stock({ uncovered, sparePerPerson = 1, unitCost = 240 } = {}) {
  const units = Math.ceil(Math.max(0, uncovered) * Math.max(0, sparePerPerson));
  return { units, cost: units * unitCost };
}
