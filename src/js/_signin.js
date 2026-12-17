// "Sign in with Google" (plus the local-only test sign-in), shared by /account and /admin.
// Markup: [data-google-btn] containing a [data-google-fallback] button, optional form[data-dev-login] with an email input,
// and a status element.
import { setTeamHeader } from './_team-header.js';

export function mountSignIn(root, { status, onSignedIn }) {
  const say = (msg) => { status.dataset.state = 'error'; status.textContent = msg; };
  const signIn = async (url, body) => {
    status.removeAttribute('data-state'); status.textContent = '';
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { say(d.error || 'Sign-in failed. Please try again.'); return; }
    setTeamHeader({ email: d.email, name: d.name, picture: d.picture, team: d.team });
    onSignedIn(d);
  };

  const dev = root.querySelector('[data-dev-login]');
  dev?.addEventListener('submit', (e) => { e.preventDefault(); signIn('/api/auth/dev', { email: dev.querySelector('input').value }); });

  const box = root.querySelector('[data-google-btn]');
  const fallback = root.querySelector('[data-google-fallback]');
  fetch('/api/auth/config').then((r) => r.json()).catch(() => ({})).then((cfg) => {
    if (dev) dev.hidden = !cfg.devLogin;
    if (!cfg.clientId) {
      fallback.onclick = () => say(cfg.devLogin
        ? 'Google sign-in needs a Google Client ID (GOOGLE_CLIENT_ID in wrangler.jsonc). Use the local test sign-in below for now.'
        : 'Google sign-in isn’t switched on yet. Please try again later.');
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => {
      google.accounts.id.initialize({ client_id: cfg.clientId, callback: (res) => signIn('/api/auth/google', { credential: res.credential }), ux_mode: 'popup' });
      box.innerHTML = '';
      google.accounts.id.renderButton(box, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
    };
    s.onerror = () => { fallback.onclick = () => say('Couldn’t load Google sign-in. Check your connection or ad blocker, then reload.'); };
    document.head.appendChild(s);
  });
}

export async function signOut() {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  setTeamHeader(null);
}

export const GOOGLE_BUTTON = `<div class="google-btn" data-google-btn>
  <button class="gbtn" type="button" data-google-fallback>
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
    <span>Sign in with Google</span>
  </button>
</div>
<form class="dev-login" data-dev-login hidden>
  <p class="hint">Local testing only: sign in as</p>
  <div class="inline-form"><input class="input" type="email" placeholder="name@gmail.com" aria-label="Email for test sign-in" required><button class="button button-sm" type="submit">Sign in</button></div>
</form>`;
