// The mailing list. Everyone with an account or a booking is on it automatically, so only the
// people who left are written down: one record per address, in the bookings collection.
import { accountFrom, isEmail, optOutRecord, optOutRecords, saveOptOut } from './bot.js';

const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const norm = (email) => String(email || '').trim().toLowerCase();

const linkKey = async (env) => {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`spark-unsubscribe|${env.RESEND_API_KEY}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
};

/** A personal link. The address inside is encrypted, so it can't be read, guessed or swapped. */
export async function unsubscribeUrl(env, email, siteUrl) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await linkKey(env), new TextEncoder().encode(norm(email)));
  return `${siteUrl}/unsubscribe?t=${b64(new Uint8Array([...iv, ...new Uint8Array(sealed)]))}`;
}

async function emailFromLink(env, token) {
  if (!env.RESEND_API_KEY || typeof token !== 'string' || token.length > 600) return '';
  try {
    const bytes = unb64(token);
    const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await linkKey(env), bytes.slice(12));
    return new TextDecoder().decode(open);
  } catch {
    return '';
  }
}

/** Splits addresses into those who still want news and those who left. Throws if that can't be checked. */
export async function withoutOptOuts(emails) {
  const left = new Set((await optOutRecords()).map((r) => norm(r.parentEmail)));
  return emails.filter((e) => !left.has(norm(e)));
}

const masked = (email) => email.replace(/^(.)[^@]*/, '$1•••');

/** POST /api/mailing-list  { t or idToken, subscribed? }  reads the choice, or changes it when `subscribed` is given. */
export async function handleMailingList(request, env, origin, json) {
  const caller = request.headers.get('origin');
  if (caller && caller !== origin) return json({ ok: false, error: 'Not allowed.' }, 403);
  const body = await request.json().catch(() => null);
  const email = body?.t ? await emailFromLink(env, body.t) : norm((await accountFrom(body?.idToken))?.email);
  if (!isEmail(email)) return json({ ok: false, error: 'This link isn’t valid.' }, 403);
  try {
    if (typeof body.subscribed === 'boolean') {
      await saveOptOut(email, !body.subscribed);
      return json({ ok: true, email: masked(email), subscribed: body.subscribed, chosen: true });
    }
    const record = await optOutRecord(email);
    return json({ ok: true, email: masked(email), subscribed: !record?.unsubscribed, chosen: Boolean(record) });
  } catch {
    return json({ ok: false, error: 'The mailing list couldn’t be reached.' }, 502);
  }
}
