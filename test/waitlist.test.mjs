// node --test   (no network: a tiny in-memory Firestore and Resend)
import test from 'node:test';
import assert from 'node:assert/strict';
import { firstSessionFor, lineFor, placeInLine } from '../src/waitlist.js';
import { offerSpots } from '../src/bot.js';
import worker from '../src/worker.js';

const at = (s) => Date.parse(s);
const ON = { RESEND_API_KEY: 'test', PARENT_EMAILS: 'on' };
const NOW = at('2027-01-05T15:00:00Z'); // Tuesday 10 AM Eastern
const HOUR = 3600_000;
const enc = (v) => (typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : v && typeof v === 'object' ? { mapValue: { fields: encAll(v) } } : { stringValue: v });
const encAll = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, enc(v)]));
const dec = (v) => ('integerValue' in v ? Number(v.integerValue) : Object.values(v)[0]);

function world({ sessions = {}, bookings = [], bounce = [], stale = [] }) {
  const mails = [];
  const rows = new Map(bookings.map((b) => [b.id, { ...b, v: 1 }]));
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    const reply = (x, status = 200) => new Response(JSON.stringify(x), { status });
    if (url.includes(':batchGet')) return reply(body.documents.map((n) => { const id = n.split('/').pop(); return sessions[id] ? { found: { name: n, fields: encAll(sessions[id]) } } : { missing: n }; }));
    if (url.includes(':runQuery')) {
      const { field, value } = body.structuredQuery.where.fieldFilter;
      return reply([...rows.values()].filter((b) => b[field.fieldPath] === dec(value)).map(({ id, v, ...f }) => ({ document: { name: `x/${id}`, createTime: '2026-12-01T00:00:00Z', updateTime: `v${v}`, fields: encAll(f) } })));
    }
    if (url.includes(':commit')) {
      const [w] = body.writes;
      const row = rows.get(w.update.name.split('/').pop());
      if (!row || stale.includes(row.id) || w.currentDocument.updateTime !== `v${row.v}`) return reply({}, 409);
      w.updateMask.fieldPaths.forEach((k) => { row[k] = dec(w.update.fields[k]); });
      row.v++;
      return reply({ writeResults: [{ updateTime: `v${row.v}` }] });
    }
    if (url.includes('resend.com')) {
      if (bounce.includes(body.to[0])) return reply({ message: 'bad address' }, 422);
      mails.push(body);
      return reply({ id: '1' });
    }
    throw new Error(`unexpected ${url}`);
  };
  return { mails, rows, run: (now = NOW, env = ON) => offerSpots(env, now, 'https://s', 0) };
}
const wait = (id, o = {}) => ({ id, type: 'mailing_list', status: 'waitlist', queued: true, timeKey: '14:00', time: '2:00 PM', dayOfWeek: 6, offerExpiresAt: 0, userId: id, parentName: `${id} Parent`, parentEmail: `${id}@example.com`, studentName: `${id} Kid`, grade: '3', subject: 'Math', createdAt: '2026-12-20T00:00:00Z', ...o });
const booked = (id, o = {}) => ({ id, type: 'tutoring', recurring: true, date: '2026-12-19', startDate: '2026-12-19', time: '2:00 PM', parentEmail: `${id}@example.com`, studentName: id, ...o });
const cap = (n) => ({ site_config: { defaultCapacity: n } });

test('the line is first come, first served', () => {
  const line = [wait('late', { createdAt: '2026-12-22T00:00:00Z' }), wait('early', { createdAt: '2026-12-21T00:00:00Z' }), wait('other', { timeKey: '15:00' }), wait('ended', { offerExpiresAt: NOW - 1 })];
  assert.deepEqual(lineFor(line, '14:00', NOW).map((e) => e.id), ['early', 'late']);
  assert.equal(placeInLine(line, line[0], NOW), 2);
  assert.equal(placeInLine(line, line[3], NOW), 0);
});

