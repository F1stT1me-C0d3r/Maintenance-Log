// Pure functions: given a vehicle, the service rules, logged entries and baselines,
// work out what is due. Nothing here touches the database, so it is easy to test
// and the same logic can run in the browser if needed.

const DAY = 86_400_000;

function toDate(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d) ? null : d;
}

function addMonths(date, months) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

/** Most recent time this rule's service was done on this vehicle, from entries or baselines. */
function lastDone(vehicle, rule, entries, baselines) {
  const candidates = [];
  for (const e of entries) {
    if (e.plate !== vehicle.plate || !Array.isArray(e.items)) continue;
    if (!e.items.some((it) => it.type === rule.name)) continue;
    const date = toDate(e.date) || toDate(e.created_at);
    if (date) candidates.push({ date, mileage: Number.isFinite(Number(e.mileage)) ? Number(e.mileage) : null, source: 'entry' });
  }
  for (const b of baselines) {
    if (b.vehicle_id !== vehicle.id || b.rule_id !== rule.id) continue;
    const date = toDate(b.done_on);
    if (date) candidates.push({ date, mileage: b.done_at_mileage ?? null, source: 'baseline' });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.date - a.date);
  return candidates[0];
}

/**
 * Status for one rule on one vehicle.
 * level: 'ok' | 'soon' | 'overdue' | 'unknown'
 */
function ruleStatus(vehicle, rule, last, now = new Date()) {
  const hasMiles = rule.interval_miles != null;
  const hasMonths = rule.interval_months != null;
  if (!hasMiles && !hasMonths) return { rule: rule.name, level: 'na', detail: 'No interval set' };
  if (!last) return { rule: rule.name, level: 'unknown', detail: 'No record — set a baseline' };

  const out = { rule: rule.name, level: 'ok', lastDate: last.date, lastMileage: last.mileage, source: last.source };
  let worst = 0; // 0 ok, 1 soon, 2 overdue

  if (hasMiles) {
    if (last.mileage != null && vehicle.current_mileage != null) {
      out.dueMileage = last.mileage + rule.interval_miles;
      out.milesLeft = out.dueMileage - vehicle.current_mileage;
      if (out.milesLeft < 0) worst = Math.max(worst, 2);
      else if (out.milesLeft <= (rule.soon_miles ?? 500)) worst = Math.max(worst, 1);
    } else {
      out.milesNote = vehicle.current_mileage == null ? 'No current mileage' : 'Last-done mileage unknown';
    }
  }
  if (hasMonths) {
    out.dueDate = addMonths(last.date, rule.interval_months);
    out.daysLeft = Math.floor((out.dueDate - now) / DAY);
    if (out.daysLeft < 0) worst = Math.max(worst, 2);
    else if (out.daysLeft <= (rule.soon_days ?? 30)) worst = Math.max(worst, 1);
  }
  out.level = ['ok', 'soon', 'overdue'][worst];
  return out;
}

/** Countdown for a part with an install date and a life span in months. */
function ageTimer(installedOn, lifeMonths, now = new Date()) {
  const start = toDate(installedOn);
  if (!start) return { level: 'unknown', detail: 'No install date' };
  const due = addMonths(start, lifeMonths);
  const msLeft = due - now;
  const daysLeft = Math.floor(msLeft / DAY);
  let level = 'ok';
  if (msLeft < 0) level = 'overdue';
  else if (daysLeft <= 90) level = 'soon';
  return { level, installedOn: start, dueAt: due, msLeft, daysLeft, lifeMonths };
}

function computeVehicleStatus(vehicle, rules, entries, baselines, now = new Date()) {
  const services = rules.map((rule) => ruleStatus(vehicle, rule, lastDone(vehicle, rule, entries, baselines), now));
  const tire = ageTimer(vehicle.tire_installed_on, vehicle.tire_life_months ?? 72, now);
  const battery = ageTimer(vehicle.battery_installed_on, vehicle.battery_life_months ?? 48, now);
  const rank = { overdue: 3, soon: 2, unknown: 1, ok: 0, na: 0 };
  const worst = [...services, tire, battery].reduce((w, s) => Math.max(w, rank[s.level] ?? 0), 0);
  return {
    overall: ['ok', 'unknown', 'soon', 'overdue'][worst],
    counts: {
      overdue: services.filter((s) => s.level === 'overdue').length,
      soon: services.filter((s) => s.level === 'soon').length,
      unknown: services.filter((s) => s.level === 'unknown').length,
    },
    tire,
    battery,
    services,
  };
}

module.exports = { computeVehicleStatus, ruleStatus, ageTimer, lastDone, addMonths };
