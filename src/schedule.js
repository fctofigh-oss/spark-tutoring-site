// Saturday session schedule. All wall-clock times are in the configured
// time zone (America/New_York): sessions run 1:00–5:00 PM in 30-minute blocks.
// Sign-ups for a Saturday close 24 hours before it starts (Friday 1 PM) and the
// following Saturday opens the moment a session starts (Saturday 1 PM).

export const SESSION_START = { hour: 13, minute: 0 };
export const SESSION_END = { hour: 17, minute: 0 };
export const BLOCK_MINUTES = 30;
export const CLOSE_HOURS_BEFORE = 24;

export const SLOTS = (() => {
  const out = [];
  for (let m = SESSION_START.hour * 60 + SESSION_START.minute; m < SESSION_END.hour * 60; m += BLOCK_MINUTES) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return out;
})();

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(ms, timeZone) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute, second: +p.second, weekday: WEEKDAYS[p.weekday] };
}

/** UTC instant (ms) for a wall-clock time in a time zone. */
export function zonedToUtc(year, month, day, hour, minute, timeZone) {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += target - asUtc;
  }
  return guess;
}

export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

export function sessionStartMs(dateStr, timeZone) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return zonedToUtc(y, m, d, SESSION_START.hour, SESSION_START.minute, timeZone);
}

export function slotStartMs(dateStr, slot, timeZone) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = slot.split(':').map(Number);
  return zonedToUtc(y, m, d, hh, mm, timeZone);
}

/**
 * The Saturday whose sign-ups are relevant right now: the next Saturday that
 * has not started yet. Between Friday 1 PM and Saturday 1 PM it is "closed".
 */
export function currentWindow(nowMs, timeZone) {
  const p = zonedParts(nowMs, timeZone);
  const today = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  let date = addDays(today, (6 - p.weekday + 7) % 7);
  if (sessionStartMs(date, timeZone) <= nowMs) date = addDays(date, 7);
  const startsAt = sessionStartMs(date, timeZone);
  const closesAt = startsAt - CLOSE_HOURS_BEFORE * 3600 * 1000;
  const [ey, em, ed] = date.split('-').map(Number);
  const endsAt = zonedToUtc(ey, em, ed, SESSION_END.hour, SESSION_END.minute, timeZone);
  return {
    sessionDate: date,
    startsAt,
    endsAt,
    closesAt,
    open: nowMs < closesAt,
    // When this Saturday's session starts, the following Saturday opens.
    nextOpensAt: startsAt,
    nextSessionDate: addDays(date, 7),
  };
}

export function slotLabel(slot) {
  const [h, m] = slot.split(':').map(Number);
  const end = h * 60 + m + BLOCK_MINUTES;
  const fmt = (hh, mm) => `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')}`;
  return { start: fmt(h, m), end: fmt(Math.floor(end / 60), end % 60) };
}
