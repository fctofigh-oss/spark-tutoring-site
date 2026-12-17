// Shared helpers for the Saturday session API.
export const TZ = 'America/New_York';

let cached;
export function getSession(force = false) {
  if (!cached || force) {
    const q = new URLSearchParams(location.search).get('now');
    cached = fetch(`/api/session${q ? `?now=${encodeURIComponent(q)}` : ''}`, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error('session unavailable');
      return r.json();
    });
  }
  return cached;
}

const toDate = (d) => (d instanceof Date ? d : typeof d === 'number' ? new Date(d) : new Date(`${d}T17:00:00Z`));

/** "Saturday, December 19" or short "Sat, Dec 19". */
export function fmtDay(d, short = false, weekdayOnly = false) {
  const opts = weekdayOnly
    ? { weekday: short ? 'short' : 'long', timeZone: TZ }
    : { weekday: short ? 'short' : 'long', month: short ? 'short' : 'long', day: 'numeric', timeZone: TZ };
  return new Intl.DateTimeFormat('en-US', opts).format(toDate(d));
}

export function fmtTime(ms) {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).format(new Date(ms)).replace(':00', '');
}

export const testNowParam = () => {
  const q = new URLSearchParams(location.search).get('now');
  return q ? `?now=${encodeURIComponent(q)}` : '';
};
