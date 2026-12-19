// Phones and tablets: the star lives in its own small canvas inside the hero. It is drawn at the
// screen's full resolution, scrolls away with the page like any other element, and stops when off screen.
import { ACESFilmicToneMapping, MathUtils, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { addStarLights, makeStar, starEnvironment } from './_star.js';

const SPAN = 3; // world units across the canvas; matches the size set for .hero-star in styles.css

export default async function heroStar(modules) {
  const hero = document.querySelector('.hero');
  if (!hero) return;
  const [{ RoomEnvironment }] = await (modules || Promise.all([import('three/examples/jsm/environments/RoomEnvironment.js')]));

  const box = document.createElement('span');
  box.className = 'hero-star';
  box.setAttribute('aria-hidden', 'true');
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 3));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  box.append(renderer.domElement);
  hero.prepend(box);

  const scene = new Scene();
  const camera = new PerspectiveCamera(2 * MathUtils.radToDeg(Math.atan(SPAN / 2 / 11)), 1, 0.1, 30);
  camera.position.z = 11;
  scene.environment = starEnvironment(renderer, RoomEnvironment);
  addStarLights(scene);
  const star = makeStar(0.1, true);
  scene.add(star);

  let size = 0, t = 0, last = 0, raf = 0, angle = 0, spin = 0, visible = true;
  const draw = () => {
    star.position.y = Math.sin(t * 0.9) * 0.08;
    const it = Math.min(1, t / 0.9); // sparks into view with a slight overshoot
    star.scale.setScalar(1 + 2.2 * (it - 1) ** 3 + 1.2 * (it - 1) ** 2);
    star.rotation.set(Math.sin(t * 0.6) * 0.1, angle + Math.sin(t * 0.5) * 0.35, Math.sin(t * 0.3) * 0.08);
    renderer.render(scene, camera);
  };
  const fit = () => {
    const next = Math.round(box.clientWidth);
    if (!next || next === size) return;
    size = next;
    renderer.setSize(size, size, false);
    draw();
  };
  await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
  fit();
  new ResizeObserver(fit).observe(box);

  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    if (now - last < (spin > 0.1 || t < 1 ? 12 : 30)) return; // 30 fps is plenty for a slow turn
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    t += dt;
    spin *= Math.exp(-3 * dt);
    angle += dt * spin * 1.4;
    if (spin < 0.4) angle += (Math.round(angle / (Math.PI * 2)) * Math.PI * 2 - angle) * Math.min(1, dt * 2.4);
    draw();
  };
  const update = () => {
    cancelAnimationFrame(raf);
    const calm = document.documentElement.classList.contains('a11y-reduce-motion');
    if (calm && t < 1) { t = 1; draw(); }
    if (visible && !document.hidden && !calm) { last = performance.now(); raf = requestAnimationFrame(frame); }
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); }).observe(box);
  document.addEventListener('visibilitychange', update);
  addEventListener('spark:a11y-change', () => setTimeout(update));
  hero.addEventListener('click', (e) => { if (!e.target.closest('a,button')) spin = 8; });
  update();
  box.classList.add('is-ready');
}
