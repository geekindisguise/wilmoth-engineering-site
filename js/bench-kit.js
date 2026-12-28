// Parts bin for the 3D bench (js/bench.js): materials, fasteners, busbars,
// connectors and cables. Everything a cable can end in lives here, so no cable
// on the bench has to end in a bare box.
//
// Connectors are built along their own +x axis, pointing out of the enclosure.
// Each returns the point where its cable leaves, in scene coordinates.
import * as T from './vendor/three.js';

export const V = (x, y, z) => new T.Vector3(x, y, z);
const PI = Math.PI;
export const ACROSS = [0, 0, PI / 2], ALONG = [PI / 2, 0, 0], OUT = [0, 0, -PI / 2];
// Which way a connector faces: right, left, toward the viewer, away.
export const FACE = { right: 0, left: PI, front: -PI / 2, back: PI / 2 };

// ------------------------------------------------------------------ materials

function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}
const colour = t => { t.colorSpace = T.SRGBColorSpace; return t; };

export const std = (color, roughness, metalness = 0, more = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more });

let n = 7;
const noise = () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; };
const grain = canvasTexture(256, 256, (g, w, h) => { // cast and powder-coated surfaces
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    const v = 90 + noise() * 90 | 0;
    g.fillStyle = `rgba(${v},${v},${v},.5)`;
    g.beginPath(); g.arc(noise() * w, noise() * h, .6 + noise() * 1.5, 0, 7); g.fill();
  }
}, 2.2);

export const M = {
  coat: std(0x2c2926, .62, .25, { bumpMap: grain, bumpScale: .5 }),
  coatLid: std(0x3a3632, .55, .35, { bumpMap: grain, bumpScale: .5 }),
  cast: std(0x85837f, .5, .8, { bumpMap: grain, bumpScale: .9 }),
  castDark: std(0x484644, .52, .75, { bumpMap: grain, bumpScale: .9 }),
  anod: std(0x211f1d, .42, .65),
  alu: std(0x8d8c89, .4, .9),
  steel: std(0xc2c0bc, .26, 1), bolt: std(0x989692, .34, 1), dark: std(0x070707, .8),
  copper: std(0x80503a, .34, 1), wind: std(0xb0602e, .4, .85), brass: std(0xc2a059, .32, 1), tin: std(0xbdb8ae, .36, .95),
  hv: std(0xc24407, .46), hvDeep: std(0x8f3305, .55),
  black: std(0x232221, .46), blackMatte: std(0x121110, .78), rubber: std(0x0f0e0e, .88),
  gray: std(0x6a6c6e, .55), grayDark: std(0x3e4042, .55),
  panel: std(0x2a211c, .6, 0, { bumpMap: grain, bumpScale: .25 }),
  insulator: std(0x64241a, .42), ceramic: std(0xc4beb2, .55), nylon: std(0xb3ada1, .6),
  goldBody: std(0xb8892f, .36, .9), chip: std(0x111111, .45, .1), gold: std(0xd0a850, .3, 1),
  cell: std(0x35463f, .42, .35), cap: std(0x24303a, .38, .3), capTop: std(0xaaa69e, .35, .9),
  body: std(0x6b6a68, .38, .9), glass: std(0x040404, .12, .1), key: std(0x141312, .62),
};
// Copper that is part of the high-voltage path warms up a little when live.
export const liveCopper = () => std(0x80503a, .34, 1, { emissive: 0xff5a10, emissiveIntensity: 0 });

// ------------------------------------------------------------------ shapes

const shapes = new Map();
const memo = (k, make) => { if (!shapes.has(k)) shapes.set(k, make()); return shapes.get(k); };

