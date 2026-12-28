// The 3D bench on the home page: a typical EV drive system laid out on a dark
// bench, next to the devices the released apps run on. Drag to orbit, move the
// pointer to move the work lamp, pick a part to look at it, and use the
// buttons to put the system in a different state.
//
// It is an illustration. Nothing here shows a measured or made-up value: parts
// carry names only, and the device screens are real captures of the apps.
// The page never needs this script: without it, the still image stays.
import * as T from './vendor/three.js';

const root = document.getElementById('bench');
const view = document.getElementById('bench-view');
const CALM = matchMedia('(prefers-reduced-motion: reduce)');
const V = (x, y, z) => new T.Vector3(x, y, z);
const { lerp, clamp } = T.MathUtils;

// ---------------------------------------------------------------- words

const PARTS = {
  pack: ['Battery pack', 'Modules in series. The high-voltage source for everything else, and always live.'],
  bms: ['BMS', 'The battery management system reads every module and decides whether the contactors may close.'],
  sd: ['Service disconnect', 'Pull it and the high-voltage path is open, whatever the contactors are doing. It comes out before anyone works on the high-voltage side.'],
  fuse: ['HV fuse', 'Opens the pack’s positive lead if something downstream shorts.'],
  kpos: ['Contactor +', 'Closes last, once the DC link is close to pack voltage.'],
  kneg: ['Contactor −', 'Closes first, so precharge has a return path.'],
  pre: ['Precharge', 'A resistor that fills the DC link slowly. Closing straight into empty capacitors can weld the contacts.'],
  inv: ['Motor controller', 'Takes DC from the pack and drives the motor. The DC link, its capacitors, is inside: open the cases to see it.'],
  motor: ['Motor', 'Three orange phase cables in, one shaft out.'],
  dcdc: ['DC-DC', 'Steps pack voltage down to keep the 12 V battery charged.'],
  lv: ['12 V battery', 'Wakes the BMS and the controllers before any high voltage moves.'],
  chg: ['Charger', 'Turns AC from the station into DC for the pack.'],
  inlet: ['J1772 inlet', 'Where the station plugs in: AC power, plus the pilot signal.'],
  j1772: ['J1772 controller', 'My own charge controller: pilot signaling, relay control and safety interlocks on custom hardware.', '/projects/#j1772', 'About the controller'],
  cannery: ['CANnery', 'A native CAN bus analyzer for Mac and iPad. The screen is a real capture of its built-in Demo Bus.', '/apps/cannery/', 'See CANnery'],
  doodle: ['Doodle A Day', 'One tiny drawing a day, on iPhone and iPad. The screen is a real capture.', '/apps/doodle-a-day/', 'See Doodle A Day'],
  snap: ['Snap & Wind', 'A film-roll camera for iPhone. The screen is a real capture.', '/apps/snap-and-wind/', 'See Snap & Wind'],
};

// hv: which nets are live. flow: direction of travel along a net (+1 from the
// pack toward the loads). focus: labels to keep when space is short.
const LOADS = ['posInv', 'negInv', 'posDc', 'negDc', 'posChg', 'negChg'];
const STATES = {
  off: { note: 'Key off. Both contactors are open. Only the pack side is live.',
    hv: [], lv: [], flow: {}, focus: ['pack', 'sd', 'fuse', 'kpos', 'inv', 'motor', 'cannery'], cam: {} },
  pre: { note: 'Precharge. The negative contactor closes first, then the resistor fills the DC link slowly.',
    hv: ['preOut', ...LOADS], lv: ['lvBms', 'lvInv'], kneg: 1, can: .5,
    flow: { posPack: 1, posSd: 1, posFuse: 1, preIn: 1, preOut: 1, posInv: 1, negInv: -1, negPack: -1 },
    focus: ['pre', 'kneg', 'kpos', 'fuse', 'inv', 'bms'], cam: { yaw: .34, pitch: .74, dist: 11.5, at: [2.3, .2, -1.7] } },
  drive: { note: 'Drive. Both contactors are closed. The controller draws from the pack and turns the motor.',
    hv: ['preOut', ...LOADS, 'ph0', 'ph1', 'ph2'], lv: ['lvBms', 'lvInv', 'lvDc'], kpos: 1, kneg: 1, can: .6, spin: 1,
    flow: { posPack: 1, posSd: 1, posFuse: 1, posInv: 1, negInv: -1, negPack: -1, posDc: .5, negDc: -.5, ph0: 1.5, ph1: 1.5, ph2: 1.5, lvDc: 1 },
    focus: ['motor', 'inv', 'pack', 'kpos', 'dcdc', 'lv'], cam: { yaw: .5, pitch: .52, dist: 14, at: [2.6, .2, -.4] } },
  charge: { note: 'Charge. The pilot signal tells the car how much current it may draw. The charger fills the pack through the same contactors.',
    hv: ['preOut', ...LOADS, 'ac'], lv: ['lvBms', 'lvInv', 'lvDc', 'pilot0', 'pilot1'], kpos: 1, kneg: 1, can: .6,
    flow: { ac: 1, posChg: -1, negChg: 1, posFuse: -1, posSd: -1, posPack: -1, negPack: 1, posDc: .5, negDc: -.5, lvDc: 1, pilot0: 1, pilot1: 1 },
    focus: ['inlet', 'j1772', 'chg', 'pack', 'kpos', 'sd'], cam: { yaw: -.34, pitch: .66, dist: 14, at: [-2.6, 0, .5] } },
  signals: { note: 'Signals. The controllers talk over CAN, two twisted wires shared by all of them. CANnery reads that bus.',
    hv: ['preOut', ...LOADS], lv: ['lvBms', 'lvInv', 'lvDc'], kpos: 1, kneg: 1, can: 1, quiet: 1, flow: { lvDc: .5 },
    focus: ['cannery', 'bms', 'inv', 'chg', 'lv'], cam: { yaw: -.12, pitch: .62, dist: 12.5, at: [-1.3, .1, 1] } },
  service: { note: 'Service. With the service disconnect pulled, the high-voltage path is open ahead of the fuse.',
    hv: [], lv: [], pulled: 1, flow: {}, focus: ['sd', 'fuse', 'pack', 'kpos', 'kneg'], cam: { yaw: .3, pitch: .6, dist: 10, at: [.4, .4, -1.9] } },
};
// The pack side of the contactors never goes dead.
const ALWAYS = ['posPack', 'negPack'];
const FED = ['posSd', 'posFuse', 'preIn'];