test('after Friday at 1 PM, offers are for the following open session', () => {
  assert.equal(firstSessionFor(6, { now: at('2027-01-08T17:59:00Z') }), '2027-01-09');
  assert.equal(firstSessionFor(6, { now: at('2027-01-08T18:00:00Z') }), '2027-01-16');
  assert.equal(firstSessionFor(6, { now: at('2026-12-24T15:00:00Z') }), '2027-01-09'); // the weeks off are skipped
  assert.equal(firstSessionFor(0, { now: NOW }), ''); // Sundays aren't running
});

test('one open spot goes to one family, once', async () => {
  const w = world({ sessions: cap(2), bookings: [booked('a'), wait('second', { createdAt: '2026-12-22T00:00:00Z' }), wait('first')] });
  assert.deepEqual(await w.run(), { offered: 1, expired: 0, failed: 0 });
  assert.deepEqual(w.mails.map((m) => m.to[0]), ['first@example.com']);
  assert.match(w.mails[0].text, /https:\/\/s\/book\?claim=first/);
  assert.match(w.mails[0].text, /until Wednesday, January 6 at 10:00\sAM/);
  assert.match(w.mails[0].text, /Saturday, January 9/);
  assert.equal(w.rows.get('first').offerDate, '2027-01-09');
  assert.equal((await w.run(NOW + HOUR)).offered, 0);
});

test('an unclaimed offer moves to the next family after 24 hours', async () => {
  const w = world({ sessions: cap(1), bookings: [wait('first'), wait('second', { createdAt: '2026-12-22T00:00:00Z' })] });
  await w.run();
  assert.equal((await w.run(NOW + 23 * HOUR)).offered, 0);
  assert.deepEqual(await w.run(NOW + 24 * HOUR), { offered: 1, expired: 1, failed: 0 });
  assert.equal(w.mails[1].to[0], 'second@example.com');
  assert.equal(w.rows.get('first').queued, false);
});

test('nothing is offered while the time is full', async () => {
  const w = world({ sessions: cap(2), bookings: [booked('a'), booked('b', { startDate: '2027-02-06', date: '2027-02-06' }), wait('first')] });
  assert.equal((await w.run()).offered, 0); // b starts later, but the weekly spot is theirs
  const skip = world({ sessions: cap(1), bookings: [booked('a', { cancelledDates: ['2027-01-09'] }), wait('first')] });
  assert.equal((await skip.run()).offered, 0); // skipping one week keeps the weekly spot
  const day = world({ sessions: { ...cap(4), '2027-01-09': { slots: { '2:00 PM': 1 } } }, bookings: [booked('a'), wait('first')] });
  assert.equal((await day.run()).offered, 0); // that day's own size wins
});

test('someone who can’t be emailed doesn’t hold up the line', async () => {
  const w = world({ sessions: cap(1), bookings: [wait('first'), wait('second', { createdAt: '2026-12-22T00:00:00Z' })], bounce: ['first@example.com'] });
  assert.deepEqual(await w.run(), { offered: 1, expired: 0, failed: 1 });
  assert.equal(w.rows.get('first').offerExpiresAt, 0);
  assert.equal(w.mails[0].to[0], 'second@example.com');
});

test('two timers can’t both offer the same spot', async () => {
  const w = world({ sessions: cap(1), bookings: [wait('first')], stale: ['first'] });
  assert.deepEqual(await w.run(), { offered: 0, expired: 0, failed: 1 });
  assert.equal(w.mails.length, 0);
});

test('nothing happens while parent emails are off', async () => {
  const w = world({ sessions: cap(1), bookings: [wait('first')] });
  assert.ok((await w.run(NOW, { ...ON, PARENT_EMAILS: 'off' })).skipped);
  assert.equal(w.rows.get('first').offerExpiresAt, 0);
  assert.equal(w.mails.length, 0);
});

test('the 15-minute timer runs the waitlist, and typed-in names are escaped', async () => {
  const w = world({ sessions: cap(1), bookings: [wait('first', { studentName: '<img src=x>' })] });
  await worker.scheduled({ cron: '*/15 * * * *', scheduledTime: NOW }, ON);
  assert.equal(w.mails.length, 1);
  assert.ok(!w.mails[0].html.includes('<img src=x>'));
});
