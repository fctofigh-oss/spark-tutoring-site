// The gold Spark star: shared by the desktop sky (_sky.js) and the phone hero (_hero-star.js).
import {
  AmbientLight, DirectionalLight, ExtrudeGeometry, Mesh, MeshPhysicalMaterial, PMREMGenerator, PointLight, Shape,
} from 'three';

function starShape(outer = 1, pinch = 0.16) {
  const s = new Shape();
  const pts = [[0, outer], [outer, 0], [0, -outer], [-outer, 0]];
  // Each edge is a curve pulled toward the centre, like the logo. It stops just short of the points, and a
  // tiny curve rounds each point off: a bevel on a perfectly sharp corner comes out chopped flat.
  const cut = 0.016;
  const edge = (i) => {
    const p = pts[i], q = pts[(i + 1) % 4];
    const c = [(p[0] + q[0]) * pinch, (p[1] + q[1]) * pinch];
    const at = (u, v) => [0, 1].map((k) => (1 - u) * (1 - v) * p[k] + (u + v - 2 * u * v) * c[k] + u * v * q[k]);
    return [at(cut, cut), at(cut, 1 - cut), at(1 - cut, 1 - cut)];
  };
  s.moveTo(...edge(0)[0]);
  for (let i = 0; i < 4; i++) {
    const [, mid, end] = edge(i);
    s.quadraticCurveTo(...mid, ...end);
    s.quadraticCurveTo(...pts[(i + 1) % 4], ...edge((i + 1) % 4)[0]);
  }
  return s;
}

export function makeStar(emissiveIntensity, fine = false) {
  const geo = new ExtrudeGeometry(starShape(1.13, 0.13), {
    depth: 0.24, bevelEnabled: true, bevelThickness: 0.1, bevelSize: fine ? 0.035 : 0.04, bevelSegments: fine ? 8 : 5, curveSegments: fine ? 40 : 24,
  });
  geo.center();
  return new Mesh(geo, new MeshPhysicalMaterial({
    color: 0xe3a018, metalness: 0.65, roughness: 0.28, clearcoat: 0,
    emissive: 0xff8a00, emissiveIntensity, envMapIntensity: 1.0,
  }));
}

export function starEnvironment(renderer, RoomEnvironment) {
  const pmrem = new PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(new RoomEnvironment(), 0.04);
  pmrem.dispose();
  return texture;
}

export function addStarLights(scene) {
  const key = new DirectionalLight(0xffe7b0, 1.25); key.position.set(3, 4, 6);
  const rim = new PointLight(0x6aa8ff, 14, 20); rim.position.set(-4, -2, 3);
  scene.add(key, rim, new AmbientLight(0x3355aa, 0.6));
}
