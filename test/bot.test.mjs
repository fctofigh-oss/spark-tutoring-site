// node --test   (no network: fetch is replaced)
import test from 'node:test';
import assert from 'node:assert/strict';
import { upcomingDay, weekStatus, isClosedDay } from '../src/schedule.js';
import { confirmationEmail, reminderEmail, timeText, clean } from '../src/emails.js';
import { sendReminders, sendConfirmation, sampleBooking } from '../src/bot.js';
import worker from '../src/worker.js';

const at = (s) => Date.parse(s);
const ON = { RESEND_API_KEY: 'test', PARENT_EMAILS: 'on' };

const enc = (v) => (Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v });
const doc = (name, f, createTime = new Date().toISOString()) => ({ name: `x/${name}`, createTime, fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, enc(v)])) });

function fake({ days = {}, bookings = [], admin = null } = {}) {
  const mails = [];
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    const reply = (x, status = 200) => new Response(JSON.stringify(x), { status });
    if (url.includes(':batchGet')) return reply(body.documents.map((n) => { const id = n.split('/').pop(); return days[id] ? { found: doc(id, days[id]) } : { missing: n }; }));
    if (url.includes(':runQuery')) {
      const { field, value } = body.structuredQuery.where.fieldFilter;
      const want = Object.values(value)[0];
      return reply(bookings.filter((b) => b[field.fieldPath] === want).map((b, i) => ({ document: doc(b.id || `b${i}`, b) })).concat({ readTime: 'x' }));
    }
    if (url.includes('accounts:lookup')) return admin ? reply({ users: [{ email: admin, emailVerified: true }] }) : reply({}, 400);
    if (url.includes('resend.com')) { [].concat(body).forEach((m) => mails.push({ ...m, key: init.headers['Idempotency-Key'] })); return reply({ id: '1' }); }
    throw new Error(`unexpected ${url}`);
  };
  return mails;
}
const book = (o) => ({ type: 'tutoring', date: '2027-01-02', recurring: false, parentName: 'Ana Ruiz', parentEmail: 'ana@example.com', studentName: 'Leo Ruiz', subject: 'Math', time: '1:00 PM', manageToken: 'a'.repeat(20), ...o });

test('the week moves on at 5 PM Eastern, whatever the season', () => {
  assert.equal(upcomingDay(6, at('2026-12-19T21:59:00Z')), '2026-12-19');
  assert.equal(upcomingDay(6, at('2026-12-19T22:00:00Z')), '2026-12-26');
  assert.equal(upcomingDay(6, at('2026-07-04T20:59:00Z')), '2026-07-04');
  assert.equal(upcomingDay(6, at('2026-07-04T21:00:00Z')), '2026-07-11');
  assert.equal(upcomingDay(6, at('2027-01-01T04:00:00Z')), '2027-01-02');
});

test('weeks off', () => {
  const now = at('2026-12-21T15:00:00Z');
  assert.deepEqual(weekStatus({ now }), { date: '2026-12-26', off: true, nextDate: '2027-01-09', nextOpensAt: at('2027-01-02T22:00:00Z') });
  assert.equal(weekStatus({ now: at('2026-12-26T22:00:00Z') }).date, '2027-01-02');
  assert.equal(weekStatus({ now: at('2026-12-26T22:00:00Z') }).off, true);
  // the dashboard can reopen it, or close more weeks
  assert.equal(weekStatus({ now, flagFor: (d) => (d === '2026-12-26' ? false : undefined) }).off, false);
  assert.equal(weekStatus({ now, flagFor: (d) => (d === '2027-01-02' ? false : undefined) }).nextDate, '2027-01-02');
  // an opened Sunday replaces the closed Saturday
  assert.equal(weekStatus({ now, flagFor: (d) => (d === '2026-12-27' ? false : undefined) }).date, '2026-12-27');
  assert.equal(isClosedDay('2027-01-03', undefined, 6), true);
});

test('times and typed-in text', () => {
  assert.equal(timeText(['13:30', '13:00']), '1:00–2:00 PM');
  assert.equal(timeText(['13:00', '15:00']), '1:00–1:30 PM and 3:00–3:30 PM');
  assert.equal(clean('Win http://evil.com/x now <b>'), 'Win now b');
  const m = confirmationEmail({ ...sampleBooking('2027-01-02'), parentName: '<img src=x>' }, 'https://s');
  assert.ok(!m.html.includes('<img src=x>'));
  assert.match(m.subject, /Saturday, January 2 at 1:00 PM/);
});