function rounded(w, d, r, S = T.Shape) {
  const s = new S(), x = w / 2, z = d / 2, q = Math.max(.001, Math.min(r, x - .001, z - .001));
  s.moveTo(-x + q, -z); s.lineTo(x - q, -z); s.quadraticCurveTo(x, -z, x, -z + q);
  s.lineTo(x, z - q); s.quadraticCurveTo(x, z, x - q, z); s.lineTo(-x + q, z);
  s.quadraticCurveTo(-x, z, -x, z - q); s.lineTo(-x, -z + q); s.quadraticCurveTo(-x, -z, -x + q, -z);
  return s;
}
// A box with rounded corners and a soft bevel, standing on y = 0.
export const slab = (w, h, d, r = .05) => memo(['s', w, h, d, r].join(), () => {
  const b = Math.min(.018, h / 3, w / 5, d / 5);
  const g = new T.ExtrudeGeometry(rounded(w - 2 * b, d - 2 * b, Math.max(.002, r - b)), { depth: h - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: r > .04 ? 5 : 3 });
  g.rotateX(-PI / 2); g.translate(0, b, 0);
  return g;
});
// A flat ring with rounded corners: gaskets, flanges, bezels.
export const frameGeo = (w, h, d, t, r = .05) => memo(['f', w, h, d, t, r].join(), () => {
  const s = rounded(w, d, r);
  s.holes.push(rounded(w - 2 * t, d - 2 * t, Math.max(.01, r - t / 2), T.Path));
  const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 });
  g.rotateX(-PI / 2);
  return g;
});
const tubeGeo = (r2, r, h, seg) => memo(['c', r2, r, h, seg].join(), () => new T.CylinderGeometry(r2, r, h, seg));
const latheGeo = (pts, seg) => memo(['l', seg, ...pts.flat()].join(), () => {
  // Doubled points keep machined edges crisp.
  const out = [];
  pts.forEach((p, i) => { out.push(new T.Vector2(p[0], p[1])); if (i && i < pts.length - 1) out.push(new T.Vector2(p[0], p[1] + 1e-5)); });
  return new T.LatheGeometry(out, seg);
});

export function add(parent, geo, mat, x = 0, y = 0, z = 0, rot) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(...rot);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
export const box = (p, w, h, d, mat, x, y, z, r, rot) => add(p, slab(w, h, d, r), mat, x, y, z, rot);
export const cyl = (p, r, h, mat, x, y, z, rot, seg = 24, r2 = r) => add(p, tubeGeo(r2, r, h, seg), mat, x, y, z, rot);
export const turned = (p, pts, mat, x, y, z, rot, seg = 28) => add(p, latheGeo(pts, seg), mat, x, y, z, rot);
export const torus = (p, R, r, mat, x, y, z, rot, a = 10, b = 36) => add(p, memo(['t', R, r, a, b].join(), () => new T.TorusGeometry(R, r, a, b)), mat, x, y, z, rot);
export function sub(parent, x = 0, y = 0, z = 0, ry = 0) {
  const g = new T.Group();
  g.position.set(x, y, z); g.rotation.y = ry;
  parent.add(g);
  return g;
}
export function instances(g, geo, mat, spots) {
  const m = new T.InstancedMesh(geo, mat, spots.length), o = new T.Object3D();
  spots.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}
const tip = (g, x, y = 0, z = 0) => { g.updateWorldMatrix(true, false); return g.localToWorld(V(x, y, z)); };

// ------------------------------------------------------------------ fasteners

const TILT = { y: [0, 0, 0], x: [0, 0, -PI / 2], '-x': [0, 0, PI / 2], z: [PI / 2, 0, 0], '-z': [-PI / 2, 0, 0] };
// Socket-head cap screw, seated on a washer.
export function screw(p, x, y, z, axis = 'y', r = .032) {
  const g = sub(p, x, y, z); g.rotation.set(...TILT[axis]);
  cyl(g, r * 1.5, .008, M.bolt, 0, .004, 0, null, 16);
  cyl(g, r, r * 1.05, M.bolt, 0, .008 + r * .52, 0, null, 14, r * .94);
  cyl(g, r * .54, .003, M.dark, 0, .0095 + r * 1.05, 0, null, 6);
}
export const screws = (p, spots, axis, r) => spots.forEach(([x, y, z]) => screw(p, x, y, z, axis, r));

