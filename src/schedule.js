// Saturday session schedule. All wall-clock times are in the configured
// time zone (America/New_York): sessions run 1:00–5:00 PM in 30-minute blocks.
// Sign-ups run for the upcoming Saturday until it ends at 5 PM, and then the
// whole site moves on to the following Saturday.

export const SESSION_START = { hour: 13, minute: 0 };
export const SESSION_END = { hour: 17, minute: 0 };
export const BLOCK_MINUTES = 30;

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

export const TIME_ZONE = 'America/New_York';

// Weeks off that are known ahead of time. A day's own setting in the dashboard
// ("Close this Saturday" / "Open this Saturday") always wins over this list.
export const OFF_DATES = ['2026-12-26', '2027-01-02'];

/** Is this day closed? `flag` is the dashboard's setting for it, if one was saved. */
export const isClosedDay = (date, flag, mainDay = 6) =>
  (typeof flag === 'boolean' ? flag : weekdayOf(date) !== mainDay || OFF_DATES.includes(date));

export const weekdayOf = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();

export function sessionEndMs(dateStr, timeZone = TIME_ZONE) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return zonedToUtc(y, m, d, SESSION_END.hour, SESSION_END.minute, timeZone);
}

/** Today's date in the program's time zone, as YYYY-MM-DD. */
export function todayYMD(nowMs = Date.now(), timeZone = TIME_ZONE) {
  const p = zonedParts(nowMs, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** The next Saturday (6) or Sunday (0). It moves on a week when that day's tutoring ends at 5 PM. */
export function upcomingDay(weekday = 6, nowMs = Date.now(), timeZone = TIME_ZONE) {
  const today = todayYMD(nowMs, timeZone);
  const date = addDays(today, (weekday - weekdayOf(today) + 7) % 7);
  return sessionEndMs(date, timeZone) <= nowMs ? addDays(date, 7) : date;
}

/**
 * What this week looks like. `flagFor(date)` returns the dashboard's closed setting, or undefined.
 * When the week is off, `nextDate` is the next day that runs and `nextOpensAt` is when its sign-ups open.
 */
export function weekStatus({ mainDay = 6, flagFor = () => undefined, now = Date.now(), timeZone = TIME_ZONE } = {}) {
  const closed = (date) => isClosedDay(date, flagFor(date), mainDay);
  const main = upcomingDay(mainDay, now, timeZone);
  const other = upcomingDay(mainDay === 6 ? 0 : 6, now, timeZone);
  const date = [main, other].find((d) => !closed(d)) || main;
  let nextDate = '';
  for (let i = 1; i <= 70 && !nextDate; i++) {
    const d = addDays(date, i);
    if ([0, 6].includes(weekdayOf(d)) && !closed(d)) nextDate = d;
  }
  return {
    date,
    off: closed(date),
    nextDate,
    nextOpensAt: nextDate ? sessionEndMs(addDays(nextDate, -7), timeZone) : 0,
  };
}

export function slotLabel(slot) {
  const [h, m] = slot.split(':').map(Number);
  const end = h * 60 + m + BLOCK_MINUTES;
  const fmt = (hh, mm) => `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')}`;
  return { start: fmt(h, m), end: fmt(Math.floor(end / 60), end % 60) };
}