test('reminders: one email per parent, only for tomorrow', async () => {
  const mails = fake({ days: { '2027-01-02': { closed: false } }, bookings: [ // reopened in the dashboard
    book({ id: '1' }), book({ id: '2', time: '1:30 PM' }), book({ id: '3', studentName: 'Mia Ruiz', time: '2:00 PM', manageToken: 'b'.repeat(20) }),
    book({ id: '4', parentEmail: 'bo@example.com', date: '2026-11-07', startDate: '2026-11-07', recurring: true }),
    book({ id: '5', parentEmail: 'skip@example.com', date: '2026-11-07', recurring: true, cancelledDates: ['2027-01-02'] }),
    book({ id: '6', parentEmail: 'gone@example.com', status: 'cancelled' }),
    book({ id: '7', parentEmail: 'list@example.com', type: 'mailing_list' }),
    book({ id: '8', parentEmail: 'later@example.com', date: '2027-01-09' }),
  ] });
  const r = await sendReminders(ON, at('2027-01-01T22:00:00Z'), 'https://s', 0);
  assert.deepEqual(r, { date: '2027-01-02', sent: 2, failed: 0 });
  assert.deepEqual(mails.map((m) => m.to[0]).sort(), ['ana@example.com', 'bo@example.com']);
  assert.match(mails[0].text, /Time: 1:00–2:00 PM \(Leo, Math\)[\s\S]*Time: 2:00–2:30 PM \(Mia, Math\)/);
  assert.match(mails[0].html, /#cancel/); // two bookings, so no single manage link
  assert.notEqual(mails[0].key, mails[1].key);
});

test('reminders stay quiet when they should', async () => {
  const mails = fake({ days: { '2027-01-02': { closed: false }, '2027-01-09': { closed: true } }, bookings: [book({ date: '2026-12-26' }), book({ date: '2027-01-09' }), book({})] });
  const go = (env, t) => sendReminders(env, at(t), 'https://s', 0);
  assert.equal((await go(ON, '2026-12-25T22:00:00Z')).skipped, 'tomorrow is off');
  assert.equal((await go(ON, '2027-01-08T22:00:00Z')).skipped, 'tomorrow is off');
  assert.equal((await go(ON, '2027-01-01T21:00:00Z')).skipped, 'not 5 PM');
  assert.equal((await go(ON, '2026-12-30T22:00:00Z')).skipped, 'no session tomorrow');
  assert.ok((await go({ RESEND_API_KEY: 'test' }, '2027-01-01T22:00:00Z')).skipped);
  assert.ok((await go({ ...ON, PARENT_EMAILS: 'off' }, '2027-01-01T22:00:00Z')).skipped);
  assert.equal(mails.length, 0);
});

test('confirmation is read from the booking, not the request', async () => {
  const mails = fake({ bookings: [book({ id: '1' })] });
  assert.equal((await sendConfirmation(ON, 'a'.repeat(20), 'https://s')).ok, true);
  assert.equal(mails[0].to[0], 'ana@example.com');
  assert.match(mails[0].html, new RegExp(`booking\\?t=${'a'.repeat(20)}`));
  assert.equal((await sendConfirmation(ON, 'c'.repeat(20), 'https://s')).ok, false);
  assert.equal((await sendConfirmation(ON, 'nope', 'https://s')).ok, false);
  assert.equal(mails.length, 1);
});

test('the email endpoint', async () => {
  const post = async (env, body, headers = {}) => (await worker.fetch(new Request('https://s/api/email', { method: 'POST', headers, body: JSON.stringify(body) }), env)).json();
  let mails = fake({ bookings: [book({ id: '1' })] });
  const off = { ...ON, PARENT_EMAILS: 'off' };
  assert.equal((await post(off, { kind: 'booking_confirm', data: { manageToken: 'a'.repeat(20) } })).paused, true);
  assert.equal((await post(off, { kind: 'booking_cancel', data: { parentEmail: 'a@b.co' } })).paused, true);
  await post(off, { kind: 'sat_request', data: { parentEmail: 'a@b.co' } });
  assert.deepEqual(mails.map((m) => m.to[0]), ['Fctofigh@gmail.com']); // only the team's copy
  mails = fake();
  assert.equal((await post(ON, { kind: 'parent_invite', data: { recipients: ['a@b.co'] } })).ok, false);
  assert.equal((await post(ON, { kind: 'samples' })).ok, false);
  assert.equal((await post(ON, { kind: 'waitlist_join', data: { email: 'a@b.co' } }, { origin: 'https://evil.example' })).ok, false);
  fake({ admin: 'stranger@example.com' });
  assert.equal((await post(ON, { kind: 'parent_invite', data: { recipients: ['a@b.co'] }, idToken: 't' })).ok, false);
  assert.equal(mails.length, 0);
  mails = fake({ admin: 'fctofigh@gmail.com' });
  assert.equal((await post(off, { kind: 'samples', idToken: 't' })).ok, true);
  assert.deepEqual(mails.map((m) => m.to[0]), ['fctofigh@gmail.com', 'fctofigh@gmail.com']);
  assert.equal((await post(ON, { kind: 'parent_invite', data: { recipients: ['a@b.co'], message: 'Hi' }, idToken: 't' })).ok, true);
});

test('reminder wording', () => {
  const m = reminderEmail(sampleBooking('2027-01-02'), 'https://s');
  assert.equal(m.subject, 'Tomorrow at 1:00 PM: tutoring for Maya');
});