const THREAD = Array.from({ length: 15 }, (_, i) => [i % 2 ? .029 : .035, i * .0115]);
// Threaded stud with a washer and a hex nut.
export function stud(p, x, y, z, s = 1) {
  const g = sub(p, x, y, z, noise() * 1.2); g.scale.setScalar(s);
  cyl(g, .092, .012, M.steel, 0, .006, 0, null, 24);
  cyl(g, .078, .01, M.bolt, 0, .017, 0, null, 24);
  add(g, memo('nut', () => new T.CylinderGeometry(.066, .066, .052, 6)), M.steel, 0, .048, 0);
  cyl(g, .05, .004, M.steel, 0, .076, 0, null, 20);
  turned(g, [[0, 0], ...THREAD, [.022, .172], [0, .172]], M.bolt, 0, 0, 0, null, 14);
}
// Ribbed busbar insulator.
export function insulator(p, x, y, z, h, r = .1) {
  const pts = [[0, 0], [r, 0]];
  const ribs = Math.max(2, Math.round(h / .075));
  for (let i = 0; i < ribs; i++) { const a = h * i / ribs, b = h / ribs; pts.push([r, a + b * .5], [r * .74, a + b * .62], [r * .74, a + b * .95]); }
  pts.push([r * .86, h], [0, h]);
  turned(p, pts, M.insulator, x, y, z, null, 22);
}

// ------------------------------------------------------------------ copper

// A flat bar that follows a profile in its own x-y plane; bends are sharp
// press-brake bends. `at` is [x, y, z] of the first point, ry turns it.
export function strap(p, pts, width, mat, at = [0, 0, 0], ry = 0, t = .032) {
  const n = pts.length, up = [], down = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(n - 1, i + 1)];
    const dir = (q, r) => { const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [(r[0] - q[0]) / l, (r[1] - q[1]) / l]; };
    const u = i ? dir(a, b) : dir(b, c), v = i < n - 1 ? dir(b, c) : u;
    const mx = -u[1] - v[1], my = u[0] + v[0], k = 2 / (mx * mx + my * my) * t / 2;
    up.push([b[0] + mx * k, b[1] + my * k]); down.unshift([b[0] - mx * k, b[1] - my * k]);
  }
  const s = new T.Shape(), all = [...up, ...down];
  s.moveTo(...all[0]); all.slice(1).forEach(q => s.lineTo(...q));
  const b = .006, g = new T.ExtrudeGeometry(s, { depth: width - 2 * b, bevelEnabled: true, bevelSize: b * .6, bevelThickness: b, bevelSegments: 2 });
  g.translate(0, 0, -width / 2 + b);
  return add(p, g, mat, ...at, [0, ry, 0]);
}

const RING = memo('ring', () => {
  const s = new T.Shape();
  s.moveTo(.2, -.05); s.lineTo(.2, .05); s.lineTo(.085, .06);
  s.absarc(0, 0, .104, .6, 2 * PI - .6, false);
  s.lineTo(.2, -.05);
  const g = new T.ExtrudeGeometry(s, { depth: .02, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 1, curveSegments: 20 });
  g.rotateX(-PI / 2);
  return g;
});
// Crimped ring terminal on a stud, with heat-shrink over the barrel.
export function lug(p, x, y, z, ry, { s = 1, shrink = M.blackMatte, nut = true } = {}) {
  const g = sub(p, x, y, z, ry); g.scale.setScalar(s);
  add(g, RING, M.tin, 0, .004, 0);
  turned(g, [[0, 0], [.05, 0], [.062, .03], [.062, .1], [.05, .11], [.05, .125], [.062, .135], [.062, .16], [.05, .17], [.05, .185], [.062, .195], [.062, .27], [0, .27]], M.tin, .15, .058, 0, OUT, 20);
  turned(g, [[0, 0], [.072, 0], [.08, .02], [.086, .1], [.086, .2], [.08, .22], [0, .22]], shrink, .36, .058, 0, OUT, 20);
  if (nut) stud(g, 0, .024, 0);
  return tip(g, .56, .058);
}

// ------------------------------------------------------------------ connectors

const bootProfile = (r0, r1, len, ribs = 5) => {
  const pts = [[0, 0], [r0, 0], [r0, len * .16]];
  for (let i = 0; i < ribs; i++) {
    const a = len * (.18 + .8 * i / ribs), b = len * .8 / ribs, r = r0 + (r1 - r0) * (i + .5) / ribs;
    pts.push([r * .86, a], [r * .86, a + b * .4], [r, a + b * .45], [r * .985, a + b * .95]);
  }
  return [...pts, [r1 * .9, len], [0, len]];
};
export const boot = (p, r0, r1, len, x, y, z, rot = OUT) => turned(p, bootProfile(r0, r1, len), M.rubber, x, y, z, rot, 22);

