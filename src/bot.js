// The email bot: reads the schedule and bookings from Firestore, and sends booking
// confirmations and day-before reminders through Resend.
//
// Nothing goes to parents unless PARENT_EMAILS is "on" in wrangler.jsonc.
import { SLOTS, addDays, isClosedDay, slotLabel, todayYMD, weekStatus, weekdayOf, zonedParts } from './schedule.js';
import { confirmationEmail, reminderEmail, spotOpenEmail } from './emails.js';
import { unsubscribeUrl } from './mailing.js';
import { firstSessionFor, hasOffer, HOLD_HOURS, isQueued, lineFor, offerRanOut } from './waitlist.js';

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

// The server reads family records with its own key: FIREBASE_SERVICE_ACCOUNT, a Cloudflare secret holding the
// service account's JSON. Without it, the server can only see what a logged-out visitor can.
let serverKey = '';
let serverToken = { value: '', until: 0 };
export function useServerKey(env) {
  const next = env?.FIREBASE_SERVICE_ACCOUNT || '';
  if (next !== serverKey) serverToken = { value: '', until: 0 };
  serverKey = next;
}

const b64url = (x) => btoa(typeof x === 'string' ? x : String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function serverAuth() {
  if (!serverKey) return {};
  if (Date.now() > serverToken.until) {
    const account = JSON.parse(serverKey);
    const now = Math.floor(Date.now() / 1000);
    const claims = { iss: account.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 };
    const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify(claims))}`;
    const der = Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(signature)}` }).toString(),
    });
    if (!r.ok) throw new Error(`Server sign-in ${r.status}`);
    const t = await r.json();
    serverToken = { value: t.access_token, until: Date.now() + (t.expires_in - 300) * 1000 };
  }
  return { Authorization: `Bearer ${serverToken.value}` };
}

export async function fsPost(method, body) {
  const r = await fetch(`${FS}:${method}?key=${API_KEY}`, { method: 'POST', headers: await serverAuth(), body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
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
    mask: { fieldPaths: ['closed', 'defaultDay', 'location', 'locationName', 'locationAddress', 'locationNotes', 'slots', 'defaultCapacity'] },
  });
  const docs = new Map(found.filter((x) => x.found).map((x) => [x.found.name.split('/').pop(), fields(x.found.fields)]));
  const config = docs.get('site_config') || {};
  return { config, mainDay: Number(config.defaultDay ?? 6) === 0 ? 0 : 6, day: (date) => docs.get(date) };
}

export async function queryBookings(field, value) {
  const rows = await fsPost('runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'bookings' }],
      where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value } },
    },
  });
  return rows.filter((r) => r.document).map((r) => ({
    id: r.document.name.split('/').pop(), savedAt: Date.parse(r.document.createTime), version: r.document.updateTime, ...fields(r.document.fields),
  }));
}

/** Records in `sessions` whose id is in [from, to), or all of them. */
export async function readSessions(from = '', to = '') {
  const edge = (op, id) => ({ fieldFilter: { field: { fieldPath: '__name__' }, op, value: { referenceValue: `${ROOT}/sessions/${id}` } } });
  const rows = await fsPost('runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'sessions' }],
      ...(from ? { where: { compositeFilter: { op: 'AND', filters: [edge('GREATER_THAN_OR_EQUAL', from), edge('LESS_THAN', to)] } } } : {}),
    },
  });
  return rows.filter((r) => r.document).map((r) => ({ ...fields(r.document.fields), id: r.document.name.split('/').pop() }));
}

export const bookingPath = (id) => `${ROOT}/bookings/${id}`;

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

export const active = (b) => (b.type || 'tutoring') === 'tutoring' && b.status !== 'cancelled';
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

/* ---------- the waitlist ---------- */
/** Changes a waitlist entry only if nobody touched it since it was read, so two timers can't both offer it. */
async function patchEntry(id, version, values) {
  const enc = (v) => (typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v });
  const r = await fsPost('commit', {
    writes: [{
      update: { name: `${ROOT}/bookings/${id}`, fields: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, enc(v)])) },
      updateMask: { fieldPaths: Object.keys(values) },
      currentDocument: version ? { updateTime: version } : { exists: true },
    }],
  });
  return r.writeResults?.[0]?.updateTime;
}

/** Runs on a timer. Offers every open weekly spot to the next family in line, and ends offers nobody claimed. */
export async function offerSpots(env, now, siteUrl, pause = 600) {
  if (!parentEmailsOn(env) || !env.RESEND_API_KEY) return { skipped: 'parent emails are off' };
  const timeZone = env.TIMEZONE || 'America/New_York';
  const entries = (await queryBookings('queued', { booleanValue: true })).filter(isQueued);
  const result = { offered: 0, expired: 0, failed: 0 };
  if (!entries.length) return result;

  for (const e of entries.filter((x) => offerRanOut(x, now))) {
    try {
      await patchEntry(e.id, e.version, { queued: false });
      result.expired++;
    } catch { result.failed++; }
  }

  const [schedule, weekly] = await Promise.all([
    readSchedule(todayYMD(now, timeZone)),
    queryBookings('recurring', { booleanValue: true }),
  ]);
  for (const weekday of new Set(entries.map((e) => (e.dayOfWeek === 0 ? 0 : 6)))) {
    const date = firstSessionFor(weekday, { now, timeZone, mainDay: schedule.mainDay, flagFor: (d) => schedule.day(d)?.closed });
    if (!date) continue;
    const oneOff = (await queryBookings('date', { stringValue: date })).filter((b) => !b.recurring);
    // a family skipping one week still has their weekly spot, so cancelledDates doesn't open one here
    const taken = [...weekly, ...oneOff].filter(active);
    for (const timeKey of SLOTS) {
      const line = lineFor(entries, timeKey, now).filter((e) => (e.dayOfWeek === 0 ? 0 : 6) === weekday);
      if (!line.length) continue;
      const label = `${slotLabel(timeKey).start} PM`;
      const cap = Number(schedule.day(date)?.slots?.[label] ?? schedule.config.defaultCapacity ?? 4);
      let free = cap - taken.filter((b) => b.time === label).length - line.filter((e) => hasOffer(e, now)).length;
      for (const e of line) {
        if (free <= 0) break;
        if (hasOffer(e, now) || !isEmail(e.parentEmail)) continue;
        const offerExpiresAt = now + HOLD_HOURS * 3600_000;
        let version;
        try {
          version = await patchEntry(e.id, e.version, { offerExpiresAt, offerDate: date });
        } catch { result.failed++; continue; } // they just left, or another timer got here first
        const email = String(e.parentEmail).trim().toLowerCase();
        const mail = spotOpenEmail({ ...e, date, offerExpiresAt, location: placeFor(schedule, date, e.location) }, siteUrl, timeZone, await unsubscribeUrl(env, email, siteUrl));
        const r = await send(env, { to: email, ...mail }, `offer/${e.id}/${offerExpiresAt}`).catch(() => ({ ok: false }));
        if (r.ok) {
          free--;
          result.offered++;
        } else {
          // they never heard about it: put them back, and let the next family have a turn
          result.failed++;
          await patchEntry(e.id, version, { offerExpiresAt: 0, offerDate: '' }).catch(() => {});
        }
        await new Promise((res) => setTimeout(res, pause));
      }
    }
  }
  return result;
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
