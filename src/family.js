// What the pages may know about bookings without reading the database themselves:
//   GET  /api/availability?date=   how many places are taken at each time (numbers only)
//   GET  /api/public?kind=         session days, team or photos (never logs, roles or bookings)
//   POST /api/booking  { t }       one family's booking, for whoever holds its private link; { t, cancel: true } cancels it
//   POST /api/roster   { idToken, date }  who is booked that day, for moderators' session log: no contact details or notes
//   POST /api/waitlist { idToken } the signed-in family's own waitlist entries, with their place in line
import { accountFrom, active, bookingPath, fsPost, queryBookings, readSessions } from './bot.js';
import { SLOTS, slotLabel } from './schedule.js';
import { isQueued, lineFor, placeInLine } from './waitlist.js';

const isDay = (id) => /^\d{4}-\d{2}-\d{2}$/.test(id);
const PUBLIC = {
  days: { range: ['2', '3'], ok: (d) => isDay(d.id) },
  team: { range: ['team_', 'team`'], ok: (d) => d.id.startsWith('team_') },
  photos: { range: ['photo_', 'photo`'], ok: (d) => d.id.startsWith('photo_') },
  // a list of what may be shown, so anything new stays private until it's added here
  all: { range: [], ok: (d) => d.id === 'site_config' || isDay(d.id) || /^(team|photo|workshop)_/.test(d.id) },
};

async function availability(date) {
  const [weekly, dated, queue] = await Promise.all([
    queryBookings('recurring', { booleanValue: true }),
    queryBookings('date', { stringValue: date }),
    queryBookings('queued', { booleanValue: true }),
  ]);
  // every weekly spot counts, even one that starts later or skips this day: that place is taken
  const rows = [...new Map([...dated, ...weekly].map((b) => [b.id, b])).values()].filter(active);
  const taken = {};
  const waiting = {};
  for (const slot of SLOTS) {
    taken[slot] = rows.filter((b) => b.time === `${slotLabel(slot).start} PM`).length;
    waiting[slot] = lineFor(queue, slot).length;
  }
  return { taken, waiting };
}

const shown = ({ studentName, grade, subject, topic, parentName, parentEmail, location, time, date, startDate, recurring, cancelledDates }) =>
  ({ studentName, grade, subject, topic, parentName, parentEmail, location, time, date, startDate, recurring, cancelledDates });

async function booking(token, cancel) {
  const rows = (await queryBookings('manageToken', { stringValue: token })).filter(active);
  if (!cancel || !rows.length) return rows.map(shown);
  const [b] = rows;
  const text = (v) => ({ stringValue: String(v || '') });
  await fsPost('commit', {
    writes: [
      ...rows.map((r) => ({ delete: bookingPath(r.id) })),
      {
        update: {
          name: bookingPath(`cancel_${token}`),
          fields: {
            type: text('mailing_list'), status: text('cancelled'), parentName: text(b.parentName || 'Parent'), parentEmail: text(String(b.parentEmail || '').trim().toLowerCase()),
            studentName: text(b.studentName), grade: text(b.grade), cancelledDate: text(b.date), cancelledTime: text(b.time), cancelledBy: text('parent'), cancelledAt: { integerValue: String(Date.now()) },
          },
        },
        updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      },
    ],
  });
  return rows.map(shown);
}

async function isModerator(account) {
  const email = String(account?.email || '').toLowerCase();
  const [roles] = await readSessions('role_assignments', 'role_assignments~');
  return Boolean(email) && ['mod', 'executive'].includes(Object.hasOwn(roles?.byEmail || {}, email) ? roles.byEmail[email].role : '');
}

async function roster(date) {
  const [weekly, dated] = await Promise.all([queryBookings('recurring', { booleanValue: true }), queryBookings('date', { stringValue: date })]);
  return [...new Map([...dated, ...weekly].map((b) => [b.id, b])).values()].filter(active)
    .map(({ id, studentName, subject, topic, time, date: day, startDate, recurring, dayOfWeek, cancelledDates }) =>
      ({ id, studentName, subject, topic, time, date: day, startDate, recurring, dayOfWeek, cancelledDates }));
}

/** Answers the addresses above, or returns null for anything else. */
export async function handleFamily(request, url, json) {
  const { pathname } = url;
  const get = request.method === 'GET';
  const post = request.method === 'POST';
  const known = (get && ['/api/availability', '/api/public'].includes(pathname)) || (post && ['/api/booking', '/api/waitlist', '/api/roster'].includes(pathname));
  if (!known) return null;
  const caller = request.headers.get('origin');
  if (post && caller && caller !== url.origin) return json({ ok: false, error: 'Not allowed.' }, 403);
  try {
    if (pathname === '/api/availability') {
      const date = url.searchParams.get('date') || '';
      return isDay(date) ? json({ ok: true, ...(await availability(date)) }) : json({ ok: false, error: 'Unknown date.' }, 400);
    }
    if (pathname === '/api/public') {
      const name = url.searchParams.get('kind');
      const kind = Object.hasOwn(PUBLIC, name) && PUBLIC[name];
      return kind ? json({ ok: true, docs: (await readSessions(...kind.range)).filter(kind.ok) }) : json({ ok: false, error: 'Unknown list.' }, 400);
    }
    const body = await request.json().catch(() => null);
    if (pathname === '/api/booking') {
      const token = String(body?.t || '');
      return /^[0-9a-f]{20}$/.test(token) ? json({ ok: true, bookings: await booking(token, body.cancel === true) }) : json({ ok: true, bookings: [] });
    }
    const account = await accountFrom(body?.idToken);
    const uid = account?.localId;
    if (!uid) return json({ ok: false, error: 'Please log in.' }, 403);
    if (pathname === '/api/roster') {
      if (!isDay(String(body.date))) return json({ ok: false, error: 'Unknown date.' }, 400);
      return (await isModerator(account)) ? json({ ok: true, bookings: await roster(body.date) }) : json({ ok: false, error: 'Not allowed.' }, 403);
    }
    const line = (await queryBookings('queued', { booleanValue: true })).filter(isQueued);
    return json({ ok: true, entries: line.filter((e) => e.userId === uid).map(({ savedAt, version, ...e }) => ({ ...e, place: placeInLine(line, e) })) });
  } catch (err) {
    console.error(pathname, err.message);
    return json({ ok: false, error: 'The schedule couldn’t be reached.' }, 502);
  }
}
