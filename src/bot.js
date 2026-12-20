// The email bot: reads the schedule and bookings from Firestore, and sends booking
// confirmations and day-before reminders through Resend.
//
// Nothing goes to parents unless PARENT_EMAILS is "on" in wrangler.jsonc.
import { SLOTS, addDays, isClosedDay, slotLabel, todayYMD, weekStatus, weekdayOf, zonedParts } from './schedule.js';
import { confirmationEmail, reminderEmail } from './emails.js';
import { unsubscribeUrl } from './mailing.js';

const PROJECT = 'spark-tutoring-2826d';
const API_KEY = 'AIzaSyBke7emEN0kjDmwVKtYSAwjVatEavQwFXg'; // Firebase's public web key, the same one the pages use
const ROOT = `projects/${PROJECT}/databases/(default)/documents`;
const FS = `https://firestore.googleapis.com/v1/${ROOT}`;
const REMINDER_HOUR = 17; // 5 PM the day before

export const parentEmailsOn = (env) => String(env.PARENT_EMAILS || '').toLowerCase() === 'on';

/* ---------- Firestore ---------- */
function decode(v) {
  if (!v) return undefined;
  if ('mapValue' in v) return fields(v.mapValue.fields);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('nullValue' in v) return null;
  return Object.values(v)[0];
}
const fields = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, decode(v)]));

