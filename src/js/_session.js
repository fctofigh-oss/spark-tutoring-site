// Shared helpers for the Saturday session API.
import { TIME_ZONE, upcomingDay } from '../schedule.js';

export const TZ = TIME_ZONE;

const SESSION_CACHE_KEY = 'spark_session_cache_v1';
const SESSION_TTL_MS = 60_000;

let cached;
export function getSession(force = false) {
  const q = new URLSearchParams(location.search).get('now');
  if (!force && !q && !cached) {
    try {
      const raw = JSON.parse(sessionStorage.getItem(SESSION_CACHE_KEY) || 'null');
      if (raw && raw.ts && Date.now() - raw.ts < SESSION_TTL_MS && raw.data) {
        cached = Promise.resolve(raw.data);
        return cached;
      }
    } catch { /* ignore */ }
  }
  if (!cached || force) {
    cached = fetch(`/api/session${q ? `?now=${encodeURIComponent(q)}` : ''}`, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error('session unavailable');
      return r.json();
    }).then((data) => {
      if (!q) {
        try { sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({ ts: Date.now(), data })); } catch { /* ignore */ }
      }
      return data;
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

/** Runs `fn` when the week rolls over while a page is open (or when someone returns to an old tab). */
export function onNewWeek(fn) {
  const key = () => upcomingDay(6) + upcomingDay(0);
  let last = key();
  const check = () => {
    if (document.hidden || key() === last) return;
    last = key();
    fn();
  };
  setInterval(check, 30_000);
  document.addEventListener('visibilitychange', check);
  addEventListener('pageshow', check);
}
