// Calendar files, contiguous time ranges, saved bookings, and a gold star burst.

const BLOCK_MS = 30 * 60 * 1000;
const SESSION_START_MIN = 13 * 60;

export const slotIndex = (time) => {
  const [h, m] = time.split(':').map(Number);
  return (h * 60 + m - SESSION_START_MIN) / 30;
};

/** Merge "13:00","13:30","15:00" into [{from, to, blocks}] using slot labels. */
export function ranges(slots) {
  const sorted = [...slots].sort((a, b) => slotIndex(a.time) - slotIndex(b.time));
  const out = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && slotIndex(s.time) === last.endIndex + 1) { last.to = s.end; last.endIndex++; last.blocks++; }
    else out.push({ from: s.start, to: s.end, startIndex: slotIndex(s.time), endIndex: slotIndex(s.time), blocks: 1, time: s.time });
  }
  return out;
}

export const minutesLabel = (blocks) => {
  const m = blocks * 30;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return `${h} hr${h > 1 ? 's' : ''}${r ? ` ${r} min` : ''}`;
};

const gDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * "Add to calendar" choices. Google opens its own event form; Apple and Outlook
 * open a calendar file served by the worker, which phones hand straight to the calendar app.
 */
export function calendarRow({ token, startsAt, slots, childName, subject, location }) {
  const rs = ranges(slots);
  if (!rs.length) return '';
  const manage = `${locationOrigin()}/booking?t=${encodeURIComponent(token)}`;
  const title = `Spark Tutoring: ${childName} (${subject})`;
  const where = location || 'Central Branch Library, 10375 Little Patuxent Pkwy, Columbia, MD 21044';
  const about = `Free STEM+ tutoring. Bring homework or questions.\nView or cancel: ${manage}`;
  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}/, '');
  const span = (r) => [startsAt + r.startIndex * BLOCK_MS, startsAt + (r.endIndex + 1) * BLOCK_MS];
  const many = rs.length > 1;
  const links = rs.map((r) => {
    const [from, to] = span(r);
    const label = many ? ` ${r.from}` : '';
    const g = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${gDate(from)}/${gDate(to)}`, location: where, details: about });
    const o = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: title, startdt: iso(from), enddt: iso(to), location: where, body: about });
    return `<a class="button button-sm" href="https://calendar.google.com/calendar/render?${g}" target="_blank" rel="noopener">Google${label}</a>
      <a class="button button-sm" href="https://outlook.live.com/calendar/0/deeplink/compose?${o}" target="_blank" rel="noopener">Outlook${label}</a>`;
  }).join('');
  const icsEvents = rs.map((r, idx) => {
    const [from, to] = span(r);
    const escIcs = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
    return [
      'BEGIN:VEVENT',
      `UID:${token}-${idx}@sparktutoring.org`,
      `DTSTAMP:${gDate(Date.now())}`,
      `DTSTART:${gDate(from)}`,
      `DTEND:${gDate(to)}`,
      `SUMMARY:${escIcs(title)}`,
      `LOCATION:${escIcs(where)}`,
      `DESCRIPTION:${escIcs(about)}`,
      'END:VEVENT',
    ].join('\r\n');
  }).join('\r\n');
  const icsData = `data:text/calendar;charset=utf-8,${encodeURIComponent(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Spark Tutoring//EN\r\n${icsEvents}\r\nEND:VCALENDAR`)}`;
  return `<div class="cal-row"><span>Add to calendar</span>${links}
    <a class="button button-sm" href="${icsData}" download="spark-tutoring.ics">Apple &amp; others</a></div>`;
}

function locationOrigin() {
  try { return window.location.origin; } catch { return 'https://sparktutoring.org'; }
}

export const firstName = (n) => {
  const f = String(n || '').trim().split(/\s+/)[0].replace(/[^\p{L}\p{M}'’-]/gu, '');
  return f.charAt(0).toUpperCase() + f.slice(1);
};

/* bookings remembered on this device (for quick manage links) */
const KEY = 'spark-bookings';
export const savedBookings = () => {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
};
export function saveBooking(b) {
  try {
    const list = savedBookings().filter((x) => x.token !== b.token);
    list.unshift(b);
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 12)));
  } catch { /* storage unavailable */ }
}
export function forgetSession(date) {
  try { localStorage.setItem(KEY, JSON.stringify(savedBookings().filter((x) => x.sessionDate !== date))); } catch { /* ignore */ }
}
export function forgetBooking(token) {
  try { localStorage.setItem(KEY, JSON.stringify(savedBookings().filter((x) => x.token !== token))); } catch { /* ignore */ }
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
