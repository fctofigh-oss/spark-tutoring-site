// Asks the server for schedule facts, so pages never download other families' records.
async function ask(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const data = await r.json();
  if (!data.ok) throw new Error(data.error || 'unavailable');
  return data;
}
/** { taken: { '13:00': 2, … }, waiting: { … } } */
export const getAvailability = (date) => ask(`/api/availability?date=${encodeURIComponent(date)}`);
/** kind: 'days' | 'team' | 'photos' | 'all' */
export const getPublic = async (kind) => (await ask(`/api/public?kind=${kind}`)).docs;
export const bookingByLink = async (t, cancel = false) => (await ask('/api/booking', { t, cancel })).bookings;
/** This family's waitlist entries, each with its `place` in line. */
export const myWaitlist = async (idToken) => (await ask('/api/waitlist', { idToken })).entries;
/** Students booked that day, without contact details, for a moderator's session log. */
export const rosterFor = async (idToken, date) => (await ask('/api/roster', { idToken, date })).bookings;