async function fsPost(method, body) {
  const r = await fetch(`${FS}:${method}?key=${API_KEY}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`Firestore ${method} ${r.status}`);
  return r.json();
}

/** Site settings and the saved session days from `from` on (about ten weeks). */
export async function readSchedule(from) {
  const days = [];
  for (let i = 0; i <= 70; i++) {
    const d = addDays(from, i);
    if ([0, 6].includes(weekdayOf(d))) days.push(d);
  }
  const found = await fsPost('batchGet', {
    documents: ['site_config', ...days].map((id) => `${ROOT}/sessions/${id}`),
    mask: { fieldPaths: ['closed', 'defaultDay', 'location', 'locationName', 'locationAddress', 'locationNotes'] },
  });
  const docs = new Map(found.filter((x) => x.found).map((x) => [x.found.name.split('/').pop(), fields(x.found.fields)]));
  const config = docs.get('site_config') || {};
  return { config, mainDay: Number(config.defaultDay ?? 6) === 0 ? 0 : 6, day: (date) => docs.get(date) };
}

async function queryBookings(field, value) {
  const rows = await fsPost('runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'bookings' }],
      where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value } },
    },
  });
  return rows.filter((r) => r.document).map((r) => ({
    id: r.document.name.split('/').pop(), savedAt: Date.parse(r.document.createTime), ...fields(r.document.fields),
  }));
}

/* ---------- who left the mailing list ---------- */
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 10).map((x) => x.toString(16).padStart(2, '0')).join('');
const optOutId = async (email) => `mail_${await sha(email)}`;

export const optOutRecords = () => queryBookings('unsubscribed', { booleanValue: true });

export async function optOutRecord(email) {
  const [r] = await fsPost('batchGet', { documents: [`${ROOT}/bookings/${await optOutId(email)}`] });
  return r?.found ? fields(r.found.fields) : null;
}

/** The status is its own word so the dashboard never mistakes this record for someone on the waitlist. */
export async function saveOptOut(email, unsubscribed) {
  await fsPost('commit', {
    writes: [{
      update: {
        name: `${ROOT}/bookings/${await optOutId(email)}`,
        fields: {
          type: { stringValue: 'mailing_list' }, status: { stringValue: 'preference' },
          parentEmail: { stringValue: email }, unsubscribed: { booleanValue: unsubscribed },
        },
      },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    }],
  });
}

/* ---------- the week, for the home page ---------- */
let cache = { until: 0 };
export async function currentWeek(now, timeZone) {
  let schedule = now < cache.until ? cache.schedule : null;
  if (!schedule) {
    try {
      schedule = await readSchedule(todayYMD(now, timeZone));
      cache = { schedule, until: now + 60_000 };
    } catch {
      schedule = { mainDay: 6, day: () => undefined }; // the built-in weeks off still apply
    }
  }
  return weekStatus({ now, timeZone, mainDay: schedule.mainDay, flagFor: (d) => schedule.day(d)?.closed });
}

/* ---------- bookings -> one email each ---------- */
export const isEmail = (s) => /^[^\s@<>,]+@[^\s@<>,]+\.[^\s@<>,]+$/.test(String(s || '').trim());
const LABEL_TO_SLOT = new Map(SLOTS.map((s) => [`${slotLabel(s).start} PM`, s]));

function placeFor(schedule, date, booked) {
  const day = schedule?.day(date)?.location;
  if (day) return day;
  const c = schedule?.config || {};
  if (c.locationName) return `${c.locationName} · ${c.locationAddress || ''}${c.locationNotes ? ` (${c.locationNotes})` : ''}`;
  return booked || 'Central Branch Library · 10375 Little Patuxent Pkwy, Columbia, MD 21044';
}

/** Groups booked half hours into one message per parent, with each student's times. */
export function groupByParent(bookings, date, schedule) {
  const parents = new Map();
  for (const b of bookings) {
    const email = String(b.parentEmail || '').trim().toLowerCase();
    const slot = LABEL_TO_SLOT.get(b.time);
    if (!isEmail(email) || !slot) continue;
    const g = parents.get(email) || { email, parentName: b.parentName, date, location: placeFor(schedule, date, b.location), tokens: new Set(), students: [] };
    g.tokens.add(b.manageToken || '');
    const name = String(b.studentName || 'Your student').trim();
    let s = g.students.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!s) g.students.push(s = { name, subject: b.subject, topic: b.topic, slots: [] });
    s.slots.push(slot);
    parents.set(email, g);
  }
  // one link can only manage one booking; with several, link to the cancel form instead
  return [...parents.values()].map(({ tokens, ...g }) => ({ ...g, token: tokens.size === 1 ? [...tokens][0] : '' }));
}

const active = (b) => (b.type || 'tutoring') === 'tutoring' && b.status !== 'cancelled';
const runsOn = (b, date) => (b.recurring
  ? (b.startDate || b.date || '') <= date && !(b.cancelledDates || []).includes(date)
  : b.date === date);

/* ---------- sending ---------- */
export async function send(env, { to, subject, html, text }, key = '') {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      ...(key ? { 'Idempotency-Key': key } : {}), // Resend drops a repeat of the same key, so nobody gets two
    },
    body: JSON.stringify({
      from: env.RESEND_FROM || 'Spark Tutoring <noreply@sparktutoring.org>',
      to: [to], reply_to: env.ADMIN_EMAIL || 'Fctofigh@gmail.com', subject, html, text,
    }),
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, id: data.id || null, error: r.ok ? null : data.message || `Resend error ${r.status}` };
}

/** Confirmation for a booking that was just saved. Reads it from the database rather than trusting the request. */
export async function sendConfirmation(env, token, siteUrl) {
  if (!/^[0-9a-f]{20}$/.test(String(token || ''))) return { ok: false, error: 'Unknown booking.' };
  const rows = (await queryBookings('manageToken', { stringValue: token })).filter(active);
  if (!rows.length || Date.now() - rows[0].savedAt > 15 * 60_000) return { ok: false, error: 'Unknown booking.' };
  const schedule = await readSchedule(rows[0].date).catch(() => null);
  const [b] = groupByParent(rows, rows[0].date, schedule);
  if (!b) return { ok: false, error: 'Unknown booking.' };
  return send(env, { to: b.email, ...confirmationEmail(b, siteUrl, await unsubscribeUrl(env, b.email, siteUrl)) }, `confirm/${token}`);
}

/** Runs on a timer. At 5 PM the day before an open session, every booked parent gets one reminder. */
export async function sendReminders(env, now, siteUrl, pause = 600) {
  const tz = env.TIMEZONE || 'America/New_York';
  if (!parentEmailsOn(env) || !env.RESEND_API_KEY) return { skipped: 'parent emails are off' };
  if (zonedParts(now, tz).hour !== REMINDER_HOUR) return { skipped: 'not 5 PM' };
  const date = addDays(todayYMD(now, tz), 1);
  if (![0, 6].includes(weekdayOf(date))) return { skipped: 'no session tomorrow' };
  const schedule = await readSchedule(date);
  if (isClosedDay(date, schedule.day(date)?.closed, schedule.mainDay)) return { skipped: 'tomorrow is off' };

  const [dated, weekly] = await Promise.all([
    queryBookings('date', { stringValue: date }),
    queryBookings('recurring', { booleanValue: true }),
  ]);
  const rows = [...new Map([...dated, ...weekly].map((b) => [b.id, b])).values()].filter((b) => active(b) && runsOn(b, date));
  let sent = 0;
  let failed = 0;
  for (const b of groupByParent(rows, date, schedule)) {
    const mail = { to: b.email, ...reminderEmail(b, siteUrl, await unsubscribeUrl(env, b.email, siteUrl)) };
    const r = await send(env, mail, `reminder/${date}/${await sha(b.email)}`).catch(() => ({ ok: false }));
    if (r.ok) sent++; else failed++;
    await new Promise((res) => setTimeout(res, pause)); // Resend allows about two a second
  }
  return { date, sent, failed };
}

/* ---------- who is asking ---------- */
/** The signed-in account behind a token from the browser, or null. */
export async function accountFrom(idToken) {
  if (!idToken) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }),
  });
  return r.ok ? (await r.json()).users?.[0] || null : null;
}

/** The signed-in admin's verified email, or '' when the request isn't from an admin. */
export async function adminFrom(env, idToken) {
  const u = await accountFrom(idToken);
  const email = String(u?.email || '').toLowerCase();
  const admins = String(env.ADMIN_EMAILS || 'fctofigh@gmail.com').toLowerCase().split(/[\s,]+/);
  return u?.emailVerified && admins.includes(email) ? email : '';
}

export function sampleBooking(date) {
  return {
    parentName: 'Sample Parent', date, token: '',
    location: 'Central Branch Library · 10375 Little Patuxent Pkwy, Columbia, MD 21044',
    students: [{ name: 'Maya', subject: 'Math', topic: 'Dividing fractions', slots: ['13:00', '13:30'] }],
  };
}
