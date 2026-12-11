// Who runs out first? HHS emPOWER publishes a monthly total of beneficiaries using
// electricity-dependent equipment but no device-type split, so the mix below is an explicit
// assumption set you can edit on screen. It is not a measured device census and not a prediction.

export const DEVICES = [
  { id: 'oxygen', label: 'Oxygen concentrator', share: 0.40, hours: 4, note: 'Portable oxygen batteries commonly last a few hours; many people keep one spare.' },
  { id: 'ventilator', label: 'Ventilator', share: 0.10, hours: 6, note: 'Internal batteries commonly last several hours and depend on settings.' },
  { id: 'dialysis', label: 'Home dialysis', share: 0.15, hours: 0, note: 'Treatment cannot wait: an outage interrupts the session or the stored supply.' },
  { id: 'infusion', label: 'Infusion pump', share: 0.10, hours: 5, note: 'Pump batteries vary widely; a missed infusion can become urgent within hours.' },
  { id: 'other', label: 'Other powered equipment', share: 0.25, hours: 8, note: 'Hospital beds, suction, monitoring and cooling or heating equipment.' },
];

export const ASSUMPTIONS = {
  spareRate: 0.15,     // share of beneficiaries with a charged spare battery or backup plan
  outageHour: 18,      // 18 on the 72-hour clock is 02:00, a common worst case for an outage
  horizon: 24,         // hours of outage to chart
};

export function normaliseMix(devices) {
  const total = devices.reduce((s, d) => s + Math.max(0, d.share || 0), 0);
  if (!total) return devices.map((d) => ({ ...d, share: 1 / devices.length }));
  return devices.map((d) => ({ ...d, share: Math.max(0, d.share || 0) / total }));
}

// Cumulative beneficiaries whose equipment fails, hour by hour.
export function survival(dependent, devices = DEVICES, opts = {}) {
  const { spareRate, outageHour, horizon } = { ...ASSUMPTIONS, ...opts };
  const mix = normaliseMix(devices);
  const byDevice = mix.map((d) => {
    const people = Math.max(0, Math.round(dependent * d.share));
    const withSpare = Math.round(people * spareRate);
    // Hours after the grid fails, so the curve starts at zero rather than at the clock hour.
    return { ...d, people, withSpare, atRisk: people - withSpare, failAt: d.hours };
  });
  const rows = [];
  let cumulative = 0;
  for (let h = 0; h <= horizon; h += 1) {
    const failing = byDevice.filter((d) => d.atRisk > 0 && Math.ceil(d.failAt) === h);
    const now = failing.reduce((s, d) => s + d.atRisk, 0);
    cumulative += now;
    rows.push({ hour: h, failing: now, cumulative, share: dependent ? (100 * cumulative) / dependent : 0 });
  }
  const hardest = [...byDevice].filter((d) => d.atRisk > 0).sort((a, b) => b.atRisk - a.atRisk)[0] || null;
  const first = byDevice.filter((d) => d.people > 0).sort((a, b) => a.failAt - b.failAt)[0] || null;
  return {
    rows, byDevice, total: dependent, atRisk: byDevice.reduce((s, d) => s + d.atRisk, 0),
    first, firstAt: first ? first.failAt : null, hardest, outageHour,
    coveredBySpare: byDevice.reduce((s, d) => s + d.withSpare, 0),
  };
}

export function fmtHour(h) {
  if (h === null || h === undefined) return '—';
  const start = 8;                       // hour 0 of the simulation is 08:00
  const clock = (start + h + 24) % 24;
  const d = Math.floor((start + h) / 24) + 1;
  return `Day ${d}, ${String(Math.floor(clock)).padStart(2, '0')}:${String(Math.round((clock % 1) * 60)).padStart(2, '0')}`;
}
