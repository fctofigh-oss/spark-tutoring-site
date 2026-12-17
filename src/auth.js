// Team dashboard sign-in: "Sign in with Google", then a signed session cookie.
//
// Setup (see README notes in wrangler.jsonc):
//   GOOGLE_CLIENT_ID  - OAuth client id from Google Cloud (not secret)
//   SESSION_SECRET    - long random string, `wrangler secret put SESSION_SECRET`
//   ADMIN_EMAILS      - comma-separated owner accounts, `wrangler secret put ADMIN_EMAILS`
// Owners can always sign in and can't be removed from the dashboard. Everyone else is
// added by a team member and stored in the `admins` table.

export const COOKIE = '__Host-spark_team';
// Team sessions are short because the dashboard shows families' details; family sessions just save bookings.
export const TEAM_SESSION_MS = 12 * 60 * 60 * 1000;
export const FAMILY_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const enc = new TextEncoder();

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const jsonPart = (s) => JSON.parse(new TextDecoder().decode(fromB64url(s)));

export const owners = (env) => String(env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);

// ---------- Google ID token ----------
let keyCache = { at: 0, keys: [] };
async function googleKeys(force = false) {
  if (!force && keyCache.keys.length && Date.now() - keyCache.at < 3600_000) return keyCache.keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error('Could not reach Google to check the sign-in.');
  keyCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  return keyCache.keys;
}

/** Checks a Google "Sign in with Google" credential and returns its claims, or throws. */
export async function verifyGoogleCredential(credential, clientId) {
  const parts = String(credential || '').split('.');
  if (parts.length !== 3) throw new Error('That sign-in didn’t come through. Please try again.');
  const header = jsonPart(parts[0]);
  const claims = jsonPart(parts[1]);
  if (header.alg !== 'RS256') throw new Error('Unexpected sign-in format.');
  let jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === header.kid); // Google rotates keys
  if (!jwk) throw new Error('Could not check that sign-in. Please try again.');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64url(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
  const now = Date.now() / 1000;
  if (!ok) throw new Error('That sign-in couldn’t be verified.');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)) throw new Error('That sign-in couldn’t be verified.');
  if (claims.aud !== clientId) throw new Error('That sign-in was meant for a different site.');
  if (!(claims.exp > now - 60) || (claims.nbf && claims.nbf > now + 60)) throw new Error('That sign-in expired. Please try again.');
  if (!claims.email || claims.email_verified !== true) throw new Error('Your Google account’s email isn’t verified.');
  return { email: String(claims.email).toLowerCase(), name: claims.name || '', picture: claims.picture || '' };
}

// ---------- session cookie ----------
async function hmac(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function makeSession(env, who, ttl = TEAM_SESSION_MS) {
  const body = b64url(enc.encode(JSON.stringify({ e: who.email, n: who.name, p: who.picture, x: Date.now() + ttl })));
  const sig = await crypto.subtle.sign('HMAC', await hmac(env.SESSION_SECRET), enc.encode(body));
  return `${body}.${b64url(sig)}`;
}

export const sessionCookie = (value, ttl = TEAM_SESSION_MS) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(ttl / 1000)}`;
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

/** Returns { email, name, picture } from a valid session cookie, or null. */
export async function readSession(request, env) {
  if (!env.SESSION_SECRET) return null;
  const raw = (request.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return null;
  const [body, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmac(env.SESSION_SECRET), fromB64url(sig), enc.encode(body));
    if (!ok) return null;
    const s = jsonPart(body);
    if (!(s.x > Date.now())) return null;
    return { email: s.e, name: s.n, picture: s.p };
  } catch {
    return null;
  }
}

/** Is this email allowed into the dashboard right now? (Checked on every request, so removal is instant.) */
export async function isApproved(env, email) {
  if (!email) return false;
  if (owners(env).includes(email)) return true;
  return Boolean(await env.DB.prepare('SELECT 1 FROM admins WHERE email = ?').bind(email).first());
}