// High-voltage bulkhead pair: gasket and flange with four screws, receptacle,
// keyed plug with a locking lever, knurled backshell and a moulded boot.
export function hvPlug(p, x, y, z, ry, s = 1, flange = M.alu) {
  const g = sub(p, x, y, z, ry); g.scale.setScalar(s);
  box(g, .41, .014, .41, M.rubber, 0, 0, 0, .05, OUT);
  box(g, .39, .032, .39, flange, .012, 0, 0, .05, OUT);
  for (const a of [-.15, .15]) for (const b of [-.15, .15]) screw(g, .044, a, b, 'x', .024);
  turned(g, [[0, 0], [.15, 0], [.15, .05], [.138, .055], [.138, .16], [0, .16]], M.hv, .04, 0, 0, OUT, 32);
  torus(g, .14, .012, M.rubber, .165, 0, 0, [0, PI / 2, 0], 8, 32);
  // Plug body: a rounded square with a key on top and grip ribs at the sides.
  box(g, .29, .25, .29, M.hv, .175, 0, 0, .075, OUT);
  box(g, .06, .34, .07, M.hv, .1, .145, 0, .015, OUT);
  for (const b of [-1, 1]) for (let i = 0; i < 4; i++) box(g, .16, .014, .012, M.hvDeep, .21 + i * .045, 0, b * .147, .004, OUT);
  // Locking lever: two arms on pivots and a cross bar.
  for (const b of [-1, 1]) {
    box(g, .055, .24, .022, M.gray, .2, .06, b * .165, .012, [0, 0, -PI / 2 + .24]);
    cyl(g, .034, .034, M.grayDark, .23, .035, b * .17, ALONG, 16);
  }
  box(g, .05, .36, .055, M.gray, .425, .118, -.18, .014, [PI / 2, 0, 0]);
  // Backshell with a knurled ring.
  turned(g, [[0, 0], [.13, 0], [.13, .03], [.115, .04], [.115, .11], [.1, .12], [0, .12]], M.black, .42, 0, 0, OUT, 28);
  for (let i = 0; i < 18; i++) { const a = i / 18 * 2 * PI; box(g, .014, .06, .014, M.black, .462, Math.sin(a) * .116, Math.cos(a) * .116, .003, [a, 0, -PI / 2]); }
  boot(g, .1, .082, .24, .53, 0, 0);
  return tip(g, .74);
}

// Threaded cable gland: hex body, dome nut, seal.
export function gland(p, x, y, z, ry, s = 1, mat = M.bolt) {
  const g = sub(p, x, y, z, ry); g.scale.setScalar(s);
  cyl(g, .14, .014, M.rubber, .007, 0, 0, OUT, 28);
  cyl(g, .135, .055, mat, .042, 0, 0, OUT, 6);
  turned(g, [[0, 0], [.1, 0], [.094, .008], [.1, .016], [.094, .024], [.1, .032], [.1, .05], [0, .05]], mat, .068, 0, 0, OUT, 26);
  cyl(g, .122, .075, mat, .145, 0, 0, OUT, 6);
  turned(g, [[0, 0], [.115, 0], [.112, .03], [.092, .062], [.082, .066], [0, .066]], mat, .18, 0, 0, OUT, 26);
  turned(g, [[0, 0], [.08, 0], [.074, .03], [0, .03]], M.rubber, .244, 0, 0, OUT, 22);
  return tip(g, .26);
}

// Sealed multi-way control connector with a lever and a wire cover.
export function multiway(p, x, y, z, ry, s = 1, w = .46) {
  const g = sub(p, x, y, z, ry); g.scale.setScalar(s);
  box(g, .27, .012, w + .1, M.rubber, 0, 0, 0, .04, OUT);
  box(g, .26, .03, w + .09, M.grayDark, .01, 0, 0, .04, OUT);
  for (const b of [-1, 1]) screw(g, .04, 0, b * (w / 2 + .012), 'x', .02);
  box(g, .17, .1, w - .07, M.black, .03, 0, 0, .035, OUT);
  box(g, .205, .15, w - .03, M.blackMatte, .11, 0, 0, .04, OUT);
  for (let i = 0; i < 6; i++) box(g, .012, .1, .018, M.black, .14, .1, -w / 2 + .1 + i * (w - .2) / 5, .004, OUT);
  box(g, .03, .13, w - .16, M.gray, .13, .112, 0, .01, OUT); // latch
  box(g, .18, .11, w - .1, M.black, .255, 0, 0, .06, OUT);   // wire cover
  boot(g, .078, .06, .15, .355, 0, 0);
  return tip(g, .49);
}

