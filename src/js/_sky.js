// Site-wide night sky: a drifting nebula and a slowly turning galaxy of
// twinkling stars, drawn behind every page. On the home page a gold Spark
// star sits in the hero; as you scroll it shrinks and travels down the page,
// tracing a constellation behind it.
import {
  ACESFilmicToneMapping, AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Clock, Color, DirectionalLight, ExtrudeGeometry, Group, Line, LineBasicMaterial, MathUtils, Mesh, MeshPhysicalMaterial, PMREMGenerator, PerspectiveCamera, PlaneGeometry, PointLight, Points, SRGBColorSpace, Scene, ShaderMaterial, Shape, Sprite, SpriteMaterial, Vector2, Vector3, WebGLRenderer,
} from 'three';

function starShape(outer = 1, pinch = 0.16) {
  const s = new Shape();
  const pts = [[0, outer], [outer, 0], [0, -outer], [-outer, 0]];
  s.moveTo(...pts[0]);
  for (let i = 0; i < 4; i++) {
    const [x1, y1] = pts[(i + 1) % 4];
    const [x0, y0] = pts[i];
    // control point pulled toward the centre gives the logo's concave edges
    const cx = (x0 + x1) * pinch, cy = (y0 + y1) * pinch;
    s.quadraticCurveTo(cx, cy, x1, y1);
  }
  return s;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, 'rgba(255,214,102,1)');
  grd.addColorStop(0.25, 'rgba(255,170,0,0.45)');
  grd.addColorStop(1, 'rgba(255,140,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}


// The star's lighting and bloom modules. main.js starts fetching these at the same time as this
// file on the home page, so they don't wait for this chunk to load first.
export const loadStarModules = () => Promise.all([
  import('three/examples/jsm/environments/RoomEnvironment.js'),
  import('three/examples/jsm/postprocessing/EffectComposer.js'),
  import('three/examples/jsm/postprocessing/RenderPass.js'),
  import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
  import('three/examples/jsm/postprocessing/OutputPass.js'),
]);

export default async function start(host, mode = 'plain', starModules = null) {
  const withStar = mode === 'star';
  const small = matchMedia('(max-width: 900px)').matches || matchMedia('(pointer: coarse)').matches;
  const useComposer = withStar && !small;

  const renderer = new WebGLRenderer({
    alpha: false,
    antialias: withStar && !small,
    powerPreference: small ? 'default' : (withStar ? 'high-performance' : 'low-power'),
  });
  renderer.setClearColor(0x071843, 1);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1 : (withStar ? 1.5 : 1.25)));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = useComposer ? 0.95 : 1.1;
  host.appendChild(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0, 11);

  // --- background: deep navy gradient with drifting nebula ---
  const bgMat = new ShaderMaterial({
    depthWrite: false, depthTest: false,
    uniforms: { uTime: { value: 0 }, uAspect: { value: 1 }, uGlow: { value: 0 }, uPulse: { value: 99 }, uPulseAmp: { value: 0 }, uPulsePos: { value: new Vector2() }, uLift: { value: useComposer ? 0 : 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
    fragmentShader: `
      varying vec2 vUv; uniform float uTime; uniform float uAspect; uniform float uGlow; uniform float uPulse; uniform float uPulseAmp; uniform vec2 uPulsePos; uniform float uLift;
      // 2D simplex noise (Ashima Arts / Stefan Gustavson, MIT). Unlike grid value noise it has no
      // square cells, so the nebula reads as soft cloud rather than faint boxes.
      vec3 permute(vec3 x){ return mod(((x*34.0)+1.0)*x, 289.0); }
      float snoise(vec2 v){
        const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
        vec2 i = floor(v + dot(v, C.yy)); vec2 x0 = v - i + dot(i, C.xx);
        vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
        vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1;
        i = mod(i, 289.0);
        vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
        vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
        m = m*m; m = m*m;
        vec3 x = 2.0 * fract(p * C.www) - 1.0; vec3 h = abs(x) - 0.5; vec3 ox = floor(x + 0.5); vec3 a0 = x - ox;
        m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
        vec3 g; g.x = a0.x * x0.x + h.x * x0.y; g.yz = a0.yz * x12.xz + h.yz * x12.yw;
        return 130.0 * dot(m, g);
      }
      // each octave is rotated so no grid direction lines up
      float fbm(vec2 p){ float v=0.0, a=0.5; mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
        for(int i=0;i<5;i++){ v += a * (0.5 + 0.5 * snoise(p)); p = r * p * 2.03; a *= 0.5; } return v; }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main(){
        vec2 uv = vUv; vec2 p = vec2((uv.x-0.5)*uAspect, uv.y-0.5);
        vec3 top = vec3(0.012,0.04,0.11), bot = vec3(0.024,0.075,0.2);
        vec3 col = mix(bot, top, uv.y);
        float n = fbm(p*2.2 + vec2(uTime*0.012, -uTime*0.008));
        col += vec3(0.10,0.18,0.55) * smoothstep(0.5, 0.95, n) * 0.13 * (1.0 + uGlow * 1.2) * smoothstep(1.2, 0.0, length(p - vec2(0.45*uAspect*0.6, 0.15)));
        col += vec3(0.5,0.32,0.05) * smoothstep(0.6, 1.0, n) * 0.05 * (1.0 + uGlow * 3.0);
        // pages without the star's colour pass get the same lift here, so every page matches the home sky
        col *= 1.0 + 1.4 * uLift; // brighter, same rich blue
        // booking glow: a soft gold dawn rises from the bottom of the sky, higher and warmer
        // with each 30-minute block picked (uGlow = blocks picked / max blocks)
        float rise = mix(5.5, 2.2, uGlow);
        float dawn = uGlow * exp(-uv.y * rise) * (0.85 + 0.15 * sin(uTime * 0.6 + p.x * 2.0));
        col += vec3(0.56, 0.37, 0.08) * dawn * 0.62;
        // the whole sky warms toward gold: less blue, more yellow, everywhere
        // turn the blue toward gold at the same brightness, so picking times never darkens the page
        float lum = dot(col, vec3(0.3, 0.55, 0.15));
        col = mix(col, vec3(1.45, 1.05, 0.38) * lum * mix(1.9, 1.35, uGlow), 0.7 * uGlow);
        col += vec3(0.085, 0.062, 0.0) * uGlow;
        // each pick lets a soft swell of warm light bloom out from the slot and fade (no hard edge)
        float d = length(p - uPulsePos);
        float spread = 0.05 + uPulse * 0.16;
        float swell = exp(-d * d / spread) * smoothstep(0.0, 0.9, uPulse) * exp(-uPulse * 0.6);
        col += vec3(0.55, 0.4, 0.1) * swell * 0.1 * uPulseAmp;
        // a touch of dither so the dark gradient doesn't band into steps
        col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const bg = new Mesh(new PlaneGeometry(2, 2), bgMat);
  bg.frustumCulled = false;
  bg.renderOrder = -1;
  scene.add(bg);

  // --- galaxy particles ---
  const COUNT = withStar ? (small ? 1100 : 2800) : (small ? 800 : 1800);
  const pos = new Float32Array(COUNT * 3), col = new Float32Array(COUNT * 3), seed = new Float32Array(COUNT), size = new Float32Array(COUNT);
  const palette = [new Color(0xffd166), new Color(0xffffff), new Color(0x9cc8ff), new Color(0xffb300)];
  for (let i = 0; i < COUNT; i++) {
    const r = 2.2 + Math.pow(Math.random(), 0.7) * 9;
    const arm = (i % 3) * ((Math.PI * 2) / 3);
    const a = arm + r * 0.42 + (Math.random() - 0.5) * 0.9;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = (Math.random() - 0.5) * (0.5 + r * 0.08);
    pos[i * 3 + 2] = Math.sin(a) * r;
    const c = palette[Math.random() < 0.45 ? 1 : Math.random() < 0.5 ? 0 : Math.random() < 0.6 ? 2 : 3];
    col.set([c.r, c.g, c.b], i * 3);
    seed[i] = Math.random() * 100;
    size[i] = Math.random() < 0.06 ? 2.6 : 0.6 + Math.random() * 1.2;
  }
  const pGeo = new BufferGeometry();
  pGeo.setAttribute('position', new BufferAttribute(pos, 3));
  pGeo.setAttribute('color', new BufferAttribute(col, 3));
  pGeo.setAttribute('aSeed', new BufferAttribute(seed, 1));
  pGeo.setAttribute('aSize', new BufferAttribute(size, 1));
  const pMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, vertexColors: true,
    uniforms: { uTime: { value: 0 }, uPixel: { value: renderer.getPixelRatio() }, uDim: { value: 1 } },
    vertexShader: `
      attribute float aSeed; attribute float aSize; uniform float uTime; uniform float uPixel; uniform float uDim; varying vec3 vColor; varying float vTw;
      void main(){
        vColor = color;
        vTw = (0.45 + 0.55 * sin(uTime * (0.8 + fract(aSeed) * 2.2) + aSeed)) * uDim;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixel * (34.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vTw;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float d = length(c);
        float core = smoothstep(0.5, 0.0, d);
        float cross = max(smoothstep(0.06, 0.0, abs(c.x)) , smoothstep(0.06, 0.0, abs(c.y))) * smoothstep(0.5, 0.1, d) * 0.6;
        float a = (core * core + cross) * vTw;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor * a, a);
      }`,
  });
  const galaxy = new Points(pGeo, pMat);
  galaxy.rotation.x = 0.42;
  galaxy.rotation.z = -0.18;
  scene.add(galaxy);

  galaxy.position.set(1.5, -0.4, -3);

  const halo = glowTexture();

  // --- the spark and its constellation (home page only) ---
  let star, starGroup, glow, key, composer, bloom, trail, nodes = [], branches = [];
  const dot = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,250,230,1)'); grd.addColorStop(0.18, 'rgba(255,220,140,0.85)');
    grd.addColorStop(0.45, 'rgba(255,190,80,0.18)'); grd.addColorStop(1, 'rgba(255,190,80,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
  })();
  // a four-point glint with a soft core, for the sparkles that catch on the star's tips
  const glintTexture = () => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.globalCompositeOperation = 'lighter';
    const core = g.createRadialGradient(64, 64, 0, 64, 64, 26);
    core.addColorStop(0, 'rgba(255,255,255,1)'); core.addColorStop(0.3, 'rgba(255,236,180,0.5)'); core.addColorStop(1, 'rgba(255,210,110,0)');
    g.fillStyle = core; g.fillRect(0, 0, 128, 128);
    for (const turn of [0, Math.PI / 2]) {
      g.save(); g.translate(64, 64); g.rotate(turn); g.scale(1, 0.055);
      const ray = g.createRadialGradient(0, 0, 0, 0, 0, 62);
      ray.addColorStop(0, 'rgba(255,255,255,1)'); ray.addColorStop(0.35, 'rgba(255,240,200,0.6)'); ray.addColorStop(1, 'rgba(255,220,140,0)');
      g.fillStyle = ray; g.beginPath(); g.arc(0, 0, 62, 0, Math.PI * 2); g.fill(); g.restore();
    }
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
  };
  // where each sparkle sits on the star, how big it is, and when it twinkles
  const GLINTS = [[0.06, 0.98, 1.5, 0], [0.92, 0.04, 1.1, 2.3], [-0.3, 0.3, 0.8, 4.1], [0.1, -0.86, 0.95, 5.4]];
  const glints = [];
  const shine = { value: -3 };
  if (withStar) {
    const mods = await (starModules || (useComposer ? loadStarModules() : Promise.all([import('three/examples/jsm/environments/RoomEnvironment.js')])));
    const [{ RoomEnvironment }] = mods;
    const pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    starGroup = new Group();
    scene.add(starGroup);
    const geo = new ExtrudeGeometry(starShape(1.1, 0.13), {
      depth: 0.24, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.05, bevelSegments: 6, curveSegments: 40,
    });
    geo.center();
    star = new Mesh(geo, new MeshPhysicalMaterial({
      color: 0xf0ab1c, metalness: 0.82, roughness: 0.17, clearcoat: 1, clearcoatRoughness: 0.08,
      emissive: 0xff8a00, emissiveIntensity: useComposer ? 0.08 : 0.18, envMapIntensity: 1.35,
    }));
    // a band of light sweeps across the gold every few seconds, like a polished medal turning
    star.material.onBeforeCompile = (sh) => {
      sh.uniforms.uShine = shine;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vStarPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStarPos = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vStarPos; uniform float uShine;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float shineAt = vStarPos.x * 0.8 + vStarPos.y * 0.6 - uShine;
          totalEmissiveRadiance += vec3(1.0, 0.84, 0.5) * (exp(-shineAt * shineAt * 42.0) * 0.95 + exp(-shineAt * shineAt * 7.0) * 0.16);`);
    };
    starGroup.add(star);
    const glintMap = glintTexture();
    for (const [x, y, size, at] of GLINTS) {
      const g = new Sprite(new SpriteMaterial({ map: glintMap, blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0 }));
      g.position.set(x, y, 0.3);
      g.userData = { size, at };
      starGroup.add(g); glints.push(g);
    }
    glow = new Sprite(new SpriteMaterial({ map: halo, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: useComposer ? 0.16 : 0.28 }));
    glow.scale.setScalar(4.2);
    glow.position.z = -0.5;
    starGroup.add(glow);
    key = new DirectionalLight(0xfff0cc, 1.7); key.position.set(3, 4, 6); scene.add(key);
    const rim = new PointLight(0x6aa8ff, 14, 20); rim.position.set(-4, -2, 3); scene.add(rim);
    scene.add(new AmbientLight(0x3355aa, 0.6));

    const lineMat = () => new LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false });
    trail = new Line(new BufferGeometry(), lineMat());
    trail.geometry.setAttribute('position', new BufferAttribute(new Float32Array(3 * 12), 3));
    scene.add(trail);
    for (let i = 0; i < 7; i++) { // one dot per path point (5) and branch tip (2)
      const sp = new Sprite(new SpriteMaterial({ map: dot, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
      scene.add(sp); nodes.push(sp);
    }
    for (let i = 0; i < 2; i++) {
      const l = new Line(new BufferGeometry(), lineMat());
      l.geometry.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
      l.material.opacity = 0; scene.add(l); branches.push(l);
    }

    if (useComposer && mods.length >= 5) {
      const [, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = mods;
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new Vector2(1, 1), 0.26, 0.4, 0.88);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
    }
  }

  // Constellation, in screen fractions (-1..1). The star travels along PATH; BRANCH lines
  // hang off two of its stars and appear once the star has passed them.
  // After the hero the star keeps to the right-hand margin, clear of text, photos and the map.
  const PATH_WIDE = [[0.5, 0.0], [0.87, 0.5], [0.95, 0.14], [0.85, -0.18], [0.95, -0.5]];
  const PATH_TALL = [[0.0, 0.42], [0.86, 0.64], [0.93, 0.28], [0.85, -0.06], [0.94, -0.42]];
  const BRANCH_WIDE = [[1, [0.97, 0.78]], [4, [0.84, -0.42]]];
  const BRANCH_TALL = [[1, [0.96, 0.86]], [3, [0.95, 0.1]]];
  let path = [], branchPts = [];

  const renderScene = () => {
    if (composer) composer.render();
    else renderer.render(scene, camera);
  };

  // --- layout ---
  let W = 0, H = 0, halfH = 1;
  const footer = document.querySelector('.site-footer');
  const layout = () => {
    const nextW = Math.max(1, host.clientWidth);
    const nextH = Math.max(1, host.clientHeight);
    // On mobile, ignore height-only resizes caused by the browser URL bar collapsing/expanding while scrolling
    if (small && W > 0 && nextW === W) return;
    if (nextW === W && nextH === H) return;
    W = nextW; H = nextH;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    bgMat.uniforms.uAspect.value = W / H;
    if (withStar) {
      if (composer) {
        composer.setSize(W, H);
        bloom.resolution.set(W / 2, H / 2);
      }
      const hh = Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.position.z, hw = hh * camera.aspect;
      halfH = hh;
      const tall = W / H < 0.95;
      const toWorld = ([x, y]) => new Vector3(x * hw, y * hh, 0);
      path = (tall ? PATH_TALL : PATH_WIDE).map(toWorld);
      branchPts = (tall ? BRANCH_TALL : BRANCH_WIDE).map(([i, p]) => [i, toWorld(p)]);
      starGroup.userData.base = tall ? 0.62 : W < 1100 ? 0.78 : 1;
      nodes.forEach((n, i) => {
        const p = i < path.length ? path[i] : branchPts[i - path.length]?.[1];
        n.visible = Boolean(p) && i > 0;
        if (p) n.position.copy(p);
        n.scale.setScalar(i >= path.length ? 0.22 : 0.3);
      });
      branches.forEach((l, k) => {
        const [i, p] = branchPts[k];
        l.geometry.attributes.position.array.set([...path[i].toArray(), ...p.toArray()]);
        l.geometry.attributes.position.needsUpdate = true;
      });
    }
    renderScene();
  };
  layout();
  new ResizeObserver(layout).observe(host);

  // --- booking glow ('spark:glow' carries { level 0..1, x, y, added, subtle }) ---
  let dawn = 0, dawnTarget = 0, pulseT = 99;
  addEventListener('spark:glow', (e) => {
    const { level = 0, x, y, added, subtle = false } = e.detail || {};
    const lv = Math.max(0, Math.min(1, level));
    dawnTarget = subtle ? lv : (lv > 0 ? 0.45 + 0.55 * lv : 0);
    // only a pick starts a swell; unpicking or hovering just lets the glow ease smoothly
    if (x != null && added) {
      bgMat.uniforms.uPulsePos.value.set((x - 0.5) * (W / H), 0.5 - y);
      bgMat.uniforms.uPulseAmp.value = 1;
      pulseT = 0;
    }
  });

  // --- input ---
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let spin = 0;
  addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / innerHeight) * 2 - 1;
  }, { passive: true });
  document.querySelector('.hero')?.addEventListener('pointerdown', (e) => { if (!e.target.closest('a,button')) spin = 5; });

  const ease = (x) => x * x * (3 - 2 * x);
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const pointAt = (u) => {
    const i = Math.min(path.length - 2, Math.floor(u));
    return path[i].clone().lerp(path[i + 1], u - i);
  };

  // --- loop ---
  const clock = new Clock();
  let running = false, raf = 0, u = 0, angle = 0;
  let last = 0;
  const frame = (now) => {
    // inner pages only need a slow drift: about 30 fps is plenty
    if (!withStar && now - last < 32) { if (running) raf = requestAnimationFrame(frame); return; }
    last = now;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;
    const vh = innerHeight;
    const max = Math.max(vh, document.documentElement.scrollHeight - vh);
    const heroT = clamp(scrollY / (vh * 0.85));

    galaxy.rotation.y = t * 0.02 + scrollY * 0.00035;
    pMat.uniforms.uTime.value = t;
    dawn += (dawnTarget - dawn) * Math.min(1, dt * 0.9); // slow, gentle fade
    pulseT += dt;
    // a pick also makes the dawn surge for a moment, then settle at its new level
    const surge = 0; // (no overshoot: the glow just eases to its new level)
    bgMat.uniforms.uGlow.value = dawn;
    bgMat.uniforms.uPulse.value = pulseT;
    pMat.uniforms.uDim.value = (1 - heroT * 0.3) * (1 + dawn * 0.45 + surge * 1.2); // stars brighten with the dawn
    bgMat.uniforms.uTime.value = t;
    camera.position.x = pointer.x * 0.35;
    camera.position.y = -pointer.y * 0.25;

    if (withStar) {
      const restT = clamp((scrollY - vh * 0.85) / Math.max(1, max - vh * 0.85));
      const target = heroT < 1 ? ease(heroT) : 1 + restT * (path.length - 2);
      u += (target - u) * Math.min(1, dt * 5);
      const pos = pointAt(Math.min(u, path.length - 1.0001));
      const base = starGroup.userData.base;
      // near the end of the page, stay above the footer instead of sliding under it
      const ft = footer ? footer.getBoundingClientRect().top : vh;
      if (ft < vh) {
        const footerY = (0.5 - ft / vh) * 2 * halfH;
        // (and below the header when a phone's footer fills the screen)
        pos.y = Math.min(Math.max(pos.y, footerY + 0.5 * base), halfH * 0.74);
      }
      // when the footer takes over most of the screen (phones), fade the constellation away
      const keep = clamp((ft / vh - 0.3) / 0.3);
      // as the footer comes up, the line and dots let go and the star just hovers on its own
      const lines = keep * clamp((ft / vh - 0.62) / 0.33);
      starGroup.position.copy(pos);
      starGroup.position.y += Math.sin(t * 0.9) * 0.08 * Math.max(1 - clamp(u), 1 - lines);
      // the star sparks into view: grows from nothing with a slight overshoot
      const it = clamp(t / 0.9), back = 1 + 2.2 * Math.pow(it - 1, 3) + 1.2 * Math.pow(it - 1, 2);
      starGroup.scale.setScalar(base * back * (1 - 0.7 * ease(clamp(u)))); // same size all the way down, footer included
      starGroup.visible = true;

      spin *= 0.95;
      angle += dt * spin * 1.4;
      if (spin < 0.4) angle += (Math.round(angle / (Math.PI * 2)) * Math.PI * 2 - angle) * 0.04;
      star.rotation.y = angle + scrollY * 0.004 + Math.sin(t * 0.5) * 0.35 + pointer.x * 0.25;
      star.rotation.x = Math.sin(t * 0.6) * 0.1 - pointer.y * 0.25;
      star.rotation.z = Math.sin(t * 0.3) * 0.08;
      shine.value = -1.6 + ((t % 4.6) / 1.5) * 3.2; // sweeps for 1.5s, then rests off the star
      key.position.x = 3 + Math.sin(t * 0.8) * 2.2;
      const away = clamp(u);
      glints.forEach((g) => {
        const tw = Math.pow(Math.max(0, Math.sin(t * 1.15 + g.userData.at)), 10);
        g.material.opacity = tw * 0.95 * it;
        // relatively bigger once the star is small, so it still sparkles in the margin
        g.scale.setScalar(g.userData.size * (0.45 + 0.55 * tw) * (1 + away * 0.9));
      });
      glow.material.opacity = 0.16 + Math.sin(t * 1.6) * 0.03 + clamp(u) * 0.08;

      // trail: every passed star, then the star's current position
      const k = Math.floor(Math.min(u, path.length - 1.0001));
      const arr = trail.geometry.attributes.position.array;
      for (let i = 0; i <= k; i++) path[i].toArray(arr, i * 3);
      pos.toArray(arr, (k + 1) * 3);
      trail.geometry.attributes.position.needsUpdate = true;
      trail.geometry.setDrawRange(0, k + 2);
      trail.material.opacity = 0.62 * clamp(u * 3) * lines;

      nodes.forEach((n, i) => {
        const reached = i < path.length ? clamp((u - i + 0.2) * 4) : clamp((u - branchPts[i - path.length][0] - 0.3) * 3);
        n.material.opacity = (0.12 + reached * (0.6 + Math.sin(t * 2 + i) * 0.08)) * lines;
      });
      branches.forEach((l, k2) => { l.material.opacity = 0.4 * clamp((u - branchPts[k2][0] - 0.3) * 3) * lines; });
    }
    renderScene();
    if (running) raf = requestAnimationFrame(frame);
  };

  const play = () => { if (running) return; running = true; clock.getDelta(); raf = requestAnimationFrame(frame); };
  const pause = () => { running = false; cancelAnimationFrame(raf); };
  document.addEventListener('visibilitychange', () => (document.hidden || document.documentElement.classList.contains('a11y-reduce-motion') ? pause() : play()));
  window.addEventListener('spark:a11y-change', (e) => {
    if (e.detail?.reduceMotion) pause();
    else if (!document.hidden) play();
  });
  play();
  document.documentElement.classList.add('has-webgl');
  host.classList.add('is-ready');
}
