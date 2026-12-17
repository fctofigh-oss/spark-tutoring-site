// Header when signed in: a profile icon (with a small menu) in place of "Sign in".
// Team members also get a "Dashboard" tab; families get "My bookings".
const HINT = 'spark_team';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const onDashboard = () => location.pathname === '/admin';

function avatar(me, cls) {
  const initial = esc((me.name || me.email || '?').charAt(0).toUpperCase());
  return me.picture ? `<img class="${cls}" src="${esc(me.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="${cls} avatar-initial">${initial}</span>`;
}

function render(me) {
  const header = document.querySelector('[data-header]');
  if (!header) return;
  const signin = header.querySelector('.header-signin');
  const nav = header.querySelector('#site-nav');
  header.querySelector('[data-profile]')?.remove();
  nav?.querySelector('[data-dash-link]')?.remove();
  if (signin) signin.hidden = Boolean(me);
  if (!me) return;

  // Dashboard tab (team only), after the regular links.
  if (me.team) {
  const link = document.createElement('a');
  link.href = '/admin';
  link.dataset.dashLink = '';
  link.className = 'nav-dash';
  link.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z"/></svg>Dashboard';
  if (onDashboard()) link.setAttribute('aria-current', 'page');
  nav?.insertBefore(link, nav.querySelector('.nav-cta-mobile'));
  }

  // Profile icon with menu, where "Sign in" was.
  const wrap = document.createElement('div');
  wrap.className = 'profile';
  wrap.dataset.profile = '';
  wrap.innerHTML = `
    <button class="profile-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Account: ${esc(me.name || me.email)}">${avatar(me, 'profile-pic')}</button>
    <div class="profile-menu" role="menu" hidden>
      <div class="profile-who">${avatar(me, 'profile-pic profile-pic-lg')}<div><b>${esc(me.name || me.email.split('@')[0])}</b><small>${esc(me.email)}</small></div></div>
      <a role="menuitem" href="/account">My bookings</a>
      <a role="menuitem" href="/account#profile">Profile &amp; settings</a>
      <a role="menuitem" href="/book">Book a session</a>
      ${me.team ? '<a role="menuitem" href="/admin">Team dashboard</a>' : ''}
      <button role="menuitem" type="button" data-profile-signout>Sign out</button>
    </div>`;
  signin.after(wrap);
  const btn = wrap.querySelector('.profile-btn');
  const menu = wrap.querySelector('.profile-menu');
  const setOpen = (open) => { menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
  btn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(menu.hidden); if (!menu.hidden) menu.querySelector('a')?.focus(); });
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) setOpen(false); });
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setOpen(false); btn.focus(); } });
  menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
  wrap.querySelector('[data-profile-signout]').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    setTeamHeader(null);
    if (onDashboard() || location.pathname === '/account') location.reload();
  });
}

/** Called by the dashboard after sign-in (with the account) and sign-out (with null). */
export function setTeamHeader(me) {
  try { if (me) localStorage.setItem(HINT, JSON.stringify({ email: me.email, name: me.name || null, picture: me.picture || null, team: Boolean(me.team) })); else localStorage.removeItem(HINT); } catch { /* private mode */ }
  render(me);
}

export function initTeamHeader() {
  // Draw right away from the last known state (no flicker), then confirm with the server.
  let hint = null;
  try { hint = JSON.parse(localStorage.getItem(HINT) || 'null'); } catch { /* ignore */ }
  if (hint) render(hint);
  fetch('/api/auth/status', { credentials: 'same-origin', cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (!d) return; const me = d.signedIn ? d : null; if (JSON.stringify(me && { e: me.email, n: me.name, p: me.picture, t: Boolean(me.team) }) !== JSON.stringify(hint && { e: hint.email, n: hint.name, p: hint.picture, t: Boolean(hint.team) })) setTeamHeader(me); })
    .catch(() => {});
}
