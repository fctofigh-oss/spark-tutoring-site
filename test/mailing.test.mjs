import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { unsubscribeUrl } from '../src/mailing.js';

const ENV = { RESEND_API_KEY: 'test', PARENT_EMAILS: 'off', SITE_URL: 'https://s' };

function fake({ account = null, down = false } = {}) {
  const saved = new Map();
  const mails = [];
  globalThis.fetch = async (url, init = {}) => {
    const body = JSON.parse(init.body);
    const reply = (x, status = 200) => new Response(JSON.stringify(x), { status });
    if (url.includes('accounts:lookup')) return account ? reply({ users: [{ email: account, emailVerified: true }] }) : reply({}, 400);
    if (url.includes('resend.com')) { mails.push(...[].concat(body)); return reply({ id: '1' }); }
    if (down) return reply({}, 503);
    if (url.includes(':commit')) { for (const w of body.writes) saved.set(w.update.name, w.update.fields); return reply({}); }
    if (url.includes(':batchGet')) return reply(body.documents.map((n) => (saved.has(n) ? { found: { name: n, fields: saved.get(n) } } : { missing: n })));
    if (url.includes(':runQuery')) return reply([...saved].filter(([, f]) => f.unsubscribed.booleanValue).map(([name, f]) => ({ document: { name, createTime: '2026-12-19T00:00:00Z', fields: f } })));
    throw new Error(`unexpected ${url}`);
  };
  return { saved, mails };
}
const post = async (path, body, headers = {}) => {
  const r = await worker.fetch(new Request(`https://s${path}`, { method: 'POST', headers, body: JSON.stringify(body) }), ENV);
  return { status: r.status, ...(await r.json()) };
};
const tokenIn = (url) => new URL(url).searchParams.get('t');

test('leaving and rejoining from an email link', async () => {
  const { saved } = fake();
  const url = await unsubscribeUrl(ENV, 'Ana@Example.com', 'https://s');
  assert.ok(!url.toLowerCase().includes('ana'));
  const t = tokenIn(url);
  assert.deepEqual(await post('/api/mailing-list', { t }), { status: 200, ok: true, email: 'a•••@example.com', subscribed: true, chosen: false });
  assert.equal(saved.size, 0); // looking changes nothing
  assert.equal((await post('/api/mailing-list', { t, subscribed: false })).subscribed, false);
  assert.equal((await post('/api/mailing-list', { t: tokenIn(await unsubscribeUrl(ENV, 'ana@example.com', 'https://s')) })).subscribed, false);
  assert.equal(saved.size, 1);
  await post('/api/mailing-list', { t, subscribed: true });
  assert.equal((await post('/api/mailing-list', { t })).subscribed, true);
});

test('only the owner of an address can change it', async () => {
  const { saved } = fake();
  const t = tokenIn(await unsubscribeUrl(ENV, 'ana@example.com', 'https://s'));
  const forged = tokenIn(await unsubscribeUrl({ RESEND_API_KEY: 'guess' }, 'ana@example.com', 'https://s'));
  for (const body of [{}, { t: 'nope' }, { t: forged }, { t: `${t.slice(0, -2)}AA` }, { t: ['x'] }, { idToken: 'bad' }]) {
    assert.equal((await post('/api/mailing-list', { ...body, subscribed: false })).status, 403);
  }
  assert.equal((await post('/api/mailing-list', { t, subscribed: false }, { origin: 'https://evil.example' })).status, 403);
  assert.equal(saved.size, 0);
});

test('the settings switch uses the signed-in address', async () => {
  fake({ account: 'Ana@example.com' });
  await post('/api/mailing-list', { idToken: 'x', subscribed: false });
  const t = tokenIn(await unsubscribeUrl(ENV, 'ana@example.com', 'https://s'));
  assert.equal((await post('/api/mailing-list', { t })).subscribed, false);
});

test('mass emails skip anyone who left and give everyone else their own link', async () => {
  const { mails } = fake({ account: 'fctofigh@gmail.com' });
  await post('/api/mailing-list', { t: tokenIn(await unsubscribeUrl(ENV, 'ana@example.com', 'https://s')), subscribed: false });
  const r = await post('/api/email', { kind: 'parent_invite', idToken: 'x', data: { recipients: ['Ana@example.com', 'bo@example.com', 'cy@example.com'], message: 'Hi' } });
  assert.deepEqual([r.sent, r.skipped, mails.map((m) => m.to[0])], [2, 1, ['bo@example.com', 'cy@example.com']]);
  const links = mails.map((m) => m.headers['List-Unsubscribe'].slice(1, -1));
  mails.forEach((m, i) => assert.ok(m.html.includes(links[i])));
  await post('/api/mailing-list', { t: tokenIn(links[1]), subscribed: false });
  const again = await post('/api/email', { kind: 'parent_invite', idToken: 'x', data: { recipients: ['ana@example.com', 'cy@example.com'], message: 'Hi' } });
  assert.deepEqual([again.ok, again.sent, again.skipped, mails.length], [true, 0, 2, 2]);
});

test('if the list can’t be checked, nothing is sent', async () => {
  const { mails } = fake({ account: 'fctofigh@gmail.com', down: true });
  assert.equal((await post('/api/email', { kind: 'parent_invite', idToken: 'x', data: { recipients: ['bo@example.com'] } })).status, 502);
  assert.equal(mails.length, 0);
});

test('booking emails carry the link too', async () => {
  const { mails } = fake({ account: 'fctofigh@gmail.com' });
  await post('/api/email', { kind: 'samples', idToken: 'x' });
  assert.equal(mails.length, 2);
  for (const m of mails) { assert.match(m.html, /\/unsubscribe\?t=/); assert.match(m.text, /\/unsubscribe\?t=/); }
});
