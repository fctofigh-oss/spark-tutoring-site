// Shared header profile icon & portal menu across every page.
// Syncs with account.js via localStorage key `spark_portal_user` and custom event `spark:auth-change`.
const PORTAL_USER_KEY = 'spark_portal_user';

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function avatarHtml(user, cls) {
  const initial = esc((user.name || user.email || '?').trim().charAt(0).toUpperCase());
  if (user.photoURL) {
    return `<img class="${cls}" src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer">`;
  }
  return `<span class="${cls} avatar-initial">${initial}</span>`;
}

export function getPortalUser() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PORTAL_USER_KEY) || 'null');
    if (parsed && parsed.preview) {
      localStorage.removeItem(PORTAL_USER_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setPortalUser(user) {
  try {
    if (user) {
      const prev = getPortalUser();
      const hasBookings = user.hasBookings !== undefined
        ? Boolean(user.hasBookings)
        : Boolean(prev && prev.email === user.email && prev.hasBookings);
      localStorage.setItem(
        PORTAL_USER_KEY,
        JSON.stringify({
          name: user.name || '',
          email: user.email || '',
          photoURL: user.photoURL || '',
          role: user.role || 'parent',
          hasBookings,
          preview: Boolean(user.preview),
        }),
      );
      renderPortalHeader({ ...user, hasBookings });
      return;
    } else {
      localStorage.removeItem(PORTAL_USER_KEY);
    }
  } catch {
    /* ignore storage errors */
  }
  renderPortalHeader(user);
}

let menuAbort = null;

export function renderPortalHeader(user) {
  const header = document.querySelector('[data-header]');
  if (!header) return;

  if (menuAbort) {
    menuAbort.abort();
    menuAbort = null;
  }

  document.documentElement.classList.toggle('signed-in', Boolean(user));
  const cta = header.querySelector('.header-cta');
  const signInLink = header.querySelector('.header-signin');
  const mobileSignIn = header.querySelector('.nav-signin-mobile');
  header.querySelector('[data-profile]')?.remove();

  const onAccount = location.pathname.replace(/\/+$/, '') === '/account' || location.pathname.endsWith('/account.html');

  if (!user) {
    if (signInLink) signInLink.hidden = false;
    if (mobileSignIn) mobileSignIn.hidden = false;
    return;
  }

  if (signInLink) signInLink.hidden = true;
  if (mobileSignIn) mobileSignIn.hidden = true;

  const isAdmin = user.role === 'admin';
  const displayName = user.name || (user.email ? user.email.split('@')[0] : 'Account');

  const wrap = document.createElement('div');
  wrap.className = 'profile';
  wrap.dataset.profile = '';
  wrap.innerHTML = `
    <button class="profile-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Open portal menu for ${esc(displayName)}" title="${esc(displayName)} · Open Portal">
      ${avatarHtml(user, 'profile-pic')}
    </button>
    <div class="profile-menu" role="menu" hidden>
      <div class="profile-who">
        <b>${esc(displayName)}</b>
        <small>${esc(user.email || (user.preview ? 'Preview Mode' : ''))}</small>
      </div>
      <a role="menuitem" href="/account" data-portal-tab="mine"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>Dashboard</a>
      <a role="menuitem" href="/book"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>Book a session</a>
      ${isAdmin ? '<a role="menuitem" href="/account#admin" data-portal-tab="admin"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 3.5h6v3H9zM9 12h6M9 16h4"/></svg>Admin panel</a>' : ''}
      <button role="menuitem" type="button" data-profile-signout><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h9"/></svg>Sign out</button>
    </div>
  `;

  if (cta) {
    cta.after(wrap);
  } else {
    header.querySelector('.header-inner')?.appendChild(wrap);
  }

  menuAbort = new AbortController();
  const { signal } = menuAbort;
  const btn = wrap.querySelector('.profile-btn');
  const menu = wrap.querySelector('.profile-menu');
  const setOpen = (open) => {
    if (open) window.dispatchEvent(new CustomEvent('spark:close-menu'));
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(menu.hidden);
  }, { signal });

  document.addEventListener('click', (e) => {
    if (!menu.hidden && !wrap.contains(e.target)) setOpen(false);
  }, { signal });

  window.addEventListener('spark:close-profile', () => setOpen(false), { signal });

  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      btn.focus();
    }
  }, { signal });

  menu.querySelectorAll('[data-portal-tab]').forEach((link) => {
    link.addEventListener('click', (e) => {
      setOpen(false);
      if (onAccount) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('spark:open-tab', { detail: { tab: link.dataset.portalTab } }));
      }
    }, { signal });
  });

  wrap.querySelector('[data-profile-signout]').addEventListener('click', () => {
    setOpen(false);
    if (onAccount) {
      window.dispatchEvent(new CustomEvent('spark:signout'));
    } else {
      setPortalUser(null);
      window.location.href = '/account#signout';
    }
  }, { signal });
}

export function initPortalHeader() {
  renderPortalHeader(getPortalUser());
  window.addEventListener('storage', (e) => {
    if (e.key === PORTAL_USER_KEY) {
      renderPortalHeader(getPortalUser());
    }
  });
}