function start() {
  // ---------------------------------------------------------------- renderer

  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping; // keeps the orange orange
  renderer.toneMappingExposure = 1.32;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.setClearColor(0x0e0d0c, 1);
  let ratio = Math.min(devicePixelRatio || 1, 2);
  renderer.setPixelRatio(ratio);
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'An interactive 3D bench with a typical electric car drive system and three devices running the apps. Use the left and right arrow keys to turn it.');

  const scene = new T.Scene();
  scene.fog = new T.Fog(0x0e0d0c, 17, 34);
  const camera = new T.PerspectiveCamera(28, 2, .5, 80);

  // Reflections come from three soft boxes, like lights over a real bench.
  {
    const studio = new T.Scene();
    studio.add(new T.Mesh(new T.SphereGeometry(30, 16, 12), new T.MeshBasicMaterial({ color: 0x0b0a09, side: T.DoubleSide })));
    const strip = (w, h, x, y, z, c, k) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m);
    };
    strip(14, 5, -3, 11, -5, 0xfff2e4, 7);
    strip(4, 9, -14, 5, 3, 0xffe6cf, 4);
    strip(3, 9, 14, 4, -4, 0xcfdcf0, 3);
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(studio, .03).texture;
    scene.environmentIntensity = .95;
    pmrem.dispose();
  }
  scene.add(new T.HemisphereLight(0xfff1df, 0x1a1613, .55));
  const key = new T.SpotLight(0xfff3e6, 700, 40, .62, .7, 2);
  key.position.set(-5, 13, 7);
  key.target.position.set(0, 0, -.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.bias = -.0004;
  key.shadow.normalBias = .02;
  key.shadow.camera.near = 5; key.shadow.camera.far = 28;
  scene.add(key, key.target);
  // The work lamp follows the pointer.
  const lamp = new T.PointLight(0xffe6cf, 20, 10, 1.7);
  lamp.position.set(1, 2.3, 1);
  scene.add(lamp);

  // ---------------------------------------------------------------- materials and shapes

  const std = (color, roughness, metalness = 0, more = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const M = {
    shell: std(0x3b3630, .46, .5), dark: std(0x1c1916, .6, .3), rubber: std(0x0d0c0b, .9),
    steel: std(0xa39a8e, .32, .95), copper: std(0xb8713f, .32, 1), foil: std(0x7d756b, .42, .8),
    pcb: std(0x15241f, .55, .15), chip: std(0x0c0c0c, .5, .1), gold: std(0xc9a050, .35, 1),
    ceramic: std(0xcdc4b4, .75), orange: std(0xa8480e, .6), cell: std(0x3a352f, .4, .7),
    wind: std(0xa65a2c, .45, .85), glass: std(0x050505, .08, .2), body: std(0x57524b, .34, .85),
  };
  const shapes = new Map();
  // A box with rounded corners and a soft bevel, standing on y = 0.
  function slab(w, h, d, r = .07) {
    const k = [w, h, d, r].join();
    if (shapes.has(k)) return shapes.get(k);
    const b = Math.min(.028, h / 3, r / 2), x = w / 2 - b, z = d / 2 - b, q = Math.max(.001, r - b);
    const s = new T.Shape();
    s.moveTo(-x + q, -z); s.lineTo(x - q, -z); s.quadraticCurveTo(x, -z, x, -z + q);
    s.lineTo(x, z - q); s.quadraticCurveTo(x, z, x - q, z); s.lineTo(-x + q, z);
    s.quadraticCurveTo(-x, z, -x, z - q); s.lineTo(-x, -z + q); s.quadraticCurveTo(-x, -z, -x + q, -z);
    const g = new T.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 6 });
    g.rotateX(-Math.PI / 2); g.translate(0, b, 0);
    shapes.set(k, g);
    return g;
  }
  function add(parent, geo, mat, x = 0, y = 0, z = 0, rot) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rot) m.rotation.set(...rot);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const box = (p, w, h, d, mat, x, y, z, r) => add(p, slab(w, h, d, r), mat, x, y, z);
  const cyl = (p, r, h, mat, x, y, z, rot, seg = 28, r2 = r) => add(p, new T.CylinderGeometry(r2, r, h, seg), mat, x, y, z, rot);
  const ACROSS = [0, 0, Math.PI / 2], ALONG = [Math.PI / 2, 0, 0];

  // ---------------------------------------------------------------- bench top

  {
    // One threaded hole per half unit, like an optical table.
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#1b1916'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#2f2b26'; g.beginPath(); g.arc(64, 64, 10, 0, 7); g.fill();
    g.fillStyle = '#060505'; g.beginPath(); g.arc(64, 64, 7.4, 0, 7); g.fill();
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace; map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(2, 2); map.anisotropy = 8;
    const top = add(scene, slab(16.4, .5, 9.2, .35), std(0xffffff, .58, .35, { map }), 0, -.5, 0);
    top.castShadow = false;
    for (const x of [-7.8, 7.8]) for (const z of [-4.2, 4.2]) cyl(scene, .09, .03, M.steel, x, .012, z);
  }

  // ---------------------------------------------------------------- parts

  const parts = {};   // id -> { g, top, r }
  const lids = [];
  function part(id, x, z, r, top) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.userData.id = id;
    scene.add(g);
    parts[id] = { g, top, r, lift: 0, home: V(x, 0, z) };
    return g;
  }
  // A lid hinged on its back edge.
  function lid(g, w, h, d, y, mat, dress) {
    const p = new T.Group();
    p.position.set(0, y, -d / 2);
    g.add(p);
    box(p, w, h, d, mat, 0, 0, d / 2);
    dress?.(p, d / 2, h);
    lids.push({ p, delay: lids.length * .06 });
  }
  const tub = (g, w, h, d, mat) => { // open-topped case: floor and four walls
    const t = .07;
    box(g, w, t, d, mat);
    box(g, w, h, t, mat, 0, 0, d / 2 - t / 2, .03); box(g, w, h, t, mat, 0, 0, -d / 2 + t / 2, .03);
    box(g, t, h, d, mat, w / 2 - t / 2, 0, 0, .03); box(g, t, h, d, mat, -w / 2 + t / 2, 0, 0, .03);
  };
  const instances = (g, geo, mat, spots) => {
    const m = new T.InstancedMesh(geo, mat, spots.length), o = new T.Object3D();
    spots.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };

  { // battery pack: four modules of cells under one lid
    const g = part('pack', -3.6, -1.7, 2.6, 1.05);
    tub(g, 4.8, .8, 2.2, M.shell);
    const cells = [];
    for (let m = 0; m < 4; m++) {
      const mx = -1.71 + m * 1.14;
      box(g, 1.02, .1, 1.9, M.dark, mx, .07, 0);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) cells.push([mx - .36 + i * .24, .42, -.75 + j * .25]);
      for (const s of [-1, 1]) box(g, .2, .02, 1.75, M.copper, mx + s * .24, .69, 0, .02);
      if (m) box(g, .3, .03, .22, M.copper, mx - .57, .7, m % 2 ? -.7 : .7, .02);
    }
    instances(g, new T.CylinderGeometry(.1, .1, .54, 16), M.cell, cells);
    lid(g, 4.84, .12, 2.24, .8, M.shell, (p, c, h) => {
      for (let i = 0; i < 9; i++) box(p, .05, .04, 1.7, M.dark, -1.9 + i * .475, h, c, .02);
      box(p, .8, .012, .3, M.orange, 1.75, h + .03, c + .72, .04);
    });
    for (const z of [-.65, .65]) { box(g, .16, .26, .34, M.orange, 2.44, .36, z, .05); }
  }
  { // service disconnect: an orange handle in a dark seat
    const g = part('sd', -.15, -2.35, .55, 1.1);
    box(g, .74, .34, .66, M.shell);
    box(g, .5, .05, .42, M.dark, 0, .33, 0);
    const h = new T.Group(); g.add(h);
    for (const x of [-.13, .13]) box(h, .05, .3, .2, M.copper, x, .1, 0, .02);
    box(h, .46, .13, .36, M.orange, 0, .39, 0, .06);
    for (const x of [-.17, .17]) box(h, .08, .26, .14, M.orange, x, .48, 0, .03);
    cyl(h, .065, .42, M.orange, 0, .76, 0, ACROSS);
    parts.sd.handle = h;
  }
  { // HV fuse
    const g = part('fuse', 1.15, -2.35, .55, .6);
    box(g, .92, .1, .46, M.dark);
    for (const x of [-.36, .36]) { box(g, .1, .3, .22, M.copper, x, .08, 0, .02); cyl(g, .175, .1, M.steel, x * .72, .32, 0, ACROSS); }
    cyl(g, .16, .5, M.ceramic, 0, .32, 0, ACROSS);
  }
  const contactor = (id, z) => {
    const g = part(id, 2.65, z, .55, .85);
    tub(g, .78, .6, .68, M.shell);
    cyl(g, .2, .3, M.wind, 0, .25, .06); cyl(g, .23, .04, M.dark, 0, .1, .06); cyl(g, .23, .04, M.dark, 0, .41, .06);
    for (const x of [-.24, .24]) cyl(g, .05, .5, M.copper, x, .32, -.2);
    const bar = new T.Group(); g.add(bar);
    box(bar, .62, .05, .13, M.copper, 0, .6, -.2, .02); cyl(bar, .05, .3, M.steel, 0, .5, .06);
    lid(g, .8, .08, .7, .6, M.shell, (p, c, h) => {
      box(p, .3, .03, .3, M.dark, 0, h, c, .03);
      box(p, .34, .012, .07, M.orange, 0, h, c + .24, .02);
    });
    parts[id].bar = bar;
  };
  contactor('kpos', -2.35);
  contactor('kneg', -1.05);
  { // precharge resistor: finned aluminium body
    const g = part('pre', 2.65, -3.25, .5, .4);
    box(g, .8, .05, .4, M.dark);
    box(g, .66, .2, .26, M.foil, 0, .05, 0, .03);
    for (let i = 0; i < 7; i++) box(g, .03, .25, .32, M.foil, -.27 + i * .09, .05, 0, .01);
  }
  { // junctions after the contactors
    for (const z of [-2.35, -1.05]) {
      const g = new T.Group(); g.position.set(3.65, 0, z); scene.add(g);
      box(g, .34, .22, .34, M.dark); cyl(g, .07, .2, M.copper, 0, .3, 0);
    }
  }
  { // motor controller, with the DC link and power stage inside
    const g = part('inv', 5.1, -1.7, 1.25, 1.05);
    tub(g, 1.8, .7, 2, M.shell);
    for (const z of [-.6, 0, .6]) { cyl(g, .2, .5, M.dark, -.5, .33, z); cyl(g, .17, .02, M.steel, -.5, .59, z); }
    box(g, .9, .1, 1.6, M.pcb, .35, .3, 0, .03);
    for (let i = 0; i < 3; i++) { box(g, .5, .1, .38, M.chip, .4, .4, -.52 + i * .52, .03); box(g, .1, .03, .3, M.copper, .02, .42, -.52 + i * .52, .01); }
    lid(g, 1.84, .1, 2.04, .7, M.shell, (p, c, h) => {
      for (let i = 0; i < 12; i++) box(p, .05, .16, 1.76, M.shell, -.77 + i * .14, h - .02, c, .02);
    });
    for (const x of [-.1, .3, .7]) cyl(g, .1, .14, M.orange, x, .36, 1.02, ALONG);
  }
  { // motor: ribbed housing, end bell that slides off, turning shaft
    const g = part('motor', 5.4, 1.75, 1.1, 1.75);
    box(g, 1.3, .12, 1.1, M.dark);
    for (const x of [-.5, .5]) box(g, .14, .4, .8, M.dark, x, .1, 0, .04);
    const barrel = new T.Group(); barrel.position.y = .76; g.add(barrel);
    const tube = new T.CylinderGeometry(.6, .6, 1.3, 48, 1, true);
    add(barrel, tube, std(0x3b3630, .46, .5, { side: T.DoubleSide }), 0, 0, 0, ACROSS);
    for (let i = 0; i < 9; i++) add(barrel, new T.TorusGeometry(.61, .022, 8, 48), M.shell, -.56 + i * .14, 0, 0, [0, Math.PI / 2, 0]);
    add(barrel, new T.TorusGeometry(.5, .085, 12, 48), M.wind, -.5, 0, 0, [0, Math.PI / 2, 0]);
    cyl(barrel, .62, .08, M.shell, .66, 0, 0, ACROSS, 48);
    const rotor = new T.Group(); barrel.add(rotor);
    cyl(rotor, .36, 1.1, M.foil, 0, 0, 0, ACROSS, 40);
    cyl(rotor, .09, 2.3, M.steel, -.1, 0, 0, ACROSS);
    box(rotor, .5, .05, .06, M.dark, -1, .07, 0, .02);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; cyl(rotor, .045, .03, M.copper, -.56, Math.sin(a) * .25, Math.cos(a) * .25, ACROSS, 12); }
    const bell = new T.Group(); barrel.add(bell);
    add(bell, new T.TorusGeometry(.4, .2, 20, 48), M.shell, -.64, 0, 0, [0, Math.PI / 2, 0]).scale.set(1, 1, .45);
    cyl(bell, .24, .14, M.steel, -.7, 0, 0, ACROSS, 32);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + .3; cyl(bell, .035, .05, M.steel, -.7, Math.sin(a) * .5, Math.cos(a) * .5, ACROSS, 6); }
    box(barrel, .56, .22, .5, M.shell, .1, .54, 0, .05);
    Object.assign(parts.motor, { rotor, bell });
  }
  { // DC-DC converter
    const g = part('dcdc', 2.6, .7, .65, .7);
    tub(g, 1, .38, .8, M.shell);
    add(g, new T.TorusGeometry(.17, .07, 10, 28), M.wind, -.2, .2, 0, ALONG);
    box(g, .3, .2, .4, M.chip, .25, .07, 0, .03);
    lid(g, 1.02, .07, .82, .38, M.shell, (p, c, h) => { for (let i = 0; i < 6; i++) box(p, .05, .09, .66, M.shell, -.38 + i * .152, h - .01, c, .02); });
  }
  { // 12 V battery
    const g = part('lv', .55, .7, .65, .95);
    box(g, 1, .56, .66, M.dark); box(g, 1.04, .08, .7, M.rubber, 0, .54, 0);
    cyl(g, .06, .12, M.steel, -.32, .67, 0); cyl(g, .06, .12, M.steel, .32, .67, 0);
  }
  const board = (id, x, z, w, d, top) => {
    const g = part(id, x, z, Math.max(w, d) * .62, top);
    box(g, w, .05, d, M.pcb, 0, .09, 0, .04);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, .035, .16, M.gold, sx * (w / 2 - .08), .08, sz * (d / 2 - .08), null, 12);
    return g;
  };
  { // BMS: one connector per module
    const g = board('bms', -3.4, .2, 2.3, .66, .5);
    box(g, .3, .05, .3, M.chip, .55, .14, .08, .02);
    for (let i = 0; i < 4; i++) { box(g, .3, .1, .12, M.ceramic, -.85 + i * .4, .14, -.2, .02); box(g, .14, .04, .14, M.chip, -.8 + i * .33, .14, .1, .01); }
    instances(g, new T.BoxGeometry(.05, .03, .03), M.gold, Array.from({ length: 14 }, (_, i) => [-.95 + i * .1, .155, .25]));
  }
  { // charger
    const g = part('chg', -6.9, .95, .9, .85);
    tub(g, 1.2, .5, 1.3, M.shell);
    for (const z of [-.3, .15]) { box(g, .4, .3, .32, M.dark, -.2, .07, z, .03); box(g, .28, .34, .2, M.wind, -.2, .06, z, .05); }
    cyl(g, .13, .34, M.dark, .32, .25, .3); cyl(g, .13, .34, M.dark, .32, .25, -.05);
    lid(g, 1.22, .08, 1.32, .5, M.shell, (p, c, h) => { for (let i = 0; i < 7; i++) box(p, .05, .12, 1.1, M.shell, -.45 + i * .15, h - .02, c, .02); });
  }
  { // J1772 inlet on a stand, facing the room
    const g = part('inlet', -6.75, 3.25, .8, 1.5);
    box(g, 1, .08, .7, M.dark); box(g, .8, .9, .08, M.shell, 0, .06, -.12, .04);
    cyl(g, .46, .26, M.rubber, 0, .72, .05, ALONG, 48);
    add(g, new T.TorusGeometry(.43, .05, 12, 48), M.steel, 0, .72, .18);
    // Five pins: two large on top, ground below, two small at the sides.
    for (const [x, y, r] of [[-.15, .12, .085], [.15, .12, .085], [0, -.2, .085], [-.24, -.07, .045], [.24, -.07, .045]]) {
      cyl(g, r, .1, M.dark, x, .72 + y, .2, ALONG, 24); cyl(g, r * .6, .12, M.gold, x, .72 + y, .2, ALONG, 20);
    }
  }
  { // J1772 controller board
    const g = board('j1772', -4.95, 3.2, 1.35, .85, .6);
    box(g, .3, .05, .3, M.chip, -.2, .14, .12, .02);
    box(g, .32, .22, .26, M.dark, .4, .14, -.2, .03); box(g, .32, .22, .26, M.dark, .4, .14, .14, .03);
    box(g, .22, .14, .3, M.ceramic, -.52, .14, -.1, .02);
    cyl(g, .06, .16, M.foil, -.1, .22, -.24, null, 20); cyl(g, .06, .16, M.foil, .07, .22, -.24, null, 20);
    instances(g, new T.BoxGeometry(.05, .03, .03), M.gold, Array.from({ length: 8 }, (_, i) => [-.42 + i * .09, .155, .34]));
  }

  // ---------------------------------------------------------------- devices with real captures

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  function screen(id, parent, w, h, src, ar, y, z) {
    // The capture keeps its own proportions; the glass behind it is black.
    const mat = new T.MeshBasicMaterial({ color: 0x0a0a0a, toneMapped: false, fog: false });
    const iw = Math.min(w, h * ar);
    const m = new T.Mesh(new T.PlaneGeometry(iw, iw / ar), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(0, y, z);
    parent.add(m);
    const img = new Image();
    img.onload = () => {
      const t = new T.Texture(img);
      t.colorSpace = T.SRGBColorSpace; t.anisotropy = maxAniso; t.needsUpdate = true;
      mat.map = t; mat.color.set(id === 'cannery' ? 0xffffff : 0xd0d0d0); mat.needsUpdate = true; wake();
    };
    img.src = src;
    return m;
  }
  { // Mac with CANnery
    const g = part('cannery', -2.4, 3, 1.5, 2);
    box(g, 2.6, .08, 1.65, M.body, 0, 0, 0, .12);
    box(g, 2.2, .012, .75, M.rubber, 0, .078, -.25, .04); box(g, .85, .008, .5, M.dark, 0, .079, .5, .05);
    Object.assign(parts.cannery, { back: -1.4, top: 1.72 });
    const top = new T.Group(); top.position.set(0, .08, -.8); top.rotation.x = 1.22; g.add(top);
    box(top, 2.6, .05, 1.7, M.body, 0, 0, -.85, .1); box(top, 2.52, .012, 1.62, M.glass, 0, .046, -.85, .08);
    screen('cannery', top, 2.44, 1.54, '/assets/screens/cannery/live-1000.webp', 1.6, .062, -.85);
  }
  const phone = (id, x, z, turn, src, ar, wide) => {
    const g = part(id, x, z, .85, wide ? 1.15 : 1.85);
    g.rotation.y = turn;
    parts[id].back = wide ? -.3 : -.72;
    box(g, .7, .06, .55, M.dark, 0, 0, -.05); box(g, .5, .55, .06, M.dark, 0, .04, -.24, .03);
    const p = new T.Group(); p.position.set(0, .07, .2); p.rotation.x = 1.02; g.add(p);
    const [w, d] = wide ? [1.98, .94] : [.86, 1.8];
    box(p, w, .08, d, M.body, 0, 0, -d / 2, .13); box(p, w - .05, .01, d - .05, M.glass, 0, .077, -d / 2, .11);
    screen(id, p, w - .1, d - .1, src, ar, .09, -d / 2);
  };
  phone('doodle', .5, 3.05, .08, '/assets/screens/doodle-a-day/today-420.webp', 420 / 913, false);
  phone('snap', 2.5, 3.05, -.12, '/assets/screens/snap-and-wind/camera-800.webp', 1.6, true);

  // ---------------------------------------------------------------- wiring

  // Light that travels along a wire. uLive fades a wire between dead and live.
  const nets = {};
  function wireMaterial(color, len, dead, base = .16) {
    const u = { uPhase: { value: 0 }, uLive: { value: 0 }, uFlow: { value: 0 }, uLen: { value: len }, uDead: { value: new T.Color(dead) }, uBase: { value: base } };
    const m = std(color, .62);
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRun;\nuniform float uLen;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvRun = uv.x * uLen;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRun;\nuniform float uPhase, uLive, uFlow, uBase;\nuniform vec3 uDead;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 hot = diffuseColor.rgb;\ndiffuseColor.rgb = mix(uDead, hot, uLive);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float k = fract(vRun * .8 - uPhase);
          float pulse = smoothstep(.55, .96, k) * (1. - smoothstep(.96, 1., k));
          totalEmissiveRadiance += hot * uLive * (uBase + uFlow * pulse * 1.1);`);
    };
    return { m, u };
  }
  function wire(id, kind, pts, r) {
    const curve = new T.CatmullRomCurve3(pts.map(p => V(...p)), false, 'centripetal');
    const len = curve.getLength();
    const look = { hv: [0xa8480e, 0x38231a], lv: [0xcfc6b8, 0x3b362f], can: [0x3f8fe0, 0x22303f] }[kind];
    const { m, u } = wireMaterial(look[0], len, look[1], kind === 'can' ? .22 : .14);
    const n = { u, kind, live: 0, flow: 0, dir: 1, meshes: [] };
    const tube = c => add(scene, new T.TubeGeometry(c, Math.ceil(len * (kind === 'can' ? 26 : 12)), r, kind === 'can' ? 6 : 10), m);
    if (kind === 'can') { // twisted pair
      for (const side of [0, Math.PI]) {
        const count = Math.ceil(len * 9), out = [];
        for (let i = 0; i <= count; i++) {
          const p = curve.getPointAt(i / count), t = curve.getTangentAt(i / count);
          const nx = -t.z, nz = t.x, a = i * 1.15 + side;
          out.push(V(p.x + nx * Math.cos(a) * .045, p.y + Math.sin(a) * .045, p.z + nz * Math.cos(a) * .045));
        }
        tube(new T.CatmullRomCurve3(out));
      }
    } else tube(curve);
    nets[id] = n;
  }
  const HV = .075, LV = .026;
  wire('posPack', 'hv', [[-1.08, .49, -2.35], [-.8, .4, -2.35], [-.5, .2, -2.35]], HV);
  wire('posSd', 'hv', [[.2, .2, -2.35], [.45, .26, -2.35], [.8, .3, -2.35]], HV);
  wire('posFuse', 'hv', [[1.5, .3, -2.35], [1.9, .32, -2.35], [2.28, .35, -2.35]], HV);
  wire('preIn', 'hv', [[1.9, .32, -2.35], [1.92, .28, -2.8], [2.02, .17, -3.2], [2.32, .15, -3.25]], .042);
  wire('preOut', 'hv', [[2.98, .15, -3.25], [3.35, .17, -3.2], [3.6, .3, -2.8], [3.65, .34, -2.35]], .042);
  wire('posInv', 'hv', [[3.02, .35, -2.35], [3.65, .36, -2.35], [4.24, .38, -2.35]], HV);
  wire('negPack', 'hv', [[-1.08, .49, -1.05], [-.5, .24, -1.05], [1.5, .22, -1.05], [2.28, .35, -1.05]], HV);
  wire('negInv', 'hv', [[3.02, .35, -1.05], [3.65, .36, -1.05], [4.24, .38, -1.05]], HV);
  wire('posChg', 'hv', [[3.65, .4, -2.35], [3.78, .62, -2.75], [3.7, .3, -3.5], [3, .09, -3.78], [-5.9, .09, -3.78], [-6.85, .09, -3.3], [-6.95, .09, -.7], [-6.8, .28, .34]], .058);
  wire('negChg', 'hv', [[3.65, .4, -1.05], [3.85, .8, -1.45], [3.95, .9, -2.5], [3.95, .4, -3.6], [3.2, .09, -4.02], [-6, .09, -4.02], [-7.1, .09, -3.5], [-7.22, .09, -.7], [-7.1, .28, .34]], .058);
  wire('posDc', 'hv', [[3.65, .4, -2.35], [3.45, .78, -1.9], [3.35, .8, -1.05], [3.1, .4, -.1], [2.85, .22, .34]], .05);
  wire('negDc', 'hv', [[3.65, .4, -1.05], [3.6, .42, -.6], [3.3, .3, .1], [3.02, .2, .36]], .05);
  for (const i of [0, 1, 2]) wire(`ph${i}`, 'hv', [[5 + i * .4, .36, -.62], [5 + i * .4, .5, -.1], [5.2 + i * .22, 1.35, .6], [5.36 + i * .14, 1.46, 1.3], [5.38 + i * .12, 1.4, 1.62]], .055);
  wire('ac', 'hv', [[-6.75, .72, 3.1], [-6.85, .5, 2.7], [-6.9, .24, 2.2], [-6.9, .24, 1.56]], .058);
  wire('lvDc', 'lv', [[2.12, .2, .7], [1.7, .1, .8], [1.25, .4, .8], [.95, .82, .74], [.87, .7, .7]], LV);
  wire('lvBms', 'lv', [[.23, .7, .7], [.1, .82, .62], [-.4, .3, .45], [-1.3, .03, .32], [-2.3, .13, .25]], LV);
  wire('lvInv', 'lv', [[.87, .7, .66], [1.1, .7, .3], [1.6, .1, -.2], [3.2, .03, -.42], [4.4, .1, -.5], [4.62, .3, -.66]], LV);
  for (let i = 0; i < 4; i++) wire(`sense${i}`, 'lv', [[-5.3 + i * 1.14, .55, -.6], [-5.1 + i * .98, .4, -.4], [-4.25 + i * .4, .22, -.02]], .016);
  wire('pilot0', 'lv', [[-6.55, .6, 3.08], [-6.1, .3, 2.95], [-5.75, .16, 3.05], [-5.55, .2, 3.1]], LV);
  wire('pilot1', 'lv', [[-4.9, .16, 2.85], [-5.1, .06, 2.5], [-5.7, .03, 2.05], [-6.3, .2, 1.45]], LV);
  wire('canA', 'can', [[-6.3, .2, 1.1], [-5.9, .07, 1.35], [-5, .07, 1.6], [-3, .07, 1.62], [3.2, .07, 1.62], [3.75, .07, 1.35], [4.1, .07, .3], [4.35, .2, -.5], [4.4, .3, -.68]], .024);
  wire('canB', 'can', [[-2.95, .15, .46], [-2.9, .07, .8], [-2.7, .07, 1.35], [-2.3, .07, 1.62]], .024);
  wire('canC', 'can', [[-1.1, .07, 1.62], [-.72, .07, 2], [-.75, .07, 2.6], [-1.08, .06, 2.85]], .024);

  // ---------------------------------------------------------------- labels and controls

  const layer = document.createElement('div');
  layer.className = 'bench-labels';
  for (const [id, [name]] of Object.entries(PARTS)) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = name;
    b.addEventListener('click', () => select(selected === id ? null : id));
    b.addEventListener('pointerenter', () => { hovered = id; wake(); });
    b.addEventListener('pointerleave', () => { hovered = null; });
    layer.append(b);
    parts[id].label = b;
  }
  const shade = document.createElement('div');
  shade.className = 'bench-shade';
  view.append(canvas, shade, layer);

  const panel = document.getElementById('bench-part');
  const note = document.getElementById('bench-note');
  const stateButtons = [...root.querySelectorAll('[data-state]')];
  const lidButton = root.querySelector('[data-lids]');
  let state = 'drive', selected = null, hovered = null, open = 0, openGoal = 0, touched = false;

  // Camera: where it is, and where it is going.
  const HOME = { yaw: -.1, pitch: .7, dist: 17.2, at: V(.1, 0, .05) };
  const cam = { ...HOME, yaw: -.75, pitch: .32, dist: 25, at: HOME.at.clone(), shift: 0 };
  const goal = { ...HOME, at: HOME.at.clone(), shift: 0 };
  const drift = { x: 0, y: 0 };
  let W = 1, H = 1, narrow = false;

  function aim(c = {}) {
    goal.yaw = nearest(c.yaw ?? HOME.yaw); goal.pitch = c.pitch ?? HOME.pitch;
    goal.dist = c.dist ?? HOME.dist;
    c.at ? goal.at.set(...c.at) : goal.at.copy(HOME.at);
  }
  // Turn the short way round after someone has spun the bench.
  const nearest = yaw => yaw + Math.round((cam.yaw - yaw) / (2 * Math.PI)) * 2 * Math.PI;

  function setState(id, move = true) {
    state = id;
    const s = STATES[id];
    stateButtons.forEach(b => b.setAttribute('aria-pressed', b.dataset.state === id));
    note.textContent = s.note;
    const quiet = s.quiet ? .3 : 1;
    for (const [n, net] of Object.entries(nets)) {
      const flow = s.flow[n] || 0;
      if (net.kind === 'can') { net.live = s.can || .12; net.flow = s.can || 0; net.dir = .9; continue; }
      const on = ALWAYS.includes(n) || (FED.includes(n) && !s.pulled) || s.hv.includes(n) || s.lv.includes(n) || (n.startsWith('sense') && s.lv.includes('lvBms'));
      net.live = on ? (net.kind === 'hv' ? quiet : 1) : 0;
      net.flow = Math.min(1, Math.abs(flow)); net.dir = flow;
    }
    if (move) { select(null, false); aim(s.cam); }
    wake();
  }

  function select(id, move = true) {
    selected = id;
    for (const [k, p] of Object.entries(parts)) p.label.setAttribute('aria-pressed', k === id);
    panel.hidden = !id;
    root.classList.toggle('has-part', !!id);
    if (id) {
      const [name, text, href, link] = PARTS[id];
      panel.querySelector('h2').textContent = name;
      panel.querySelector('p').textContent = text;
      const a = panel.querySelector('a');
      a.hidden = !href;
      if (href) { a.href = href; a.textContent = link; }
      const p = parts[id];
      goal.at.set(p.home.x, p.top * .4, p.home.z);
      goal.dist = clamp(p.r * 5.6, 5.2, 11);
      goal.pitch = ['cannery', 'doodle', 'snap', 'inlet'].includes(id) ? .42 : .62;
      goal.yaw = nearest(id === 'motor' ? -.6 : id === 'inlet' ? .25 : clamp(-p.home.x * .05, -.3, .3));
    } else if (move) aim(STATES[state].cam);
    wake();
  }

  stateButtons.forEach(b => b.addEventListener('click', () => { touched = true; setState(b.dataset.state); }));
  lidButton.addEventListener('click', () => {
    openGoal = openGoal ? 0 : 1;
    if (openGoal) goal.pitch = Math.max(goal.pitch, .86); // look down into them
    lidButton.setAttribute('aria-pressed', !!openGoal);
    lidButton.textContent = openGoal ? 'Close the cases' : 'Open the cases';
    wake();
  });
  root.querySelector('[data-reset]').addEventListener('click', () => { select(null, false); aim(); wake(); });
  panel.querySelector('button').addEventListener('click', () => { const l = parts[selected]?.label; select(null); l?.focus({ preventScroll: true }); });
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && selected) select(null); });

  // ---------------------------------------------------------------- pointer

  const ray = new T.Raycaster(), mouse = new T.Vector2(), hit = V(0, 0, 0), lampGoal = V(1, 2.3, 1);
  const lampPlane = new T.Plane(V(0, 1, 0), -.6);
  const groups = Object.values(parts).map(p => p.g);
  const pick = () => {
    ray.setFromCamera(mouse, camera);
    let o = ray.intersectObjects(groups, true)[0]?.object;
    while (o && !o.userData.id) o = o.parent;
    return o?.userData.id || null;
  };
  let drag = null;
  const track = e => {
    const r = canvas.getBoundingClientRect();
    mouse.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    drift.x = mouse.x; drift.y = mouse.y;
    ray.setFromCamera(mouse, camera);
    if (ray.ray.intersectPlane(lampPlane, hit)) lampGoal.set(clamp(hit.x, -8, 8), 2.1, clamp(hit.z, -4, 4.5) + .4);
  };
  canvas.addEventListener('pointerdown', e => {
    if (e.button) return;
    track(e);
    drag = { x: e.clientX, y: e.clientY, far: 0, touch: e.pointerType === 'touch' };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('is-held');
  });
  canvas.addEventListener('pointermove', e => {
    track(e);
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      drag.far += Math.abs(dx) + Math.abs(dy);
      if (drag.far > 5) {
        touched = true;
        goal.yaw -= dx * .0062;
        if (!drag.touch) goal.pitch = clamp(goal.pitch + dy * .005, .14, 1.4); // a vertical swipe scrolls the page
      }
    } else {
      hovered = pick();
      canvas.style.cursor = hovered ? 'pointer' : '';
    }
    wake();
  });
  const drop = e => {
    if (drag && e.type === 'pointerup' && drag.far <= 5) { touched = true; const id = pick(); select(id === selected ? null : id, !!selected); }
    drag = null; canvas.classList.remove('is-held'); wake();
  };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('pointerleave', () => { if (!drag) { hovered = null; drift.x = drift.y = 0; } });
  canvas.addEventListener('keydown', e => {
    const turn = { ArrowLeft: .3, ArrowRight: -.3 }[e.key];
    if (turn) { goal.yaw += turn; touched = true; e.preventDefault(); wake(); }
  });

  // ---------------------------------------------------------------- frame

  function resize() {
    W = view.clientWidth; H = view.clientHeight;
    if (!W || !H) return;
    narrow = W < 861;
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H);
    camera.aspect = W / H;
    wake();
  }
  new ResizeObserver(resize).observe(view);

  const at = V(0, 0, 0);
  function placeCamera(t) {
    const calm = CALM.matches;
    // Leave the left side to the words, and pull back when the view is narrow.
    const fit = Math.max(1, (narrow ? 1.72 : 1.9) / camera.aspect);
    const idle = calm || touched || selected ? 0 : Math.sin(t * .22) * .09;
    const yaw = cam.yaw + idle + (calm || drag || narrow ? 0 : drift.x * .05);
    const pitch = clamp(cam.pitch + (narrow && !selected ? .24 : 0) - (calm || drag || narrow ? 0 : drift.y * .03), .1, 1.45);
    const d = cam.dist * fit;
    at.copy(cam.at);
    camera.position.set(at.x + Math.sin(yaw) * Math.cos(pitch) * d, at.y + Math.sin(pitch) * d, at.z + Math.cos(yaw) * Math.cos(pitch) * d);
    camera.lookAt(at);
    scene.fog.near = d * .95; scene.fog.far = d * 2.1;
    camera.setViewOffset(W, H, -cam.shift * W, 0, W, H);
  }

  const p3 = V(0, 0, 0);
  function placeLabels() {
    const focus = STATES[state].focus, taken = [];
    const max = narrow ? 5 : 20;
    const rank = id => id === selected ? -2 : id === hovered ? -1 : focus.includes(id) ? focus.indexOf(id) : 50;
    const left = narrow ? 0 : W * .315;
    let shown = 0;
    for (const id of Object.keys(parts).sort((a, b) => rank(a) - rank(b))) {
      const p = parts[id], b = p.label;
      p3.set(p.home.x, p.top + p.lift, p.home.z + (p.back || 0)).project(camera);
      const x = (p3.x + 1) / 2 * W, y = (1 - p3.y) / 2 * H;
      p.w ||= b.offsetWidth; p.h ||= b.offsetHeight;
      const r = [x - p.w / 2 - 4, y - p.h - 4, x + p.w / 2 + 4, y + 4];
      const ok = p3.z < 1 && r[0] > left && r[2] < W && r[1] > 0 && r[3] < H && shown < max
        && !(selected && id !== selected && id !== hovered) && !taken.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
      b.classList.toggle('on', ok);
      b.classList.toggle('hot', id === hovered);
      if (ok) { taken.push(r); shown++; b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; }
    }
  }

  const ease = x => x * x * (3 - 2 * x);
  const now = { spin: 0, kpos: 0, kneg: 0, pulled: 0 };
  let last = 0, clock = 0, awake = true, visible = true, running = false, slow = 0, frames = 0;

  function frame(ms) {
    if (!visible || document.hidden) { running = false; last = 0; return; }
    const raw = last ? (ms - last) / 1000 : .016;
    const dt = Math.min(raw, .05);
    last = ms; clock += dt; frames++;
    const calm = CALM.matches, s = STATES[state];
    const to = (a, b, k) => calm ? b : lerp(a, b, 1 - Math.exp(-k * dt));

    const speed = drag ? 14 : frames < 150 ? 2.4 : 4.2;
    cam.yaw = to(cam.yaw, goal.yaw, speed); cam.pitch = to(cam.pitch, goal.pitch, speed);
    cam.dist = to(cam.dist, goal.dist, 3.4);
    goal.shift = narrow ? 0 : selected ? .06 : .175;
    cam.shift = frames < 3 ? goal.shift : to(cam.shift, goal.shift, 4);
    calm ? cam.at.copy(goal.at) : cam.at.lerp(goal.at, 1 - Math.exp(-3.8 * dt));
    placeCamera(clock);
    calm ? lamp.position.copy(lampGoal) : lamp.position.lerp(lampGoal, 1 - Math.exp(-7 * dt));

    for (const n of Object.values(nets)) {
      n.u.uLive.value = to(n.u.uLive.value, n.live, 5);
      n.u.uFlow.value = to(n.u.uFlow.value, calm ? 0 : n.flow, 4);
      n.u.uPhase.value = (n.u.uPhase.value + dt * .85 * n.dir) % 1;
    }
    for (const k of ['spin', 'kpos', 'kneg', 'pulled']) now[k] = to(now[k], s[k] || 0, k === 'spin' ? 1.4 : 9);
    if (!calm) parts.motor.rotor.rotation.x += now.spin * dt * 9;
    parts.kpos.bar.position.y = (1 - now.kpos) * .09;
    parts.kneg.bar.position.y = (1 - now.kneg) * .09;
    parts.sd.handle.position.y = ease(now.pulled) * .75;

    open = calm ? openGoal : clamp(open + Math.sign(openGoal - open) * dt * 1.1, 0, 1);
    const span = 1 + lids.length * .06;
    for (const l of lids) l.p.rotation.x = -ease(clamp(open * span - l.delay, 0, 1)) * 1.92;
    parts.motor.bell.position.x = -ease(clamp(open * span - .3, 0, 1)) * .95;
    for (const [id, p] of Object.entries(parts)) {
      p.lift = to(p.lift, id === selected ? .1 : id === hovered ? .07 : 0, 10);
      p.g.position.y = p.lift;
    }

    renderer.render(scene, camera);
    placeLabels();
    if (frames === 2) { root.classList.add('is-live'); root.dataset.ready = '1'; }

    // Slow machine: fewer pixels first, then no moving shadows.
    slow = raw > .03 && raw < .4 ? slow + 1 : Math.max(0, slow - .5);
    if (slow > 40) { slow = 0; if (ratio > 1) { ratio = Math.max(1, ratio - .5); resize(); } else renderer.shadowMap.autoUpdate = false; }

    // With reduced motion the scene only draws when something changed.
    if (calm && !awake) { running = false; last = 0; return; }
    awake = false;
    requestAnimationFrame(frame);
  }
  function wake() {
    awake = true;
    if (!running && visible) { running = true; requestAnimationFrame(frame); }
  }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }).observe(view);
  document.addEventListener('visibilitychange', wake);
  CALM.addEventListener('change', wake);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); visible = false; root.classList.remove('is-live', 'has-3d'); });

  root.classList.add('has-3d');
  resize();
  setState('drive', false);
  aim();
}

const webgl = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

try { if (root && view && webgl()) start(); } catch (err) {
  // No WebGL: the still image and the rest of the page are enough.
  console.warn('The 3D bench could not start, showing the still instead.', err);
  root.classList.remove('has-3d', 'is-live');
  view.querySelectorAll('canvas, .bench-shade, .bench-labels').forEach(n => n.remove());
}
