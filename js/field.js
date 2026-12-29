// The backdrop on the home page: a dark circuit board, seen at an angle, behind
// the hero and the apps. The WE mark is a board trace ending in a via, and this
// is the same idea at full size. The pointer works like a lamp over the copper,
// a few slow signals run along the traces, and a click sends one ripple out.
//
// It is decoration. It never listens to the wheel, never blocks a touch, stops
// when it is offscreen or the tab is hidden, and draws one still frame under
// prefers-reduced-motion. Without it the page is plain dark, which is fine.
import * as T from './vendor/three.js';

const stage = document.getElementById('stage');
const field = document.getElementById('field');
const CALM = matchMedia('(prefers-reduced-motion: reduce)');

// ------------------------------------------------------------------ routing

// Always the same board: a small seeded generator instead of Math.random.
let seed = 78;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pickOf = a => a[Math.floor(rnd() * a.length)];

const HALF_X = 88, HALF_Y = 60, CELL = .5;
const DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);

function layer() {
  const nx = HALF_X * 2 / CELL, ny = HALF_Y * 2 / CELL, used = new Uint8Array(nx * ny);
  const at = (x, y) => {
    const i = Math.floor((x + HALF_X) / CELL), j = Math.floor((y + HALF_Y) / CELL);
    return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i;
  };
  const free = (x, y) => { const k = at(x, y); return k >= 0 && !used[k]; };
  const mark = (x, y, r) => {
    for (let a = -r; a <= r; a += CELL) for (let b = -r; b <= r; b += CELL) { const k = at(x + a, y + b); if (k >= 0) used[k] = 1; }
  };
  return { free, mark };
}

// A bus is one centre line; its traces are parallel offsets with mitred bends.
function offset(pts, d) {
  const normals = pts.slice(1).map((q, i) => {
    const x = q[0] - pts[i][0], y = q[1] - pts[i][1], l = Math.hypot(x, y) || 1;
    return [-y / l, x / l];
  });
  return pts.map((p, i) => {
    const u = normals[Math.max(0, i - 1)], v = normals[Math.min(normals.length - 1, i)];
    const mx = u[0] + v[0], my = u[1] + v[1], k = 2 / (mx * mx + my * my);
    return [p[0] + mx * k * d, p[1] + my * k * d];
  });
}

