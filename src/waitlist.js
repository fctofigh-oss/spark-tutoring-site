// The waitlist for full times. Each entry is one student waiting for one weekly half hour,
// saved in the bookings collection as { type: 'mailing_list', queued: true, timeKey, ... }.
//
// When a spot opens, the first family in line is emailed and has HOLD_HOURS to claim it.
// Used by the booking page, the dashboard and the email bot, so they always agree on the line.
import { SLOTS, addDays, isClosedDay, TIME_ZONE, todayYMD, weekdayOf, zonedToUtc } from './schedule.js';

export const HOLD_HOURS = 24;
const CUTOFF_HOUR = 13; // sign-ups for the weekend close Friday at 1 PM

/** Waiting, or holding an offer. An entry whose offer ran out has queued: false. */
export const isQueued = (b) => b?.type === 'mailing_list' && b.queued === true && SLOTS.includes(b.timeKey);

/** Any waitlist entry, including ones that ran out. The mailing list code leaves these alone. */
export const isQueueRecord = (b) => b?.type === 'mailing_list' && typeof b.queued === 'boolean';

export const hasOffer = (e, now = Date.now()) => Number(e?.offerExpiresAt) > now;
export const offerRanOut = (e, now = Date.now()) => Number(e?.offerExpiresAt) > 0 && !hasOffer(e, now);

const joinedAt = (e) => {
  const v = e.createdAt;
  const ms = typeof v?.toMillis === 'function' ? v.toMillis() : typeof v === 'string' ? Date.parse(v) : Number(v);
  return ms || Number(e.savedAt) || Infinity;
};

/** Everyone in line for a time, first come first served. */
export const lineFor = (entries, timeKey, now = Date.now()) => entries
  .filter((e) => isQueued(e) && e.timeKey === timeKey && !offerRanOut(e, now))
  .sort((a, b) => joinedAt(a) - joinedAt(b) || String(a.id).localeCompare(String(b.id)));

/** 1 for the next family to be offered a spot, or 0 when the entry isn't waiting. */
export const placeInLine = (entries, entry, now = Date.now()) =>
  lineFor(entries, entry.timeKey, now).filter((e) => !hasOffer(e, now)).findIndex((e) => e.id === entry.id) + 1;

/** The first open session on this weekday whose Friday cutoff hasn't passed, or ''. */
export function firstSessionFor(weekday, { now = Date.now(), mainDay = 6, flagFor = () => undefined, timeZone = TIME_ZONE } = {}) {
  const today = todayYMD(now, timeZone);
  for (let i = 0; i <= 70; i++) {
    const date = addDays(today, i);
    if (weekdayOf(date) !== weekday || isClosedDay(date, flagFor(date), mainDay)) continue;
    const [y, m, d] = addDays(date, weekday === 0 ? -2 : -1).split('-').map(Number);
    if (zonedToUtc(y, m, d, CUTOFF_HOUR, 0, timeZone) > now) return date;
  }
  return '';
}
