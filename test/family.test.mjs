import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { afterEach, test } from 'node:test';
import { useServerKey } from '../src/bot.js';
import { handleFamily } from '../src/family.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; useServerKey({}); });

const enc = (v) => (Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v });
const doc = (col, id, d) => ({ document: { name: `projects/p/databases/(default)/documents/${col}/${id}`, createTime: '2026-12-01T00:00:00Z', updateTime: '2026-12-01T00:00:00Z', fields: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, enc(v)])) } });
const token = 'a'.repeat(20);
const kid = { type: 'tutoring', recurring: true, date: '2027-01-09', time: '1:00 PM', timeKey: '13:00', studentName: 'Secretkid', parentName: 'Secretparent', parentEmail: 'secret@example.com', parentPhone: '410-555-0100', note: 'Private note', userId: 'u1', manageToken: token };
const wait = (userId, createdAt) => ({ type: 'mailing_list', status: 'waitlist', queued: true, timeKey: '13:00', offerExpiresAt: 0, userId, studentName: `Kid ${userId}`, parentEmail: `${userId}@example.com`, createdAt });
const DB = {
  bookings: { b1: kid, w1: wait('u1', 1), w2: wait('u2', 2) },
  sessions: { site_config: { type: 'config' }, '2027-01-09': { closed: false }, team_a: { name: 'Tutor' }, workshop_1: { title: 'W' }, log_1: { studentName: 'Secretkid' }, shift_1: { x: 'y' }, abc: { type: 'session_log', studentName: 'Secretkid' }, role_assignments: { byEmail: { 'mod@example.com': { role: 'mod' } } } },
};
function fakeDatabase(calls = []) {
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('oauth2')) return json({ access_token: 'server-token', expires_in: 3600 });
    const body = JSON.parse(init.body);
    if (String(url).includes('accounts:lookup')) return body.idToken === 'good' ? json({ users: [{ localId: 'u2', email: 'u2@example.com' }] }) : body.idToken === 'mod' ? json({ users: [{ localId: 'm', email: 'mod@example.com' }] }) : json({}, 400);
    if (String(url).includes(':commit')) return json({});
    const { from: [{ collectionId }], where } = body.structuredQuery;
    const f = where?.fieldFilter;
    const from = where?.compositeFilter?.filters.map((x) => x.fieldFilter.value.referenceValue.split('/').pop());
    return json(Object.entries(DB[collectionId]).filter(([id]) => !from || (id >= from[0] && id < from[1])).filter(([, d]) => !f || JSON.stringify(enc(d[f.field.fieldPath] ?? '')) === JSON.stringify(f.value)).map(([id, d]) => doc(collectionId, id, d)));
  };
  return calls;
}
const call = async (path, body, headers = {}) => {
  const url = new URL(path, 'https://spark.test');
  const r = await handleFamily(new Request(url, body ? { method: 'POST', body: JSON.stringify(body), headers } : { headers }), url, json);
  return r && { status: r.status, text: await r.clone().text(), ...(await r.json()) };
};

test('availability gives numbers and nothing about a family', async () => {
  fakeDatabase();
  const r = await call('/api/availability?date=2027-01-09');
  assert.equal(r.taken['13:00'], 1);
  assert.equal(r.taken['13:30'], 0);
  assert.equal(r.waiting['13:00'], 2);
  assert.doesNotMatch(r.text, /secret|kid|410|note|example/i);
  assert.equal((await call('/api/availability?date=x')).status, 400);
});

test('public lists leave out logs and roles', async () => {
  fakeDatabase();
  const r = await call('/api/public?kind=all');
  assert.deepEqual(r.docs.map((d) => d.id).sort(), ['2027-01-09', 'site_config', 'team_a', 'workshop_1']);
  assert.doesNotMatch(r.text, /Secretkid/);
  assert.equal((await call('/api/public?kind=toString')).status, 400);
  assert.equal((await call('/api/public?kind=logs')).status, 400);
});

test('a booking link shows its own booking, without phone, notes or account', async () => {
  const calls = fakeDatabase();
  const r = await call('/api/booking', { t: token });
  assert.equal(r.bookings[0].studentName, 'Secretkid');
  assert.doesNotMatch(r.text, /410|Private note|u1/);
  assert.ok(!calls.some((c) => c.url.includes(':commit')));
  assert.deepEqual((await call('/api/booking', { t: 'b'.repeat(20) })).bookings, []);
  assert.deepEqual((await call('/api/booking', { t: '' })).bookings, []);
});

test('cancelling by link deletes only that booking', async () => {
  const calls = fakeDatabase();
  await call('/api/booking', { t: token, cancel: true });
  const { writes } = JSON.parse(calls.find((c) => c.url.includes(':commit')).init.body);
  assert.deepEqual(writes.filter((w) => w.delete).map((w) => w.delete.split('/').pop()), ['b1']);
});

test('the waitlist needs a login and shows only your own entries', async () => {
  fakeDatabase();
  assert.equal((await call('/api/waitlist', { idToken: 'bad' })).status, 403);
  assert.equal((await call('/api/waitlist', {})).status, 403);
  const r = await call('/api/waitlist', { idToken: 'good' });
  assert.deepEqual(r.entries.map((e) => [e.id, e.place]), [['w2', 2]]);
  assert.doesNotMatch(r.text, /u1/);
});

test('only moderators get the day\'s students, without contact details', async () => {
  fakeDatabase();
  assert.equal((await call('/api/roster', { idToken: 'good', date: '2027-01-09' })).status, 403);
  assert.equal((await call('/api/roster', { idToken: 'bad', date: '2027-01-09' })).status, 403);
  const r = await call('/api/roster', { idToken: 'mod', date: '2027-01-09' });
  assert.deepEqual(r.bookings.map((b) => b.studentName), ['Secretkid']);
  assert.doesNotMatch(r.text, /Secretparent|secret@|410|Private note|aaaa|u1/);
});

test('other sites are turned away, and other addresses pass through', async () => {
  fakeDatabase();
  assert.equal((await call('/api/booking', { t: token }, { origin: 'https://evil.test' })).status, 403);
  assert.equal(await call('/api/other'), null);
});

test('the server signs in with its own key, once', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  useServerKey({ FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 's@p.test', private_key: privateKey }) });
  const calls = fakeDatabase();
  await call('/api/public?kind=team');
  await call('/api/public?kind=team');
  assert.equal(calls.filter((c) => c.url.includes('oauth2')).length, 1);
  assert.ok(calls.filter((c) => c.url.includes('firestore')).every((c) => c.init.headers.Authorization === 'Bearer server-token'));
});
