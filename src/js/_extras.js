// Calendar files, contiguous time ranges, and saved bookings.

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
 * One "Add to calendar" button with a small menu: Google, Outlook, or a file for Apple and the rest.
 * Takes any number of bookings. Children at the same time share an event, and back-to-back blocks join up.
 */
let calMenus = 0;
export function calendarButton(bookings) {
  const days = new Map(); // day start -> half-hour -> { slot, who }
  for (const b of bookings) {
    if (!b?.startsAt) continue;
    const day = days.get(b.startsAt) || days.set(b.startsAt, { booking: b, blocks: new Map() }).get(b.startsAt);
    for (const s of b.slots || []) {
      const block = day.blocks.get(s.time) || day.blocks.set(s.time, { ...s, who: [] }).get(s.time);
      block.who.push(b);
    }
  }
  const events = [...days].sort((a, b) => a[0] - b[0]).flatMap(([startsAt, { booking, blocks }]) =>
    ranges([...blocks.values()]).map((r) => {
      const who = [...new Set([...blocks.values()].filter((s) => slotIndex(s.time) >= r.startIndex && slotIndex(s.time) <= r.endIndex).flatMap((s) => s.who))];
      const names = [...new Set(who.map((b) => b.childName))];
      const links = [...new Set(who.map((b) => (b.token ? `/booking?t=${encodeURIComponent(b.token)}` : '/account')))];
      const from = startsAt + r.startIndex * BLOCK_MS;
      return {
        from, to: startsAt + (r.endIndex + 1) * BLOCK_MS,
        label: `${days.size > 1 ? `${new Date(from).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ` : ''}${r.from}`,
        title: `Spark Tutoring: ${names.join(' and ')}`,
        where: booking.location || 'Central Branch Library, 10375 Little Patuxent Pkwy, Columbia, MD 21044',
        about: `${[...new Set(who.map((b) => `${b.childName}: ${b.subject || 'STEM+'}`))].join('\n')}\nBring homework or questions.\nView or cancel: ${links.map((l) => locationOrigin() + l).join(' ')}`,
        uid: `${startsAt}-${r.startIndex}-${who[0].token || 'booking'}`,
      };
    }));
  if (!events.length) return '';

  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}/, '');
  const tag = (e) => (events.length > 1 ? ` (${e.label})` : '');
  const google = events.map((e) => {
    const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${gDate(e.from)}/${gDate(e.to)}`, location: e.where, details: e.about });
    return `<a href="https://calendar.google.com/calendar/render?${escapeHtml(q)}" target="_blank" rel="noopener">Google Calendar${tag(e)}</a>`;
  });
  const outlook = events.map((e) => {
    const q = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: e.title, startdt: iso(e.from), enddt: iso(e.to), location: e.where, body: e.about });
    return `<a href="https://outlook.live.com/calendar/0/deeplink/compose?${escapeHtml(q)}" target="_blank" rel="noopener">Outlook${tag(e)}</a>`;
  });
  const esc = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Spark Tutoring//EN', ...events.flatMap((e) => [
    'BEGIN:VEVENT', `UID:${e.uid}@sparktutoring.org`, `DTSTAMP:${gDate(Date.now())}`, `DTSTART:${gDate(e.from)}`, `DTEND:${gDate(e.to)}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(e.where)}`, `DESCRIPTION:${esc(e.about)}`, 'END:VEVENT',
  ]), 'END:VCALENDAR', ''].join('\r\n');
  const id = `cal-menu-${++calMenus}`;
  return `<button class="btn btn-outline cal-btn" type="button" popovertarget="${id}">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M12 12.5v5M9.5 15h5"/></svg>Add to calendar</button>
    <div class="cal-menu" id="${id}" popover>${google.join('')}${outlook.join('')}
      <a href="data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}" download="spark-tutoring.ics">Apple Calendar or other</a></div>`;
}

// Open the menu right under its button, or above it when there's no room
addEventListener('toggle', (e) => {
  const menu = e.target;
  if (e.newState !== 'open' || !menu.classList?.contains('cal-menu')) return;
  const btn = document.querySelector(`[popovertarget="${menu.id}"]`).getBoundingClientRect();
  const below = btn.bottom + 8 + menu.offsetHeight < innerHeight;
  menu.style.top = `${scrollY + (below ? btn.bottom + 8 : Math.max(8, btn.top - 8 - menu.offsetHeight))}px`;
  menu.style.left = `${Math.max(12, Math.min(btn.left, document.documentElement.clientWidth - menu.offsetWidth - 12))}px`;
}, true);
addEventListener('click', (e) => { e.target.closest?.('.cal-menu a')?.parentElement.hidePopover?.(); });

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