function build() {
  const pos = [], info = [], kind = [], index = [];
  const vert = (x, y, z, a, b, c, d, k) => { pos.push(x, y, z); info.push(a, b, c, d); kind.push(k); return pos.length / 3 - 1; };
  const quad = (x, y, z, hw, hh, k, s) => { // vias and pads
    const i = vert(x - hw, y - hh, z, -1, -1, 0, s, k); vert(x + hw, y - hh, z, 1, -1, 0, s, k); vert(x + hw, y + hh, z, 1, 1, 0, s, k); vert(x - hw, y + hh, z, -1, 1, 0, s, k);
    index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const trace = (pts, w, z) => {
    let run = 0, len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const l = offset(pts, w / 2), r = offset(pts, -w / 2), s = rnd();
    pts.forEach((p, i) => {
      if (i) run += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      const a = vert(l[i][0], l[i][1], z, run, 1, len, s, 0); vert(r[i][0], r[i][1], z, run, -1, len, s, 0);
      if (i) index.push(a - 2, a - 1, a, a - 1, a + 1, a);
    });
    return s;
  };

  for (const z of [0, -2.2]) {
    const { free, mark } = layer();
    const seeds = [];
    if (!z) { // a few chip footprints; buses leave from their pads
      for (const [cx, cy, n] of [[20, 6, 14], [-12, -16, 10], [44, -14, 12], [-44, 14, 12], [4, 34, 12], [60, 22, 14], [-62, -20, 10], [16, -38, 12], [-28, 42, 12], [-6, 12, 8]]) {
        const h = n * .5 + .5;
        for (let i = 0; i < n; i++) for (let side = 0; side < 4; side++) {
          const t = i - (n - 1) / 2, s = side % 2 ? -1 : 1, v = side > 1;
          quad(cx + (v ? t : s * h), cy + (v ? s * h : t), z, v ? .16 : .42, v ? .42 : .16, 2, rnd());
        }
        for (let a = -h; a <= h; a += CELL) for (let b = -h; b <= h; b += CELL) mark(cx + a, cy + b, 0);
        for (let side = 0; side < 4; side++) seeds.push([cx + [h, 0, -h, 0][side] * 1.02, cy + [0, h, 0, -h][side] * 1.02, side * 2, n]);
      }
    }
    const run = (x, y, dir, n, home) => {
      const half = (n - 1) / 2, pts = [[x, y]], centre = [];
      let d = dir, px = x, py = y, total = 0;
      const goal = 16 + rnd() * 60;
      while (total < goal) {
        const step = (half + 1.4) * 1.2 + rnd() * 13, [dx, dy] = DIRS[d];
        let moved = 0;
        for (; moved < step; moved += CELL) {
          const cx = px + dx * (moved + CELL), cy = py + dy * (moved + CELL);
          let ok = true;
          for (let i = -half - .6; ok && i <= half + .6; i += CELL) ok = (total + moved < .8 && home) || free(cx - dy * i, cy + dx * i);
          if (!ok) break;
          centre.push([cx, cy, dx, dy]);
        }
        px += dx * moved; py += dy * moved; total += moved;
        if (moved > .1) pts.push([px, py]);
        if (moved < step) break;
        d = d === dir ? (dir + pickOf([1, 7])) % 8 : dir; // jog 45 degrees, then come back
      }
      if (total < 5 + half) return;
      const last = pts.at(-1), prev = pts.at(-2), tail = Math.hypot(last[0] - prev[0], last[1] - prev[1]);
      for (let i = 0; i < n; i++) {
        const o = offset(pts, i - half), e = o.at(-1), f = o.at(-2);
        // Ends step back one after another, the way a real bus breaks out.
        const back = Math.min(Math.max(0, tail - half * .9 - .8), (i % 2 ? .9 : 0) + i * .12), l = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1;
        const end = [e[0] - (e[0] - f[0]) / l * back, e[1] - (e[1] - f[1]) / l * back];
        o[o.length - 1] = end;
        const s = trace(o, z ? .26 : .2, z);
        quad(end[0], end[1], z, .42, .42, 1, s);
        if (!home) quad(o[0][0], o[0][1], z, .42, .42, 1, s);
      }
      for (const [cx, cy, dx, dy] of centre) for (let i = -half; i <= half; i += CELL) mark(cx - dy * i, cy + dx * i, .5);
    };
    for (const [x, y, d, n] of seeds) run(x, y, d, n, true);
    for (let i = 0; i < (z ? 130 : 1100); i++) {
      const n = pickOf(z ? [3, 4, 6] : i < 160 ? [4, 6, 8] : [1, 1, 2]);
      run((rnd() * 2 - 1) * HALF_X * .95, (rnd() * 2 - 1) * HALF_Y * .95, z ? pickOf([1, 3, 5, 7]) : pickOf([0, 0, 2, 4, 4, 6]), n, false);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('info', new T.BufferAttribute(new Float32Array(info), 4));
  g.setAttribute('kind', new T.BufferAttribute(new Float32Array(kind), 1));
  g.setIndex(new T.BufferAttribute(new Uint32Array(index), 1));
  return g;
}

// ------------------------------------------------------------------ drawing

const VERT = `
attribute vec4 info; attribute float kind;
varying vec4 vInfo; varying float vKind; varying vec3 vPos; varying float vDepth;
void main() {
  vInfo = info; vKind = kind; vPos = position;
  vec4 p = modelViewMatrix * vec4(position, 1.);
  vDepth = -p.z;
  gl_Position = projectionMatrix * p;
}`;
const FRAG = `
precision highp float;
varying vec4 vInfo; varying float vKind; varying vec3 vPos; varying float vDepth;
uniform float uTime, uNear, uFar; uniform vec3 uLamp; uniform vec3 uRing[3];
void main() {
  float cover, shine = 1.;
  if (vKind < .5) {
    float v = abs(vInfo.y), w = fwidth(vInfo.y);
    cover = clamp((1. - v) / max(w, 1e-4) + .5, 0., 1.);
    shine = mix(1.25, .8, vInfo.y * .5 + .5);
  } else if (vKind < 1.5) {
    float r = length(vInfo.xy), w = fwidth(r) * 1.2;
    cover = (1. - smoothstep(1. - w, 1., r)) * smoothstep(.46 - w, .46 + w, r);
    shine = 1.25;
  } else { cover = 1.; shine = 1.2; }

  float deep = step(vPos.z, -1.);
  float d = distance(vPos.xy, uLamp.xy);
  float lamp = exp(-d * d / 210.) * uLamp.z;
  float haze = 1. - smoothstep(uNear, uFar, vDepth);
  vec3 copper = vec3(.092, .079, .066) * shine;
  vec3 c = copper * (.36 + lamp * 1.5);

  // Slow signals on about one trace in ten.
  if (vKind < .5 && fract(vInfo.w * 57.) < .1) {
    float span = vInfo.z + 26., head = mod(uTime * (3.2 + 2.6 * vInfo.w) + vInfo.w * 900., span);
    float t = head - vInfo.x;
    float glow = step(0., t) * exp(-t * .62) * smoothstep(0., .25, t + .001);
    vec3 hue = fract(vInfo.w * 131.) < .62 ? vec3(.95, .377, .114) : vec3(.86, .82, .74);
    c += hue * glow * .8;
  }
  for (int i = 0; i < 3; i++) {
    float off = distance(vPos.xy, uRing[i].xy) - uRing[i].z * 15.;
    c += vec3(.62, .46, .34) * exp(-off * off * .55) * exp(-uRing[i].z * 1.5) * step(0., uRing[i].z) * .8;
  }
  c *= mix(1., .34, deep);
  gl_FragColor = vec4(c, cover * haze);
  #include <colorspace_fragment>
}`;

function start() {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x0e0d0c, 0);
  const canvas = renderer.domElement;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, 1, 200);
  const uniforms = {
    uTime: { value: 40 }, uNear: { value: 40 }, uFar: { value: 90 },
    uLamp: { value: new T.Vector3(12, 4, .8) },
    uRing: { value: [0, 1, 2].map(() => new T.Vector3(0, 0, -1)) },
  };
  scene.add(new T.Mesh(build(), new T.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide })));
  field.append(canvas);

  const TILT = .62;
  let GRID = 17; // the board leans away at the top
  let W = 0, H = 0, dist = 50;
  const lean = { x: 0, y: 0 }, leanGoal = { x: 0, y: 0 };
  const rest = new T.Vector3(13, 4, .85), lampGoal = rest.clone();
  function place() {
    const ax = TILT - lean.y * .035, ay = lean.x * .05;
    camera.position.set(Math.sin(ay) * dist, -Math.sin(ax) * dist, Math.cos(ax) * Math.cos(ay) * dist);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
  }
  function resize() {
    W = field.clientWidth; H = field.clientHeight;
    if (!W || !H) return;
    GRID = W < 700 ? 13 : 17;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(W, H);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    // One grid step is about GRID CSS pixels in the middle of the picture.
    dist = H / GRID / (2 * Math.tan(camera.fov * Math.PI / 360));
    uniforms.uNear.value = dist * .92; uniforms.uFar.value = dist * 1.62;
    rest.x = W / GRID * .22; rest.y = H / GRID * .16;
    if (CALM.matches) { uniforms.uLamp.value.copy(rest); }
    draw();
  }
  function draw() { place(); renderer.render(scene, camera); }

  const ray = new T.Raycaster(), mouse = new T.Vector2(), hit = new T.Vector3(), board = new T.Plane(new T.Vector3(0, 0, 1), 0);
  let active = false, next = 0;
  const locate = e => {
    const r = field.getBoundingClientRect();
    mouse.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    ray.setFromCamera(mouse, camera);
    return ray.ray.intersectPlane(board, hit);
  };
  stage.addEventListener('pointermove', e => {
    if (CALM.matches || !locate(e)) return;
    active = true;
    lampGoal.set(hit.x, hit.y, 1.05);
    leanGoal.x = mouse.x; leanGoal.y = mouse.y;
  }, { passive: true });
  stage.addEventListener('pointerleave', () => { active = false; leanGoal.x = leanGoal.y = 0; }, { passive: true });
  stage.addEventListener('pointerdown', e => {
    if (CALM.matches || !locate(e)) return;
    uniforms.uRing.value[next].set(hit.x, hit.y, 0);
    next = (next + 1) % 3;
  }, { passive: true });

  let running = false, visible = true, last = 0;
  function frame(ms) {
    if (!visible || document.hidden || CALM.matches) { running = false; last = 0; return; }
    const dt = last ? Math.min((ms - last) / 1000, .05) : .016, k = 1 - Math.exp(-3.2 * dt);
    last = ms;
    const t = uniforms.uTime.value += dt;
    // With no pointer the lamp drifts slowly over the open side of the board.
    if (!active) lampGoal.set(rest.x + Math.sin(t * .13) * 9, rest.y + Math.sin(t * .19) * 4, rest.z);
    uniforms.uLamp.value.lerp(lampGoal, k);
    lean.x += (leanGoal.x - lean.x) * k; lean.y += (leanGoal.y - lean.y) * k;
    for (const r of uniforms.uRing.value) if (r.z >= 0) r.z = r.z > 5 ? -1 : r.z + dt;
    draw();
    requestAnimationFrame(frame);
  }
  const wake = () => {
    if (CALM.matches) { lean.x = lean.y = 0; uniforms.uLamp.value.copy(rest); draw(); return; }
    if (!running && visible && !document.hidden) { running = true; requestAnimationFrame(frame); }
  };
  new ResizeObserver(resize).observe(field);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }).observe(field);
  document.addEventListener('visibilitychange', wake);
  CALM.addEventListener('change', wake);
  canvas.addEventListener('webglcontextlost', () => { visible = false; field.classList.remove('is-live'); });

  resize();
  wake();
  field.classList.add('is-live');
}

const webgl = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };
try { if (stage && field && webgl()) start(); } catch (err) {
  console.warn('The backdrop could not start. The page works without it.', err);
  field.replaceChildren();
}