// A mated two-pin sealed connector in the Deutsch DT style: flanged grey
// receptacle, plug with a thumb latch, orange wedge and rear wire seal.
export function dt(p, x, y, z, ry, s = 1) {
  const g = sub(p, x, y, z, ry); g.scale.setScalar(s);
  box(g, .22, .025, .3, M.gray, 0, 0, 0, .03, OUT);
  for (const b of [-1, 1]) screw(g, .025, 0, b * .117, 'x', .018);
  box(g, .13, .13, .15, M.gray, .02, 0, 0, .02, OUT);
  box(g, .142, .02, .162, M.hvDeep, .148, 0, 0, .02, OUT);
  box(g, .16, .19, .18, M.gray, .165, 0, 0, .025, OUT);
  box(g, .022, .19, .075, M.grayDark, .13, .092, 0, .008, OUT);
  box(g, .03, .03, .085, M.grayDark, .29, .1, 0, .008, OUT);
  for (const b of [-1, 1]) for (let i = 0; i < 3; i++) box(g, .1, .012, .01, M.grayDark, .2 + i * .04, 0, b * .091, .003, OUT);
  box(g, .125, .04, .145, M.hvDeep, .352, 0, 0, .03, OUT);
  for (const b of [-1, 1]) cyl(g, .03, .03, M.rubber, .4, 0, b * .04, OUT, 14);
  return tip(g, .4);
}

// Locking wire-to-board header with its plug.
export function boardPlug(p, x, y, z, ry, ways = 4, s = 1) {
  const g = sub(p, x, y, z, ry), w = ways * .075 + .05; g.scale.setScalar(s);
  box(g, .16, .13, w, M.nylon, 0, 0, 0, .012);
  box(g, .1, .1, w - .04, M.nylon, .12, .015, 0, .012);
  box(g, .1, .016, .08, M.nylon, .09, .125, 0, .005);
  for (let i = 0; i < ways; i++) cyl(g, .022, .06, M.black, .185, .062, (i - (ways - 1) / 2) * .075, OUT, 10);
  return tip(g, .2, .062);
}

// ------------------------------------------------------------------ cables

// Straight runs with rounded corners, the way a harness is laid out.
export function route(points, radius = .28) {
  const p = points.map(q => q.isVector3 ? q.clone() : V(...q)), out = [p[0]];
  const line = (a, b) => { const k = Math.max(1, Math.round(a.distanceTo(b) / .35)); for (let i = 1; i <= k; i++) out.push(a.clone().lerp(b, i / k)); };
  let from = p[0];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1];
    const la = a.distanceTo(b), lc = b.distanceTo(c);
    const r = Math.min(radius, la * (i === 1 ? .9 : .5), lc * (i === p.length - 2 ? .9 : .5));
    const s = b.clone().lerp(a, r / la), e = b.clone().lerp(c, r / lc);
    if (from.distanceTo(s) > .01) line(from, s);
    for (let k = 1; k <= 7; k++) {
      const t = k / 7, u = 1 - t;
      out.push(V(0, 0, 0).addScaledVector(s, u * u).addScaledVector(b, 2 * u * t).addScaledVector(e, t * t));
    }
    from = e;
  }
  line(from, p.at(-1));
  return new T.CatmullRomCurve3(out.filter((q, i) => !i || q.distanceTo(out[i - 1]) > .004), false, 'centripetal');
}
// Rubber-lined P-clip screwed to the bench. The cable runs along x, or z.
export function clip(p, x, z, along, r) {
  const g = sub(p, x, 0, z, along === 'z' ? PI / 2 : 0), y = r + .022;
  cyl(g, r + .012, .1, M.rubber, 0, y, 0, OUT, 20);
  cyl(g, r + .02, .062, M.bolt, 0, y, 0, OUT, 22);
  box(g, .062, .012, .15, M.bolt, 0, .004, -r - .07, .01);
  screw(g, 0, .016, -r - .09, 'y', .024);
}
// Cable tie round a loom at a point on its curve.
export function tie(p, curve, u, r) {
  const g = sub(p); g.position.copy(curve.getPointAt(u));
  g.quaternion.setFromUnitVectors(V(0, 1, 0), curve.getTangentAt(u));
  cyl(g, r + .006, .026, M.blackMatte, 0, 0, 0, null, 16);
  box(g, .035, .03, .03, M.blackMatte, r + .012, -.015, 0, .006);
}

