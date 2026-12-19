import { getSession, fmtDay, fmtTime } from './_session.js';
import { initPortalHeader } from './_portal-header.js';
import { initA11y, getA11yPrefs } from './_a11y.js';

document.documentElement.classList.remove('no-js');
initA11y();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches || Boolean(getA11yPrefs().reduceMotion);

const isMobile = matchMedia('(max-width: 900px)').matches || matchMedia('(pointer: coarse)').matches;

/* ---------- header + menu ---------- */
const header = document.querySelector('[data-header]');
const toggle = header?.querySelector('.menu-toggle');
const nav = header?.querySelector('#site-nav');
initPortalHeader();
const onScroll = () => header?.classList.toggle('is-scrolled', scrollY > 12);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

const setMenu = (open) => {
  if (!toggle) return;
  if (open) window.dispatchEvent(new CustomEvent('spark:close-profile'));
  header.classList.toggle('menu-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.querySelector('.sr-only').textContent = open ? 'Close menu' : 'Menu';
  document.body.style.overflow = open ? 'hidden' : '';
};
toggle?.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
window.addEventListener('spark:close-menu', () => setMenu(false));
nav?.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && toggle?.getAttribute('aria-expanded') === 'true') { setMenu(false); toggle.focus(); }
});
matchMedia('(min-width: 921px)').addEventListener('change', () => setMenu(false));

/* ---------- scroll reveal (computers only: phones show everything straight away) ---------- */
const reveals = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window && !reduceMotion && !isMobile) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  reveals.forEach((el) => {
    // content already on screen at load shows at once instead of fading in a second time
    if (el.getBoundingClientRect().top < innerHeight * 0.9) el.classList.add('is-in', 'is-instant');
    else io.observe(el);
  });
} else reveals.forEach((el) => el.classList.add('is-in', 'is-instant'));

/* ---------- map: Google's map is heavy, so fetch it only when it is nearly in view ---------- */
document.querySelectorAll('iframe[data-src]').forEach((frame) => {
  const load = () => { frame.src = frame.dataset.src; frame.removeAttribute('data-src'); };
  if (!('IntersectionObserver' in window)) { load(); return; }
  new IntersectionObserver((entries, io) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load(); }
  }, { rootMargin: '500px' }).observe(frame);
});

/* ---------- night sky ---------- */
// The WebGL sky (three.js) runs on both desktop and mobile (star + galaxy).
// On phones the star is a small canvas of its own in the hero, and skips the bloom passes.
const sky = document.querySelector('[data-sky]');
const skyMode = document.body.dataset.skyMode;
let skyStarted = false;
const startSky = () => {
  if (skyStarted || !sky || navigator.connection?.saveData || !window.WebGL2RenderingContext) return;
  skyStarted = true;
  document.documentElement.classList.add('sky-3d');
  // Desktop home loads full PBR + bloom; mobile home loads lightweight RoomEnvironment only (zero bloom FBO flicker)
  const starModules = skyMode === 'star'
    ? (isMobile
      ? Promise.all([import('three/examples/jsm/environments/RoomEnvironment.js')])
      : Promise.all([
          import('three/examples/jsm/environments/RoomEnvironment.js'),
          import('three/examples/jsm/postprocessing/EffectComposer.js'),
          import('three/examples/jsm/postprocessing/RenderPass.js'),
          import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
          import('three/examples/jsm/postprocessing/OutputPass.js'),
        ]))
    : null;
  starModules?.catch(() => {});
  import('./_sky.js').then((m) => m.default(sky, skyMode, starModules)).catch(() => {
    skyStarted = false;
    document.documentElement.classList.remove('sky-3d');
  });
};

if (!reduceMotion) {
  // Let the page paint first. A page being prepared in the background waits until it is really opened.
  const begin = () => requestAnimationFrame(() => setTimeout(startSky, 0));
  if (document.prerendering) document.addEventListener('prerenderingchange', begin, { once: true });
  else begin();
} else {
  // Fallback: CSS night sky + static star stay visible immediately
  document.documentElement.classList.remove('sky-3d');
}

