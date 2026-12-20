/**
 * Business-time calculations shared by reminders, auto-close and response SLAs.
 * Schedule format: { timezone, days: [0..6], start: "09:00", end: "18:00" }.
 * Day numbers follow JavaScript (Sunday = 0). DST is handled through Intl.
 */
function localParts(timestamp, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(timestamp));
  return Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));
}

function zonedToUtc({ year, month, day, hour, minute }, timeZone) {
  const target = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = localParts(guess, timeZone);
    const represented = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guess += target - represented;
  }
  return guess;
}

function parseClock(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new TypeError(`Invalid business-hours time: ${value}`);
  }
  const [hour, minute] = value.split(':').map(Number);
  return { hour, minute };
}

function businessMinutesBetween(startAt, endAt, schedule) {
  const start = Number(startAt);
  const end = Number(endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  if (!schedule || schedule.enabled === false) return (end - start) / 60000;

  const timeZone = schedule.timezone || 'America/Santiago';
  const days = Array.isArray(schedule.days) ? schedule.days : [1, 2, 3, 4, 5];
  const opening = parseClock(schedule.start || '09:00');
  const closing = parseClock(schedule.end || '18:00');
  const result = new Intl.DateTimeFormat('en-US', { timeZone }); // validates zone
  void result;

  let total = 0;
  const first = localParts(start, timeZone);
  let cursor = Date.UTC(first.year, first.month - 1, first.day);
  const last = localParts(end, timeZone);
  const lastDay = Date.UTC(last.year, last.month - 1, last.day);
  // One iteration per local calendar day, not per minute.
  while (cursor <= lastDay) {
    const d = new Date(cursor);
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    if (days.includes(d.getUTCDay())) {
      const opens = zonedToUtc({ year, month, day, ...opening }, timeZone);
      const closes = zonedToUtc({ year, month, day, ...closing }, timeZone);
      const overlapStart = Math.max(start, opens);
      const overlapEnd = Math.min(end, closes);
      if (overlapEnd > overlapStart) total += (overlapEnd - overlapStart) / 60000;
    }
    cursor += 86400000;
  }
  return total;
}

module.exports = { businessMinutesBetween };