// ------------------------------------------------------------------ printing

export function decal(p, w, h, draw, x, y, z, rot = [-PI / 2, 0, 0], more = {}) {
  const map = colour(canvasTexture(Math.round(w * 300), Math.round(h * 300), draw));
  const m = add(p, new T.PlaneGeometry(w, h), std(0xffffff, .6, 0, { map, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, ...more }), x, y, z, rot);
  m.castShadow = false;
  return m;
}
export const warning = (g, w, h) => {
  g.fillStyle = '#e0a11b'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#15120e'; g.lineWidth = h * .05; g.strokeRect(h * .06, h * .06, w - h * .12, h * .88);
  const s = h * .62, x = h * .2, y = h * .19;
  g.lineJoin = 'round'; g.lineWidth = h * .06;
  g.beginPath(); g.moveTo(x + s / 2, y); g.lineTo(x + s, y + s * .92); g.lineTo(x, y + s * .92); g.closePath(); g.stroke();
  g.fillStyle = '#15120e'; g.beginPath();
  [[.54, .26], [.36, .6], [.49, .6], [.42, .86], [.64, .5], [.51, .5], [.6, .26]].forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](x + a * s, y + b * s));
  g.fill();
  g.font = `700 ${h * .25}px Archivo, Arial, sans-serif`; g.textBaseline = 'middle';
  g.fillText('HIGH', h * .98, h * .36, w - h * 1.12); g.fillText('VOLTAGE', h * .98, h * .65, w - h * 1.12);
};
export const etched = (text, size = .7) => (g, w, h) => {
  g.fillStyle = 'rgba(233,228,218,.8)'; g.font = `600 ${h * size}px Archivo, Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h * .54, w);
};
// Solder mask with traces, pads and part outlines.
const mask = colour(canvasTexture(1024, 640, (g, w, h) => {
  g.fillStyle = '#123027'; g.fillRect(0, 0, w, h);
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 120; i++) {
    let x = noise() * w, y = noise() * h;
    g.strokeStyle = noise() < .5 ? '#1d4a3b' : '#1a4335'; g.lineWidth = noise() < .15 ? 9 : 3;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 4; k++) { const l = 20 + noise() * 90, d = Math.floor(noise() * 8) * PI / 4; x += Math.cos(d) * l; y += Math.sin(d) * l; g.lineTo(x, y); }
    g.stroke();
    g.fillStyle = '#b8a46a'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
    g.fillStyle = '#0a1a15'; g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(226,222,210,.55)'; g.lineWidth = 2;
  for (let i = 0; i < 26; i++) g.strokeRect(noise() * w, noise() * h, 24 + noise() * 60, 16 + noise() * 40);
}));
const pcbTop = std(0xffffff, .5, .1, { map: mask, polygonOffset: true, polygonOffsetFactor: -1 });
// A populated board on brass standoffs. Its top is at y + .04.
export function pcb(p, w, d, x, y, z, { stand = .1, small = 24 } = {}) {
  const g = sub(p, x, y, z);
  box(g, w, .04, d, std(0x143328, .55), 0, 0, 0, .04);
  const top = add(g, new T.PlaneGeometry(w - .03, d - .03), pcbTop, 0, .0415, 0, [-PI / 2, 0, 0]); top.castShadow = false;
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const sx = a * (w / 2 - .08), sz = b * (d / 2 - .08);
    cyl(g, .038, stand, M.brass, sx, -stand / 2, sz, null, 6);
    cyl(g, .056, .003, M.gold, sx, .043, sz, null, 20);
    screw(g, sx, .042, sz, 'y', .026);
  }
  // Chip resistors and capacitors, all square to the board.
  for (let i = 0; i < small; i++) {
    const a = (noise() - .5) * (w - .34), b = (noise() - .5) * (d - .3), turn = noise() < .5, l = turn ? .022 : .044, k = turn ? .044 : .022;
    add(g, memo(`chip${turn}`, () => new T.BoxGeometry(l, .02, k)), M.tin, a, .052, b);
    add(g, memo(`chipb${turn}`, () => new T.BoxGeometry(turn ? l : l * .55, .022, turn ? k * .55 : k)), noise() < .5 ? M.chip : M.panel, a, .053, b);
  }
  return g;
}
// Quad flat package with leads.
export function qfp(p, s, x, y, z) {
  const k = Math.round(s / .036);
  box(p, s, .034, s, M.chip, x, y + .006, z, .008);
  cyl(p, .012, .002, M.grayDark, x - s * .36, y + .0415, z - s * .36, null, 10);
  const pin = memo('pin', () => new T.BoxGeometry(.034, .008, .014)), pin2 = memo('pin2', () => new T.BoxGeometry(.014, .008, .034));
  for (let i = 0; i < k; i++) {
    const t = (i - (k - 1) / 2) * .032;
    for (const b of [-1, 1]) { add(p, pin, M.tin, x + b * (s / 2 + .012), y + .006, z + t); add(p, pin2, M.tin, x + t, y + .006, z + b * (s / 2 + .012)); }
  }
}
// Radial electrolytic capacitor.
export function electrolytic(p, r, h, x, y, z) {
  turned(p, [[0, 0], [r, 0], [r, h * .1], [r * .94, h * .13], [r, h * .17], [r, h * .96], [r * .92, h], [0, h]], M.cap, x, y, z, null, 24);
  cyl(p, r * .8, .003, M.capTop, x, y + h + .001, z, null, 22);
  for (const a of [0, PI / 2]) box(p, r * 1.2, .002, .006, M.grayDark, x, y + h + .002, z, .001, [0, a, 0]);
}
// Toroidal inductor with real turns.
export function toroid(p, R, r, turns, x, y, z, rot) {
  const g = sub(p, x, y, z); if (rot) g.rotation.set(...rot);
  torus(g, R, r, M.grayDark, 0, 0, 0, ALONG, 12, 32);
  const loop = memo(['loop', r].join(), () => new T.TorusGeometry(r + .012, .013, 6, 18));
  for (let i = 0; i < turns; i++) { const a = i / turns * PI * 1.8; add(g, loop, M.wind, Math.cos(a) * R, 0, Math.sin(a) * R, [0, -a, 0]); }
  return g;
}

// ------------------------------------------------------------------ merging

// Hundreds of screws and pins would be hundreds of draw calls. This joins every
// fixed mesh under `root` that shares a material. Groups marked `moves` stay
// separate, and are merged inside themselves.
export function merge(root) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), bins = new Map(), moving = [];
  (function walk(o) {
    for (const c of o.children) {
      if (c.userData.moves) { moving.push(c); continue; }
      if (c.isMesh && !c.isInstancedMesh && !c.userData.keep) {
        const key = c.material.uuid + c.castShadow;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(c);
      }
      walk(c);
    }
  })(root);
  const m = new T.Matrix4(), v = V(0, 0, 0);
  for (const list of bins.values()) {
    if (list.length < 2) continue;
    let count = 0, size = 0;
    for (const { geometry: g } of list) { count += g.attributes.position.count; size += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2), index = new Uint32Array(size);
    let a = 0, b = 0;
    for (const mesh of list) {
      const g = mesh.geometry, { position: P, normal: N, uv: U } = g.attributes;
      m.multiplyMatrices(inv, mesh.matrixWorld);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m).toArray(pos, (a + i) * 3);
        v.fromBufferAttribute(N, i).transformDirection(m).toArray(nor, (a + i) * 3);
        uv[(a + i) * 2] = U.getX(i); uv[(a + i) * 2 + 1] = U.getY(i);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) index[b++] = a + g.index.getX(i);
      else for (let i = 0; i < P.count; i++) index[b++] = a + i;
      a += P.count;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.BufferAttribute(nor, 3));
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    g.setIndex(new T.BufferAttribute(index, 1));
    const one = new T.Mesh(g, list[0].material);
    one.castShadow = list[0].castShadow; one.receiveShadow = true;
    list.forEach(o => o.removeFromParent());
    root.add(one);
  }
  moving.forEach(merge);
}
