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

  const cta = header.querySelector('.header-cta');
  const mobileCta = header.querySelector('.nav-cta-mobile');
  const signInLink = header.querySelector('.header-signin');
  const mobileSignIn = header.querySelector('.nav-signin-mobile');
  header.querySelector('[data-profile]')?.remove();

  const onAccount = location.pathname.replace(/\/+$/, '') === '/account' || location.pathname.endsWith('/account.html');

  if (!user) {
    if (signInLink) signInLink.hidden = false;
    if (mobileSignIn) mobileSignIn.hidden = false;
    if (cta) {
      cta.hidden = false;
      cta.classList.remove('is-sessions');
      cta.textContent = 'Book a Session';
      cta.setAttribute('href', '/book');
    }
    if (mobileCta) {
      mobileCta.textContent = 'Book a Session';
      mobileCta.setAttribute('href', '/book');
    }
    return;
  }

  if (signInLink) signInLink.hidden = true;
  if (mobileSignIn) mobileSignIn.hidden = true;

  // Signed in: show "My Bookings" (-> /account#mine) if they have active sessions, otherwise "Book a Session" (-> /book)
  const hasBookings = Boolean(user.hasBookings);
  const ctaLabel = hasBookings ? 'My Bookings' : 'Book a Session';
  const ctaHref = hasBookings ? '/account#mine' : '/book';

  if (cta) {
    cta.hidden = false;
    cta.classList.add('is-sessions');
    cta.textContent = ctaLabel;
    cta.setAttribute('href', ctaHref);
  }
  if (mobileCta) {
    mobileCta.textContent = ctaLabel;
    mobileCta.setAttribute('href', ctaHref);
  }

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
        ${avatarHtml(user, 'profile-pic profile-pic-lg')}
        <div>
          <b>${esc(displayName)}</b>
          <small>${esc(user.email || (user.preview ? 'Preview Mode' : ''))}</small>
        </div>
      </div>
      <a role="menuitem" href="/book">Book a Session</a>
      <a role="menuitem" href="/account#workshops" data-portal-tab="workshops">Workshops</a>
      <a role="menuitem" href="/account#sat" data-portal-tab="sat">SAT Tutoring ($25/hr)</a>
      <a role="menuitem" href="/account#mine" data-portal-tab="mine">My Bookings</a>
      <a role="menuitem" href="/account#settings" data-portal-tab="settings">Settings &amp; Accessibility</a>
      ${isAdmin ? '<a role="menuitem" href="/account#admin" data-portal-tab="admin" class="profile-menu-admin">Admin Panel</a>' : ''}
      <button role="menuitem" type="button" data-profile-signout>Sign Out</button>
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

  if (onAccount && hasBookings) {
    [cta, mobileCta].forEach((el) => {
      el?.addEventListener('click', (e) => {
        e.preventDefault();
        setOpen(false);
        window.dispatchEvent(new CustomEvent('spark:close-menu'));
        window.dispatchEvent(new CustomEvent('spark:open-tab', { detail: { tab: 'mine' } }));
      }, { signal });
    });
  }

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