window.addEventListener('spark:a11y-change', (e) => {
  if (!e.detail?.reduceMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    startSky();
  }
});

/* ---------- hover/touch prefetch fallback for browsers without Speculation Rules ---------- */
if (!HTMLScriptElement.supports?.('speculationrules') && !navigator.connection?.saveData) {
  const prefetched = new Set();
  const warm = (e) => {
    const a = e.target?.closest?.('a[href]');
    if (!a || a.target === '_blank' || a.origin !== location.origin) return;
    const path = a.pathname;
    if (path === location.pathname || path.startsWith('/api/') || path.startsWith('/booking') || prefetched.has(path)) return;
    prefetched.add(path);
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'document';
    link.href = path;
    document.head.appendChild(link);
  };
  document.addEventListener('pointerenter', warm, true);
  document.addEventListener('touchstart', warm, { passive: true, capture: true });
}

/* ---------- live "next session" chips ---------- */
const chips = document.querySelectorAll('[data-next-session]');
if (chips.length) {
  getSession().then((s) => {
    let text;
    if (s.cancelled) text = `No session on ${fmtDay(s.sessionDate, true)}`;
    else if (!s.open) text = `Booking for ${fmtDay(s.nextSessionDate, true)} opens ${fmtDay(new Date(s.nextOpensAt), true, true)} at ${fmtTime(s.nextOpensAt)}`;
    else if (s.full) text = `${fmtDay(s.sessionDate, true)} is fully booked`;
    else text = `Next session: ${fmtDay(s.sessionDate)}, 1–5 PM`;
    chips.forEach((c) => {
      c.querySelector('[data-text]').innerHTML = text;
      c.hidden = false;
    });
  }).catch(() => chips.forEach((c) => { c.hidden = true; }));
}

/* ---------- photo lightbox ---------- */
const viewer = document.querySelector('.lightbox');
if (viewer) {
  const img = viewer.querySelector('img');
  const cap = viewer.querySelector('[data-caption]');
  const count = viewer.querySelector('[data-count]');
  let i = 0, last;
  const getItems = () => [...document.querySelectorAll('[data-gallery]')];
  const show = (n) => {
    const items = getItems();
    if (!items.length) return;
    i = (n + items.length) % items.length;
    const src = items[i].querySelector('img');
    img.src = src.src; // the full-size file, not the small one in the grid
    img.alt = src.alt;
    img.style.animation = 'none'; void img.offsetWidth; img.style.animation = '';
    cap.textContent = items[i].closest('figure')?.querySelector('figcaption')?.textContent || src.alt || '';
    count.textContent = `${i + 1} of ${items.length}`;
  };
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-gallery]');
    if (!btn) return;
    const items = getItems();
    const idx = items.indexOf(btn);
    if (idx < 0) return;
    last = btn;
    show(idx);
    viewer.showModal();
  });
  viewer.querySelector('[data-close]').addEventListener('click', () => viewer.close());
  viewer.querySelector('[data-prev]').addEventListener('click', () => show(i - 1));
  viewer.querySelector('[data-next]').addEventListener('click', () => show(i + 1));
  viewer.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(i - 1);
    if (e.key === 'ArrowRight') show(i + 1);
  });
  viewer.addEventListener('click', (e) => { if (e.target === viewer || e.target.classList.contains('lightbox-stage')) viewer.close(); });
  let x0 = null;
  viewer.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  viewer.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 50) show(i + (dx < 0 ? 1 : -1));
    x0 = null;
  });
  viewer.addEventListener('close', () => last?.focus());
}

/* ---------- copy email ---------- */
document.querySelectorAll('[data-copy-email]').forEach((btn) => btn.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(btn.dataset.copyEmail); btn.textContent = 'Copied ✓'; }
  catch { btn.textContent = btn.dataset.copyEmail; }
  setTimeout(() => { btn.textContent = 'Copy address'; }, 2200);
}));
