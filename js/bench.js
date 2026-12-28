// The 3D bench on /projects/: a typical EV drive system laid out on a dark
// bench. Drag to orbit, move the pointer to move the work lamp, pick a part to
// look at it, open the cases, and use the buttons to change the system's state.
//
// It is an illustration of a typical system, not of Rosie or Wall-E. Nothing
// here shows a measured or made-up value: parts carry names only, and the
// laptop's screen is a real capture. Every cable ends in a connector, a gland or a
// lug from js/bench-kit.js; keep it that way.
// The page never needs this script: without it, the still image stays.
import * as T from './vendor/three.js';
import {
  V, M, FACE, ACROSS, ALONG, OUT, std, slab, frameGeo, add, box, cyl, turned, torus, sub, instances,
  screw, screws, stud, insulator, strap, liveCopper, lug, hvPlug, gland, multiway, dt, boardPlug, boot,
  route, clip, tie, decal, warning, etched, pcb, qfp, electrolytic, toroid, merge,
} from './bench-kit.js';

const root = document.getElementById('bench');
const view = document.getElementById('bench-view');
const CALM = matchMedia('(prefers-reduced-motion: reduce)');
const { lerp, clamp } = T.MathUtils;

// ---------------------------------------------------------------- words

const PARTS = {
  pack: ['Battery pack', 'Modules in series, joined by bolted copper links. The high-voltage source for everything else, and always live.'],
  bms: ['BMS', 'The battery management system reads every module and decides whether the contactors may close.'],
  sd: ['Service disconnect', 'Pull it and the high-voltage path is open, whatever the contactors are doing. It comes out before anyone works on the high-voltage side.'],
  fuse: ['HV fuse', 'Opens the pack’s positive lead if something downstream shorts. It bolts straight onto the busbars.'],
  kpos: ['Contactor +', 'Closes last, once the DC link is close to pack voltage.'],
  kneg: ['Contactor −', 'Closes first, so precharge has a return path.'],
  pre: ['Precharge', 'A small relay and a resistor that fill the DC link slowly. Closing straight into empty capacitors can weld the contacts.'],
  shunt: ['Current shunt', 'All pack current runs through it. The tiny voltage across its strips tells the BMS how much that is.'],
  inv: ['Motor controller', 'Takes DC from the pack and drives the motor. The DC link capacitor and the power modules are inside: open the cases to see them.'],
  motor: ['Motor', 'Three phase cables in through glands, one keyed shaft out.'],
  dcdc: ['DC-DC', 'Steps pack voltage down to keep the 12 V battery charged.'],
  lv: ['12 V battery', 'Wakes the BMS and the controllers before any high voltage moves.'],
  chg: ['Charger', 'Turns AC from the station into DC for the pack.'],
  inlet: ['J1772 inlet', 'Where the station plugs in: two AC pins, ground, and the two small pins for the pilot and proximity signals.'],
  j1772: ['J1772 controller', 'My own charge controller: pilot signaling, relay control and safety interlocks on custom hardware.', '#j1772', 'About the controller'],
  hub: ['CAN junction', 'Where the branches of the CAN bus meet. Each controller gets one twisted pair.'],
  laptop: ['Bus analyzer', 'A laptop on the bus through a USB-to-CAN adapter. The screen is a real capture of CANnery, my CAN bus analyzer, on its built-in Demo Bus.', '/apps/cannery/', 'See CANnery'],
};

// hv, lv: which nets are live. flow: direction of travel along a net (+1 from the
// pack toward the loads). focus: labels to keep when space is short.
const LOADS = ['busPos', 'busNeg', 'posInv', 'negInv', 'posDc', 'negDc', 'posChg', 'negChg'];
const STATES = {
  off: { note: 'Key off. Both contactors are open. Only the pack side is live.',
    hv: [], lv: [], flow: {}, focus: ['pack', 'sd', 'fuse', 'kpos', 'inv', 'motor'], cam: {} },
  pre: { note: 'Precharge. The negative contactor closes first, then the resistor fills the DC link slowly.',
    hv: ['preLink', 'preOut', ...LOADS], lv: ['lvBms', 'lvInv', 'lvCoil'], kneg: 1, can: .5,
    flow: { posPack: 1, preIn: 1, preLink: 1, preOut: 1, posInv: 1, negInv: -1, negPack: -1 },
    focus: ['pre', 'kneg', 'kpos', 'fuse', 'inv', 'shunt'], cam: { yaw: .16, pitch: .86, dist: 8.6, at: [2, .2, -2.3] } },
  drive: { note: 'Drive. Both contactors are closed. The controller draws from the pack and turns the motor.',
    hv: ['preLink', 'preOut', ...LOADS, 'ph0', 'ph1', 'ph2'], lv: ['lvBms', 'lvInv', 'lvCoil', 'lvDc'], kpos: 1, kneg: 1, can: .6, spin: 1,
    flow: { posPack: 1, posInv: 1, negInv: -1, negPack: -1, posDc: .5, negDc: -.5, ph0: 1.5, ph1: 1.5, ph2: 1.5, lvDc: 1 },
    focus: ['motor', 'inv', 'pack', 'kpos', 'dcdc', 'lv'], cam: { yaw: -.22, pitch: .56, dist: 11.5, at: [3.9, .3, -.5] } },
  charge: { note: 'Charge. The pilot signal tells the car how much current it may draw. The charger fills the pack through the same contactors.',
    hv: ['preLink', 'preOut', ...LOADS, 'ac'], lv: ['lvBms', 'lvInv', 'lvCoil', 'lvDc', 'pilot0', 'pilot1'], kpos: 1, kneg: 1, can: .6,
    flow: { ac: 1, posChg: -1, negChg: 1, posPack: -1, negPack: 1, posDc: .5, negDc: -.5, lvDc: 1, pilot0: 1, pilot1: 1 },
    focus: ['inlet', 'j1772', 'chg', 'pack', 'kpos', 'sd'], cam: { yaw: .3, pitch: .62, dist: 11.5, at: [-4.3, 0, .7] } },
  signals: { note: 'Signals. The controllers talk over CAN, two twisted wires shared by all of them. The laptop listens through a USB adapter.',
    hv: LOADS, lv: ['lvBms', 'lvInv', 'lvCoil', 'lvDc'], kpos: 1, kneg: 1, can: 1, quiet: 1, flow: { lvDc: .5 },
    focus: ['hub', 'laptop', 'bms', 'lv', 'chg', 'inv'], cam: { yaw: .34, pitch: .74, dist: 9.6, at: [.2, .1, 1.6] } },
  service: { note: 'Service. With the service disconnect pulled, the high-voltage path is open ahead of the fuse.',
    hv: [], lv: [], pulled: 1, flow: {}, focus: ['sd', 'fuse', 'pack', 'kpos', 'kneg'], cam: { yaw: .3, pitch: .66, dist: 7.6, at: [-.1, .4, -2.6] } },
};
// The pack side of the contactors never goes dead.
const ALWAYS = ['posPack', 'negPack', 'busNeg1'];
const FED = ['busSd', 'busFuse', 'preIn'];

function start() {
  // ---------------------------------------------------------------- renderer

  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping; // keeps the orange orange
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.setClearColor(0x0e0d0c, 1);
  let ratio = Math.min(devicePixelRatio || 1, 2);
  renderer.setPixelRatio(ratio);
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'An interactive 3D bench with a typical electric car drive system. Use the left and right arrow keys to turn it.');

  const scene = new T.Scene();
  scene.fog = new T.Fog(0x0e0d0c, 17, 34);
  const camera = new T.PerspectiveCamera(22, 2, .5, 90);

  // Reflections come from soft boxes, like lights over a real bench.
  {
    const studio = new T.Scene();
    studio.add(new T.Mesh(new T.SphereGeometry(30, 16, 12), new T.MeshBasicMaterial({ color: 0x0d0c0b, side: T.DoubleSide })));
    const strip = (w, h, x, y, z, c, k) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m);
    };
    strip(15, 4, -2, 11, -6, 0xfffaf5, 8);
    strip(9, 2.4, 3, 12, 5, 0xfffaf5, 4);
    strip(4, 9, -14, 5, 3, 0xfff0e2, 4);
    strip(3, 10, 14, 4, -3, 0xd9e4f4, 5);
    strip(16, 6, 0, 4, 15, 0xfff6ee, 2.6);
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(studio, .02).texture;
    scene.environmentIntensity = .9;
    pmrem.dispose();
  }
  scene.add(new T.HemisphereLight(0xf6f4f2, 0x1a1715, .55));
  const key = new T.SpotLight(0xfff9f2, 700, 40, .66, .75, 2);
  key.position.set(-5.5, 13, 6);
  key.target.position.set(.2, 0, -.2);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.radius = 3;
  key.shadow.bias = -.0003;
  key.shadow.normalBias = .012;
  key.shadow.camera.near = 6; key.shadow.camera.far = 24;
  scene.add(key, key.target);
  // The work lamp follows the pointer.
  const lamp = new T.PointLight(0xfff1e4, 13, 9, 1.7);
  lamp.position.set(1, 2.6, 1);
  scene.add(lamp);

  // ---------------------------------------------------------------- parts

  const still = sub(scene);  // everything that belongs to no part
  const parts = {};          // id -> { g, top, r, home }
  const lids = [];
  function part(id, x, z, r, top, y = 0) {
    const g = sub(scene, x, y, z);
    g.userData.id = id;
    parts[id] = { g, top, r, home: V(x, y, z) };
    return g;
  }
  const shade = []; // footprints for the soft contact shadows
  const rests = (x, z, w, d) => shade.push([x, z, w, d]);

  // A lid hinged on its back edge.
  function lid(g, w, h, d, y, mat, dress) {
    const p = sub(g, 0, y, -d / 2);
    p.userData.moves = true;
    box(p, w, h, d, mat, 0, 0, d / 2, .07);
    if (w > .8) { // pressed pan, seal and stiffening ribs on the underside
      add(p, frameGeo(w - .16, .012, d - .16, .03, .06), M.rubber, 0, -.012, d / 2);
      for (let i = 1; i < 4; i++) box(p, .035, .03, d - .36, mat, -w / 2 + w * i / 4, -.03, d / 2, .008);
      for (const s of [-1, 1]) box(p, w - .36, .03, .035, mat, 0, -.03, d / 2 + s * (d / 2 - .2), .008);
    }
    dress?.(p, d / 2, h);
    lids.push({ p, delay: lids.length * .05 });
    return p;
  }
  // Open-topped case: floor, four walls, a machined rim with its seal.
  function tub(g, w, h, d, mat, rim = M.castDark, y = 0) {
    const t = .06;
    box(g, w, t, d, mat, 0, y, 0, .07);
    box(g, w - .04, h, t, mat, 0, y, d / 2 - t / 2, .02); box(g, w - .04, h, t, mat, 0, y, -d / 2 + t / 2, .02);
    box(g, t, h, d - .04, mat, w / 2 - t / 2, y, 0, .02); box(g, t, h, d - .04, mat, -w / 2 + t / 2, y, 0, .02);
    add(g, frameGeo(w + .1, .05, d + .1, .12, .09), rim, 0, y + h - .05, 0);
    add(g, frameGeo(w + .02, .012, d + .02, .03, .07), M.rubber, 0, y + h, 0);
  }
  // Screws all the way round a lid, evenly spaced.
  function rimScrews(p, w, d, y, nx, nz, cz = 0, r = .026) {
    for (let i = 0; i < nx; i++) for (const s of [-1, 1]) screw(p, -w / 2 + w * i / (nx - 1), y, cz + s * d / 2, 'y', r);
    for (let i = 1; i < nz - 1; i++) for (const s of [-1, 1]) screw(p, s * w / 2, y, cz - d / 2 + d * i / (nz - 1), 'y', r);
  }
  // Mounting feet, each with a screw into the bench.
  const feet = (g, spots, mat = M.cast) => spots.forEach(([x, z, turn]) => {
    const f = sub(g, x, 0, z, turn || 0);
    box(f, .24, .05, .22, mat, .09, 0, 0, .05); box(f, .03, .2, .04, mat, .0, .03, .07, .008); box(f, .03, .2, .04, mat, .0, .03, -.07, .008);
    screw(f, .12, .05, 0, 'y', .036);
  });
  const L = Math.PI, F = -Math.PI / 2, B = Math.PI / 2; // left, front, back

  const ends = {}; // where each cable leaves its connector
  const nets = {};

  { // ---- battery pack
    const g = part('pack', -4.9, -2.6, 2.7, 1.12), W = 4.6, D = 2.5;
    rests(-4.9, -2.6, W + .2, D + .2);
    tub(g, W, .88, D, M.coat);
    for (let i = 0; i < 9; i++) box(g, .05, .74, .05, M.coat, -2.05 + i * .512, .06, D / 2 + .01, .015); // pressed ribs
    for (const x of [-1.9, -.65, .65, 1.9]) feet(g, [[x, D / 2, F]], M.castDark);
    // Four modules of cells between end plates, held by side straps.
    const cells = [], nickel = std(0x6f6b65, .46, .85);
    for (let m = 0; m < 4; m++) {
      const mx = -1.66 + m * 1.107;
      box(g, 1.02, .05, 2.2, M.blackMatte, mx, .06, 0);
      for (const s of [-1, 1]) {
        box(g, 1.0, .58, .05, M.alu, mx, .1, s * 1.09, .012);
        screws(g, [[mx - .36, .72, s * 1.09], [mx + .36, .72, s * 1.09]], 'y', .018);
      }
      for (let i = 0; i < 4; i++) for (let j = 0; j < 9; j++) { const x = mx - .36 + i * .24, z = -.94 + j * .235; cells.push([x, .37, z]); }
      box(g, .98, .05, 2.12, M.black, mx, .56, 0, .02); // cell holder
      for (const i of [-1, 1]) { // collector plates with weld windows
        box(g, .4, .014, 2.06, nickel, mx + i * .24, .652, 0, .03);
        for (let j = 0; j < 9; j++) for (const k of [-.12, .12]) { cyl(g, .062, .003, M.grayDark, mx + i * .24 + k, .667, -.94 + j * .235, null, 16); cyl(g, .05, .005, M.tin, mx + i * .24 + k, .667, -.94 + j * .235, null, 16); for (const q of [-.018, .018]) cyl(g, .007, .003, M.dark, mx + i * .24 + k, .6705, -.94 + j * .235 + q, null, 6); }
      }
      box(g, .07, .012, 2.04, std(0xb0701a, .5), mx, .655, 0, .01); // sense flex between the plates
      box(g, .16, .06, .16, M.nylon, mx, .66, .92, .015);
      // Bolted link to the next module, alternating ends.
      const z = m % 2 ? -.9 : .9;
      if (m < 3) { strap(g, [[0, 0], [.08, 0], [.13, .07], [.424, .07], [.474, 0], [.554, 0]], .2, M.copper, [mx + .276, .69, z]); stud(g, mx + .33, .7, z, .8); stud(g, mx + .78, .7, z, .8); }
    }
    instances(g, new T.CylinderGeometry(.105, .105, .5, 18), M.cell, cells);
    // Links from the end modules to the two receptacles in the wall.
    strap(g, [[0, 0], [.22, 0], [.22, -.26], [.42, -.26]], .18, M.copper, [1.84, .69, -.65]); stud(g, 1.92, .7, -.65, .8);
    strap(g, [[0, 0], [.22, 0], [.22, -.26], [.42, -.26]], .18, M.copper, [1.84, .69, .85]); stud(g, 1.92, .7, .85, .8);
    ends.packPos = hvPlug(g, W / 2, .494, -.65, FACE.right, .92);
    ends.packNeg = hvPlug(g, W / 2, .494, .85, FACE.right, .92);
    ends.sense0 = multiway(g, 1.35, .5, D / 2, FACE.front, .78);
    ends.sense1 = multiway(g, 2.05, .5, D / 2, FACE.front, .78);
    // Pressure vent.
    cyl(g, .13, .03, M.black, -1.8, .5, D / 2 + .02, ALONG, 28); cyl(g, .07, .02, M.rubber, -1.8, .5, D / 2 + .04, ALONG, 20);
    for (let i = 0; i < 8; i++) { const a = i / 8 * L * 2; cyl(g, .012, .008, M.dark, -1.8 + Math.cos(a) * .1, .5 + Math.sin(a) * .1, D / 2 + .037, ALONG, 8); }
    lid(g, W + .1, .07, D + .1, .892, M.coatLid, (p, c, h) => {
      for (let i = 0; i < 8; i++) box(p, .13, .035, 1.7, M.coatLid, -1.96 + i * .5, h - .008, c - .08, .06);
      rimScrews(p, W - .02, D - .02, h, 11, 7, c);
      decal(p, .78, .3, warning, 1.7, h + .004, c + 1.03);
    });
  }

  { // ---- high-voltage panel: an insulating board that carries the bolted path
    const p = sub(still, 1.05, 0, -2.55), W = 5.6, D = 2.7;
    rests(1.05, -2.55, W, D);
    for (const x of [-2.65, 0, 2.65]) for (const z of [-1.2, 1.2]) { cyl(p, .06, .08, M.brass, x, .04, z, null, 6); screw(p, x, .15, z, 'y', .036); }
    box(p, W, .07, D, M.panel, 0, .08, 0, .08);
    const print = (t, w, x, z) => decal(still, w, .13, etched(t), x, .154, z);
    print('HV +', .36, -1.42, -3.62); print('HV −', .36, -.98, -1.4);
  }
  const BUS = .42, TOP = BUS + .016; // busbar centre line and top face
  const rail = { kp: -3.25, kn: -1.75 };
  // A strap that is also a net, so it can warm up when live.
  function bus(id, pts, width, at, ry, t) {
    const n = nets[id] ||= { kind: 'bus', mat: liveCopper(), live: 0 };
    return strap(still, pts, width, n.mat, at, ry, t);
  }

  { // ---- service disconnect: a keyed base and an orange lever plug
    const x = -.5, g = part('sd', x, rail.kp, .75, 1.05);
    box(g, .66, .27, .62, M.black, 0, .15, 0, .05); box(g, .6, .06, .56, M.blackMatte, 0, .42, 0, .05);
    for (const s of [-1, 1]) {
      box(g, .2, .254, .3, M.black, s * .4, .15, 0, .02);
      for (const t of [-1, 1]) { box(g, .16, .07, .14, M.black, s * .22, .15, t * .37, .03); screw(g, s * .22, .22, t * .37, 'y', .03); }
      box(g, .17, .02, .3, M.dark, s * .13, .465, 0, .01);
    }
    const h = sub(g); h.userData.moves = true;
    for (const s of [-1, 1]) for (const t of [-.07, .07]) box(h, .11, .3, .05, M.copper, s * .13, .22, t, .01);
    box(h, .56, .16, .5, M.hv, 0, .485, 0, .08); box(h, .44, .08, .38, M.hv, 0, .64, 0, .07);
    for (let i = 0; i < 5; i++) for (const t of [-1, 1]) box(h, .02, .1, .014, M.hvDeep, -.16 + i * .08, .515, t * .25, .004);
    for (const s of [-1, 1]) { box(h, .045, .34, .13, M.hv, s * .255, .6, 0, .03); cyl(h, .05, .06, M.gray, s * .262, .66, 0, ACROSS, 18); }
    cyl(h, .055, .54, M.hv, 0, .92, 0, ACROSS, 20);
    for (let i = 0; i < 7; i++) cyl(h, .062, .022, M.hvDeep, -.15 + i * .05, .92, 0, ACROSS, 20);
    parts.sd.handle = h;
    ends.sdIn = lug(still, x - .46, TOP, rail.kp, FACE.left);
    bus('busIn', [[0, 0], [.3, 0]], .22, [x - .6, BUS, rail.kp]);
    bus('busSd', [[0, 0], [.72, 0]], .22, [x + .28, BUS, rail.kp]);
    stud(still, x + .46, TOP, rail.kp);
  }
  { // ---- fuse: ceramic body, bolted blades, insulated posts
    const g = part('fuse', .82, rail.kp, .7, .72);
    box(g, 1.24, .04, .4, M.black, 0, .15, 0, .05);
    for (const s of [-1, 1]) {
      insulator(g, s * .48, .19, 0, BUS - .016 - .19, .11);
      box(g, .34, .022, .24, M.tin, s * .43, TOP, 0, .04);
      stud(g, s * .5, TOP + .022, 0);
      turned(g, [[0, 0], [.17, 0], [.182, .012], [.182, .1], [.17, .112], [0, .112]], M.tin, s * .28 - (s > 0 ? .056 : .056), .56, 0, OUT, 32);
      box(g, .04, .17, .2, M.tin, s * .275, TOP, 0, .01);
    }
    turned(g, [[0, 0], [.158, 0], [.164, .01], [.164, .41], [.158, .42], [0, .42]], M.ceramic, -.21, .56, 0, OUT, 36);
    cyl(g, .166, .12, std(0x8f3a16, .6), 0, .56, 0, ACROSS, 36);
    bus('busFuse', [[0, 0], [.42, 0]], .22, [1.2, BUS, rail.kp]);
  }
  const contactor = (id, z) => { // ---- contactors
    const x = 2.05, g = part(id, x, z, .72, .85);
    box(g, .62, .05, .94, M.black, 0, .15, 0, .06);
    for (const a of [-1, 1]) for (const b of [-.2, .2]) screw(g, b, .2, a * .41, 'y', .03);
    tub(g, .66, .5, .7, M.black, M.blackMatte, .17);
    for (const s of [-1, 1]) {
      box(g, .24, .24, .34, M.black, s * .42, .165, 0, .03);
      for (const b of [-1, 1]) box(g, .2, .13, .03, M.black, s * .42, .4, b * .165, .008); // barriers beside the terminal
      box(g, .22, .03, .2, M.copper, s * .3, .45, 0, .01);
      cyl(g, .05, .05, M.tin, s * .19, .505, 0, null, 18);
    }
    cyl(g, .15, .26, M.wind, 0, .33, 0, null, 30); // coil
    for (let i = 0; i < 7; i++) torus(g, .151, .009, M.wind, 0, .23 + i * .033, 0, ALONG, 6, 30);
    cyl(g, .19, .025, M.nylon, 0, .205, 0, null, 30); cyl(g, .19, .025, M.nylon, 0, .465, 0, null, 30);
    const bar = sub(g); bar.userData.moves = true;
    box(bar, .5, .035, .12, M.copper, 0, .53, 0, .02); cyl(bar, .035, .14, M.steel, 0, .52, 0); cyl(bar, .075, .02, M.bolt, 0, .575, 0, null, 6);
    ends[`${id}Coil`] = boardPlug(g, -.32, .17, .27, FACE.left, 2, .7);
    // Hinged on the left, so the open lid does not hide the precharge parts.
    lid(sub(g, 0, 0, 0, B), .76, .07, .7, .685, M.coatLid, (p, c, h) => {
      box(p, .34, .02, .4, M.black, 0, h, c, .03);
      rimScrews(p, .66, .6, h, 2, 2, c, .022);
      box(p, .05, .015, .05, M.hv, 0, h, c + .25, .01);
    });
    parts[id].bar = bar;
  };
  contactor('kpos', rail.kp);
  contactor('kneg', rail.kn);
  { // ---- current shunt between two brass blocks
    const g = part('shunt', .35, rail.kn, .6, .55);
    box(g, 1.1, .1, .3, M.black, 0, .15, 0, .03);
    for (const s of [-1, 1]) {
      insulator(g, s * .42, .25, 0, BUS - .016 - .25, .1);
      box(g, .32, .12, .26, M.brass, s * .33, TOP, 0, .02);
      screw(g, s * .24, TOP + .12, .07, 'y', .024);
      stud(g, s * .4, TOP + .12, 0, .95);
    }
    for (let i = 0; i < 4; i++) box(g, .38, .075, .012, M.castDark, 0, TOP + .025, -.09 + i * .06, .003);
    bus('busNeg1', [[0, 0], [1.1, 0]], .22, [-1.1, BUS, rail.kn]);
    bus('busNeg1', [[0, 0], [.96, 0]], .22, [.68, BUS, rail.kn]);
    insulator(still, -.92, .15, rail.kn, BUS - .166);
    ends.panelNeg = lug(still, -.92, TOP, rail.kn, FACE.left);
  }
  { // ---- precharge: relay and a finned, gold resistor
    const g = part('pre', 2.0, -2.5, .62, .55);
    box(g, .74, .05, .34, M.goldBody, 0, .15, 0, .02);
    for (const a of [-1, 1]) for (const b of [-.28, .28]) screw(g, b, .2, a * .13, 'y', .022);
    box(g, .54, .16, .16, M.goldBody, 0, .19, 0, .03);
    for (let i = 0; i < 7; i++) box(g, .03, .19, .22, M.goldBody, -.24 + i * .08, .185, 0, .006);
    for (const s of [-1, 1]) { cyl(g, .045, .05, M.nylon, s * .39, .28, 0, ACROSS, 18); box(g, .1, .012, .07, M.tin, s * .45, .274, 0, .01); }
    // Relay on a socket.
    box(g, .36, .05, .32, M.black, -.92, .15, 0, .02); box(g, .3, .3, .26, M.blackMatte, -.92, .2, 0, .02);
    decal(g, .2, .1, etched('RELAY', .62), -.92, .502, 0);
    box(g, .1, .02, .08, M.tin, -1.1, .262, 0, .01);
    ends.preRelay = lug(g, -1.13, .28, 0, FACE.back, { s: .5 });
    ends.relayCoil = boardPlug(g, -.92, .17, .15, FACE.front, 2, .7);
    // Links: relay to resistor, resistor to the load side of the contactor.
    bus('preLink', [[0, 0], [.42, 0]], .09, [1.21, .286, -2.5], 0, .016); stud(g, -.75, .294, 0, .5); stud(g, -.42, .294, 0, .5);
    bus('preOut', [[0, 0], [.42, 0], [.52, -.15], [.85, -.15]], .1, [2.05 + .46, TOP + .008, -3.3], F, .016); stud(g, .47, .294, 0, .5);
  }
  { // ---- distribution bars after the contactors
    const X = 2.98, XN = 3.46, HI = .76;
    bus('busPos', [[0, 0], [.3, 0], [.3, HI - BUS], [.72, HI - BUS]], .22, [2.38, BUS, rail.kp]);
    bus('busPos', [[0, 0], [1.72, 0]], .24, [X, HI - .033, -3.38], F);
    bus('busPos', [[0, 0], [.5, 0]], .22, [X - .25, HI - .066, -1.8]);
    bus('busNeg', [[0, 0], [1.2, 0]], .22, [2.38, BUS, rail.kn]);
    bus('busNeg', [[0, 0], [1.02, 0]], .24, [XN, BUS + .033, -2.45], F);
    bus('busNeg', [[0, 0], [.52, 0]], .22, [XN - .15, BUS + .066, -1.52]);
    insulator(still, X, .15, -3.0, HI - .2); insulator(still, X, .15, -2.12, HI - .2);
    insulator(still, XN, .15, -2.3, BUS - .15); insulator(still, XN + .1, .15, -1.52, BUS - .1);
    stud(still, X, HI + .016, rail.kp); stud(still, XN, BUS + .049, rail.kn);
    ends.outPos = lug(still, X, HI - .017, -2.85, FACE.right);
    ends.outNeg = lug(still, XN, BUS + .049, -2.2, FACE.right);
    ends.auxChgPos = lug(still, X - .14, HI - .017, -1.8, FACE.front, { s: .82 });
    ends.auxDcPos = lug(still, X + .13, HI - .017, -1.8, FACE.front, { s: .82 });
    ends.auxDcNeg = lug(still, XN, BUS + .082, -1.52, FACE.front, { s: .82 });
    ends.auxChgNeg = lug(still, XN + .27, BUS + .082, -1.52, FACE.front, { s: .82 });
    stud(still, 2.05 + .46, TOP, rail.kn);
    stud(still, 2.05 + .46, TOP + .012, rail.kp);
    ends.preTapIn = lug(still, 2.05 - .46, TOP, rail.kp, Math.PI * 1.22, { s: .62, nut: false }); stud(still, 2.05 - .46, TOP + .014, rail.kp);
    stud(still, 2.05 - .46, TOP, rail.kn);
    ends.panelLv = multiway(still, .7, .33, -1.2, FACE.front, .72, .36);
    box(still, .4, .2, .12, M.black, .7, .15, -1.26, .02);
  }

  { // ---- motor controller
    const W = 2.2, D = 2.3, H = .82, g = part('inv', 6, -2.35, 1.5, 1.2);
    rests(6, -2.35, W + .2, D + .2);
    tub(g, W, H, D, M.cast, M.cast);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) box(g, .045, H - .16, .05, M.cast, s * (W / 2 + .012), .05, -.92 + i * .46, .012);
    feet(g, [[-.98, D / 2, F], [.98, D / 2, F], [-.98, -D / 2, B], [.98, -D / 2, B]]);
    ends.invPos = hvPlug(g, -W / 2, .527, -.5, FACE.left, .92);
    ends.invNeg = hvPlug(g, -W / 2, .527, .15, FACE.left, .92);
    [0, 1, 2].forEach(i => { ends[`invPh${i}`] = hvPlug(g, -.12 + i * .46, .46, D / 2, FACE.front, .88); });
    ends.invCtl = multiway(g, -.75, .42, D / 2, FACE.front, .95);
    // DC link: one film capacitor block with a laminated busbar on top.
    box(g, .82, .5, 2.0, M.blackMatte, -.58, .07, 0, .06);
    for (const [y, dx, mat] of [[.575, 0, M.copper], [.6, .015, M.nylon], [.612, .03, M.copper]]) box(g, .9, y === .6 ? .008 : .02, 1.8, mat, -.5 + dx, y, 0, .03);
    for (let i = 0; i < 4; i++) for (const x of [-.8, -.35]) screw(g, x, .634, -.72 + i * .48, 'y', .03);
    for (const [z, y] of [[-.5, .59], [.15, .61]]) strap(g, [[0, 0], [.14, 0], [.14, y - .46], [.3, y - .46]], .18, M.copper, [-W / 2 + .06, .46, z]);
    // Three power modules on a cold plate, phase bars through current sensors.
    box(g, 1.06, .1, 2.04, M.alu, .5, .06, 0, .03);
    for (let i = 0; i < 3; i++) {
      const z = -.64 + i * .64;
      box(g, .72, .12, .54, M.black, .42, .16, z, .03); box(g, .6, .03, .42, M.nylon, .42, .28, z, .02);
      for (const a of [-1, 1]) for (const b of [-1, 1]) screw(g, .42 + a * .31, .28, z + b * .22, 'y', .022);
      strap(g, [[0, 0], [.12, 0], [.12, .16], [.34, .16]], .3, M.copper, [.02, .61 - .16 - .13, z]); // DC tab up to the busbar
      strap(g, [[0, 0], [.34, 0]], .14, M.copper, [.66, .33, z]); stud(g, .7, .346, z, .7);
      torus(g, .13, .045, M.blackMatte, .87, .33, z, [0, B, 0], 10, 28); insulator(g, .97, .16, z, .15, .06);
    }
    const b = pcb(g, .5, 1.86, .3, .47, 0, { stand: .18, small: 60 });
    qfp(b, .2, -.08, .04, -.02);
    for (let i = 0; i < 3; i++) { box(b, .1, .09, .14, M.chip, .15, .04, -.64 + i * .64, .01); box(b, .08, .05, .08, M.chip, .02, .04, -.68 + i * .5, .008); electrolytic(b, .042, .13, -.16, .04, -.6 + i * .42); }
    boardPlug(b, -.02, .04, .78, FACE.back, 4, .7);
    const lp = lid(g, W + .1, .07, D + .1, H + .012, M.cast, (p, c, h) => {
      for (let i = 0; i < 17; i++) box(p, .034, .2, D - .42, M.cast, -.88 + i * .11, h - .01, c - .02, .008);
      rimScrews(p, W - .02, D - .02, h, 6, 6, c);
      decal(p, .36, .135, warning, .66, h + .004, c + D / 2 - .155);
    });
    parts.inv.lid = lp;
  }
  { // ---- motor
    const g = part('motor', 6, 1.9, 1.3, 2.05), Y = .92, R = .66;
    rests(6, 1.9, 2.3, 1.6);
    box(g, 2.2, .07, 1.5, M.castDark, 0, 0, 0, .06);
    for (const x of [-.72, .72]) { // cast feet with gussets, bolted through the plate
      box(g, .26, .06, 1.42, M.cast, x, .07, 0, .04);
      for (const s of [-1, 1]) {
        box(g, .2, .34, .1, M.cast, x, .1, s * .42, .02); box(g, .05, .3, .3, M.cast, x, .1, s * .5, .02);
        const f = sub(g, x, .13, s * .62); f.scale.setScalar(1.05); stud(f, 0, 0, 0);
      }
    }
    for (const x of [-1, 1]) for (const z of [-.66, .66]) screw(g, x, .07, z, 'y', .036);
    const barrel = sub(g, 0, Y, 0);
    add(barrel, new T.CylinderGeometry(R, R, 1.5, 64, 1, true), std(0x85837f, .5, .8, { side: T.DoubleSide }), 0, 0, 0, ACROSS);
    // Cooling fins run along the body, except where the terminal box sits.
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * L * 2;
      if (Math.abs(Math.atan2(Math.sin(a - B), Math.cos(a - B))) < .5) continue;
      const f = sub(barrel); f.rotation.x = -a;
      box(f, 1.4, .075, .022, M.cast, 0, 0, R - .01, .004, ALONG);
    }
    for (const x of [-.77, .71]) turned(barrel, [[R - .05, 0], [R + .06, 0], [R + .06, .06], [R - .05, .06], [R - .05, 0]], M.cast, x, 0, 0, OUT, 64);
    // Stator: laminations and end windings.
    for (let i = 0; i < 9; i++) torus(barrel, R - .09, .055, i % 2 ? M.castDark : M.steel, -.42 + i * .1, 0, 0, [0, B, 0], 6, 48);
    for (let i = 0; i < 24; i++) { const a = i / 24 * L * 2; torus(barrel, .1, .034, M.wind, -.6, Math.sin(a) * .52, Math.cos(a) * .52, [-a, .55, 0], 8, 18); }
    torus(barrel, .53, .018, M.nylon, -.7, 0, 0, [0, B, 0], 8, 48);
    const rotor = sub(barrel); rotor.userData.moves = true;
    for (let i = 0; i < 12; i++) cyl(rotor, .385, .085, i % 2 ? M.castDark : M.steel, -.55 + i * .09, 0, 0, ACROSS, 48);
    cyl(rotor, .3, .03, M.alu, -.62, 0, 0, ACROSS, 40);
    for (let i = 0; i < 8; i++) { const a = i / 8 * L * 2; cyl(rotor, .032, .05, M.dark, -.63, Math.sin(a) * .22, Math.cos(a) * .22, ACROSS, 12); }
    turned(rotor, [[0, 0], [.13, 0], [.13, .62], [.11, .63], [.11, 1.1], [.1, 1.115], [0, 1.115]], M.steel, -.62, 0, 0, [0, 0, B], 32);
    box(rotor, .34, .05, .055, M.bolt, -1.44, .09, 0, .012); // key
    // Coupling half clamped on the shaft.
    turned(rotor, [[.112, 0], [.24, 0], [.25, .01], [.25, .2], [.24, .21], [.112, .21]], M.alu, -1.52, 0, 0, [0, 0, B], 36);
    for (let i = 0; i < 3; i++) { const a = i / 3 * L * 2; const j = sub(rotor, -1.73); j.rotation.x = a; box(j, .1, .12, .13, M.alu, -.04, .11, 0, .012); }
    const setscrew = sub(rotor, -1.62); setscrew.rotation.x = .6; cyl(setscrew, .03, .01, M.dark, 0, .25, 0, null, 6);
    // End bell: bearing boss, ribs, screws. Slides off with the cases open.
    const bell = sub(barrel); bell.userData.moves = true;
    turned(bell, [[.14, 0], [.7, 0], [.72, .02], [.72, .08], [.66, .12], [.36, .16], [.33, .24], [.3, .25], [.14, .25]], M.cast, -.76, 0, 0, [0, 0, B], 64);
    turned(bell, [[.14, 0], [.23, 0], [.23, .02], [.14, .02]], M.steel, -1.008, 0, 0, [0, 0, B], 40);
    torus(bell, .15, .016, M.rubber, -1.02, 0, 0, [0, B, 0], 8, 32);
    for (let i = 0; i < 8; i++) {
      const a = (i + .5) / 8 * L * 2, r = sub(bell); r.rotation.x = -a;
      box(r, .06, .32, .035, M.cast, -.9, .34, 0, .01); screw(r, -.84, .655, 0, '-x', .036);
    }
    for (let i = 0; i < 6; i++) { const a = i / 6 * L * 2; screw(bell, -1.005, Math.sin(a) * .27, Math.cos(a) * .27, '-x', .022); }
    // Rear cover and position sensor.
    turned(barrel, [[0, 0], [.7, 0], [.72, .02], [.72, .08], [.64, .14], [.3, .17], [.29, .27], [.26, .29], [0, .29]], M.cast, .76, 0, 0, OUT, 64);
    for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * L * 2; screw(barrel, .85, Math.sin(a) * .655, Math.cos(a) * .655, 'x', .034); }
    // Terminal box with three glands at the back.
    box(barrel, .98, .16, .6, M.cast, 0, .6, 0, .05); box(barrel, 1.06, .32, .66, M.cast, 0, .73, 0, .06);
    lid(sub(barrel, 0, 1.05, 0), 1.08, .05, .68, 0, M.cast, (p, c, h) => { rimScrews(p, .94, .54, h, 3, 2, c, .026); decal(p, .36, .14, warning, 0, h + .004, c); });
    box(barrel, .8, .01, .48, M.nylon, 0, 1.046, 0, .03);
    for (let i = 0; i < 3; i++) ends[`motorPh${i}`] = gland(barrel, -.32 + i * .32, .9, -.33, FACE.back, 1);
    Object.assign(parts.motor, { rotor, bell });
  }
  { // ---- DC-DC converter
    const W = 1.3, D = 1, H = .46, g = part('dcdc', 3.25, .75, .9, .85);
    rests(3.25, .75, W + .1, D + .1);
    tub(g, W, H, D, M.alu, M.alu);
    feet(g, [[-.5, D / 2, F], [.5, D / 2, F]], M.alu);
    ends.dcPos = hvPlug(g, -.17, .29, -D / 2, FACE.back, .7);
    ends.dcNeg = hvPlug(g, .19, .29, -D / 2, FACE.back, .7);
    for (const [id, z] of [['dcOutNeg', -.2], ['dcOutPos', .2]]) {
      cyl(g, .12, .03, M.nylon, -W / 2 - .015, .22, z, ACROSS, 24);
      const post = sub(g, -W / 2 - .03, .22, z); post.rotation.z = B;
      ends[id] = lug(post, 0, 0, 0, id === 'dcOutNeg' ? FACE.back : 0, { s: .72 });
    }
    const b = pcb(g, W - .2, D - .2, 0, .14, 0, { stand: .08, small: 30 });
    toroid(b, .14, .05, 14, -.3, .1, .12, null); box(b, .3, .2, .26, M.grayDark, .12, .04, .14, .02); box(b, .22, .22, .18, M.wind, .12, .035, .14, .03);
    for (let i = 0; i < 3; i++) electrolytic(b, .06, .2, .42, .04, -.24 + i * .15);
    box(b, .5, .16, .06, M.alu, -.1, .04, -.26, .008); qfp(b, .14, -.35, .04, -.18);
    lid(g, W + .1, .05, D + .1, H + .012, M.alu, (p, c, h) => {
      for (let i = 0; i < 11; i++) box(p, .03, .16, D - .3, M.alu, -.45 + i * .09, h - .008, c, .006);
      rimScrews(p, W - .02, D - .02, h, 4, 3, c, .024);
    });
  }
  { // ---- 12 V battery
    const g = part('lv', 1.5, .55, .85, 1.05);
    rests(1.5, .55, 1.2, .8);
    box(g, 1.2, .05, .8, M.castDark, 0, 0, 0, .04); // tray
    box(g, 1.12, .52, .7, M.blackMatte, 0, .03, 0, .05);
    for (let i = 0; i < 6; i++) box(g, .012, .36, .01, M.black, -.45 + i * .18, .1, .35, .003);
    box(g, 1.16, .15, .74, M.grayDark, 0, .53, 0, .05); box(g, .62, .03, .34, M.grayDark, 0, .675, .1, .03);
    for (let i = 0; i < 6; i++) cyl(g, .035, .012, M.gray, -.24 + i * .096, .71, .1, null, 16);
    // Hold-down strap over the top, bolted to the tray.
    for (const s of [-1, 1]) { cyl(g, .018, .74, M.bolt, s * .63, .37, 0, null, 10); box(g, .1, .03, .12, M.castDark, s * .62, .0, 0, .02); screw(g, s * .63, .745, 0, 'y', .024); }
    box(g, 1.34, .025, .07, M.castDark, 0, .72, 0, .02);
    for (const [s, plus] of [[1, 1], [-1, 0]]) { // tapered posts, clamps
      turned(g, [[0, 0], [.066, 0], [.056, .13], [0, .13]], M.tin, s * .4, .68, -.2, null, 20);
      add(g, frameGeo(.2, .07, .2, .05, .09), M.brass, s * .4, .7, -.2);
      box(g, .1, .07, .1, M.brass, s * .4, .7, -.33, .015); screw(g, s * .4 + .05, .735, -.33, 'x', .022);
      cyl(g, .012, .16, M.bolt, s * .4, .735, -.33, ACROSS, 8);
      decal(g, .12, .12, etched(plus ? '+' : '−', 1), s * .4, .684, -.03);
    }
    ends.battPos = lug(g, .4, .77, -.33, FACE.back, { s: .6, nut: false });
    ends.battPosR = lug(g, .4, .785, -.33, FACE.right, { s: .6 });
    ends.battPosD = lug(g, .4, .755, -.33, -.75, { s: .6, nut: false });
    ends.battNeg = lug(g, -.4, .77, -.33, FACE.back, { s: .6 });
  }
  { // ---- BMS in its case: four sense inputs at the back, power and CAN in front
    const W = 1.9, D = .9, H = .3, g = part('bms', -3.05, .45, 1.05, .6);
    rests(-3.05, .45, W + .1, D + .1);
    tub(g, W, H, D, M.anod, M.anod);
    feet(g, [[-.75, D / 2, F], [.75, D / 2, F]], M.castDark);
    ends.bmsSense0 = multiway(g, -.42, .2, -D / 2, FACE.back, .72);
    ends.bmsSense1 = multiway(g, .32, .2, -D / 2, FACE.back, .72);
    ends.bmsCoil = dt(g, W / 2, .17, -.22, FACE.right, .85);
    ends.bmsLv = dt(g, W / 2, .17, .16, FACE.right, .85);
    ends.bmsCan = dt(g, .2, .17, D / 2, FACE.front, .85);
    const b = pcb(g, W - .18, D - .18, 0, .15, 0, { stand: .09, small: 70 });
    qfp(b, .2, .4, .04, .05); for (let i = 0; i < 4; i++) { qfp(b, .11, -.62 + i * .22, .04, -.02); box(b, .1, .05, .06, M.chip, -.62 + i * .22, .04, .16, .008); }
    electrolytic(b, .045, .1, .68, .04, .18); electrolytic(b, .045, .1, .68, .04, .05);
    lid(g, W + .1, .045, D + .1, H + .012, M.anod, (p, c, h) => {
      rimScrews(p, W - .02, D - .02, h, 5, 3, c, .024);
      box(p, 1.3, .015, .5, M.anod, 0, h - .004, c, .05);
      decal(p, .5, .16, etched('BMS', .8), 0, h + .013, c);
    });
  }
  { // ---- charger
    const W = 1.7, D = 1.3, H = .62, g = part('chg', -6.1, .35, 1.1, 1);
    rests(-6.1, .35, W + .1, D + .1);
    tub(g, W, H, D, M.anod, M.anod);
    for (let i = 0; i < 9; i++) box(g, .03, H - .16, .05, M.anod, -W / 2 - .01, .05, -.52 + i * .13, .008, [0, 0, 0]);
    feet(g, [[-.7, D / 2, F], [.72, D / 2, F]], M.castDark);
    ends.chgPos = hvPlug(g, W / 2, .33, -.3, FACE.right, .78);
    ends.chgNeg = hvPlug(g, W / 2, .33, .16, FACE.right, .78);
    ends.chgAc = hvPlug(g, -.4, .33, D / 2, FACE.front, .84);
    ends.chgCtl = multiway(g, .32, .33, D / 2, FACE.front, .85);
    const b = pcb(g, W - .2, D - .2, 0, .14, 0, { stand: .08, small: 60 });
    for (const z of [-.28, .1]) { box(b, .3, .28, .28, M.grayDark, -.45, .04, z, .02); box(b, .22, .3, .2, M.wind, -.45, .035, z, .03); }
    toroid(b, .15, .055, 16, -.05, .11, -.26, null); toroid(b, .15, .055, 16, -.05, .11, .14, null);
    for (let i = 0; i < 4; i++) electrolytic(b, .085, .32, .52, .04, -.36 + i * .2);
    box(b, .07, .3, .7, M.alu, .28, .04, -.05, .01); for (let i = 0; i < 4; i++) box(b, .03, .14, .12, M.chip, .23, .08, -.3 + i * .17, .005);
    qfp(b, .16, .2, .04, .4);
    lid(g, W + .1, .06, D + .1, H + .012, M.anod, (p, c, h) => {
      for (let i = 0; i < 14; i++) box(p, .034, .2, D - .34, M.anod, -.7 + i * .108, h - .008, c - .02, .007);
      rimScrews(p, W - .02, D - .02, h, 5, 4, c, .026);
      decal(p, .34, .13, warning, .2, h + .004, c + D / 2 - .1);
    });
  }
  { // ---- J1772 inlet on a bracket, facing the room
    const g = part('inlet', -6.5, 3.1, .85, 1.55), Y = .78;
    rests(-6.5, 3.05, 1.1, .8);
    box(g, 1.1, .06, .8, M.castDark, 0, 0, -.08, .05);
    for (const s of [-1, 1]) for (const z of [-.38, .22]) screw(g, s * .46, .06, z, 'y', .034);
    box(g, 1.04, 1.24, .07, M.castDark, 0, .06, -.02, .04);
    for (const s of [-1, 1]) { const w = new T.Shape(); w.moveTo(0, 0); w.lineTo(.34, 0); w.lineTo(0, .5); const e = new T.ExtrudeGeometry(w, { depth: .04, bevelEnabled: false }); add(g, e, M.castDark, s * .48 + .02, .06, -.05, [0, B, 0]); }
    // Square flange, four screws, round housing, recessed face with five wells.
    box(g, .96, .05, .96, M.black, 0, Y, .015, .12, ALONG);
    for (const a of [-1, 1]) for (const b of [-1, 1]) screw(g, a * .4, Y + b * .4, .065, 'z', .036);
    turned(g, [[.36, 0], [.44, 0], [.44, .22], [.425, .24], [.385, .24], [.375, .22], [.375, .06], [.36, .06]], M.black, 0, Y, .06, ALONG, 56);
    cyl(g, .378, .08, M.blackMatte, 0, Y, .09, ALONG, 56);
    for (const [x, y, r] of [[-.165, .13, .1], [.165, .13, .1], [0, -.215, .088], [-.235, -.095, .058], [.235, -.095, .058]]) {
      turned(g, [[r * .72, 0], [r * .72, .1], [r, .1], [r, 0]], M.black, x, Y + y, .13, ALONG, 28);
      cyl(g, r * .72, .004, M.dark, x, Y + y, .134, ALONG, 24);
      turned(g, [[0, 0], [r * .4, 0], [r * .4, .06], [r * .28, .075], [0, .075]], M.gold, x, Y + y, .13, ALONG, 18);
    }
    // Latch housing on top: a ramp and the slot the plug's latch drops into.
    box(g, .2, .2, .12, M.black, 0, Y + .43, .062, .02, ALONG); box(g, .12, .05, .05, M.dark, 0, Y + .47, .17, .006, ALONG); box(g, .2, .06, .05, M.black, 0, Y + .475, .24, .012, ALONG);
    // Cap, open on its hinge.
    const cap = sub(g, .47, Y, .16); cap.rotation.y = 1.0;
    cyl(cap, .4, .06, M.black, .46, 0, 0, ALONG, 48); torus(cap, .36, .018, M.rubber, .46, 0, .035, null, 8, 48); box(cap, .1, .12, .05, M.black, .03, -.06, -.02, .015);
    // Back shell where the cables leave.
    turned(g, [[0, 0], [.33, 0], [.33, .1], [.28, .16], [.28, .22], [0, .22]], M.black, 0, Y, -.05, [-B, 0, 0], 40);
    ends.inletAc = gland(g, -.06, Y, -.27, FACE.back, 1, M.black);
    ends.inletPilot = gland(g, .18, Y - .06, -.27, FACE.back, .42, M.black);
  }
  { // ---- J1772 controller: a bare prototype board on a plate
    const g = part('j1772', -4.45, 3.05, 1, .65);
    rests(-4.45, 3.05, 1.8, 1.25);
    box(g, 1.8, .035, 1.25, M.anod, 0, 0, 0, .06);
    for (const a of [-1, 1]) for (const b of [-1, 1]) screw(g, a * .82, .035, b * .55, 'y', .03);
    const b = pcb(g, 1.55, 1, 0, .17, 0, { stand: .135, small: 90 });
    qfp(b, .26, -.18, .04, .1); box(b, .1, .035, .05, M.tin, -.18, .04, -.16, .012);
    for (const z of [-.26, .1]) { box(b, .36, .26, .26, M.black, .42, .04, z, .015); decal(b, .22, .07, etched('RELAY', .8), .42, .302, z); }
    electrolytic(b, .06, .18, .06, .04, -.3); electrolytic(b, .06, .18, .2, .04, -.3);
    toroid(b, .06, .026, 10, .1, .075, .08); box(b, .13, .1, .1, M.chip, -.45, .04, -.08, .01);
    for (let i = 0; i < 3; i++) box(b, .03, .018, .02, i ? M.nylon : M.hv, -.6 + i * .06, .04, .33, .004);
    decal(b, .8, .1, etched('J1772 CONTROLLER', .8), .02, .0425, .41);
    ends.boardPilot = boardPlug(b, -.7, .04, .06, FACE.left, 4);
    ends.boardOut = boardPlug(b, -.42, .04, -.42, FACE.back, 5);
    // USB service port, empty.
    box(b, .13, .055, .1, M.tin, .7, .04, .32, .012); box(b, .004, .025, .07, M.dark, .766, .055, .32, .001);
  }
  { // ---- CAN junction: four ports in one block
    const g = part('hub', -.35, .5, .95, .5);
    rests(-.35, .5, 1.6, .6);
    box(g, 1.56, .26, .55, M.anod, 0, .03, 0, .05); box(g, 1.76, .035, .4, M.castDark, 0, 0, 0, .04);
    for (const s of [-1, 1]) screw(g, s * .83, .035, 0, 'y', .032);
    for (const a of [-1, 1]) for (const b of [-1, 1]) screw(g, a * .7, .29, b * .2, 'y', .024);
    decal(g, .3, .13, etched('CAN', .85), 0, .294, -.05);
    for (let i = 0; i < 4; i++) ends[`hub${i}`] = dt(g, -.54 + i * .36, .165, .275, FACE.front, .95);
  }

  // ---------------------------------------------------------------- laptop and its USB adapter

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  {
    const g = part('laptop', -1.35, 3.2, 1.5, 1.75), W = 2.5, D = 1.62;
    rests(-1.35, 3.2, W, D);
    for (const a of [-1, 1]) for (const b of [-1, 1]) cyl(g, .07, .03, M.rubber, a * 1.05, .015, b * .64, null, 18);
    // The base is built round a real opening in its right side for the USB port.
    const PZ = -.28, PH = .062, PW = .15, y0 = .03;
    const outline = notch => { // seen from above; the middle layer has the port cut into it
      const s = new T.Shape(), x = W / 2, z = D / 2, r = .1;
      s.moveTo(-x + r, -z); s.lineTo(x - r, -z); s.quadraticCurveTo(x, -z, x, -z + r);
      if (notch) { s.lineTo(x, -PZ - PW / 2); s.lineTo(x - .2, -PZ - PW / 2); s.lineTo(x - .2, -PZ + PW / 2); s.lineTo(x, -PZ + PW / 2); }
      s.lineTo(x, z - r); s.quadraticCurveTo(x, z, x - r, z); s.lineTo(-x + r, z);
      s.quadraticCurveTo(-x, z, -x, z - r); s.lineTo(-x, -z + r); s.quadraticCurveTo(-x, -z, -x + r, -z);
      return s;
    };
    for (const [y, h, notch] of [[0, .034, 0], [.034, PH, 1], [.034 + PH, .028, 0]]) {
      const e = new T.ExtrudeGeometry(outline(notch), { depth: h, bevelEnabled: false, curveSegments: 6 });
      e.rotateX(-B); add(g, e, M.body, 0, y0 + y, 0);
    }
    box(g, W - .012, .012, D - .012, M.body, 0, y0 + .118, 0, .095);
    box(g, .004, PH, PW, M.dark, W / 2 - .197, y0 + .034, PZ, .001);
    const PY = y0 + .034 + PH / 2;
    // Two more ports, empty, further back.
    for (const z of [-.52, -.64]) { box(g, .006, .022, .075, M.dark, W / 2 - .003, PY - .011, z, .002); }
    // Deck: key well, keys, trackpad, speaker holes, hinge.
    const top = y0 + .13;
    box(g, 2.08, .003, .72, M.dark, 0, top - .001, -.24, .04);
    const keys = [];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 14; c++) if (!(r === 4 && c > 3 && c < 9)) keys.push([-.955 + c * .147, top + .002, -.53 + r * .141]);
    instances(g, slab(.13, .012, .122, .018), M.key, keys);
    box(g, .71, .012, .122, M.key, -.955 + 6 * .147, top + .002, -.53 + 4 * .141, .018);
    add(g, frameGeo(.86, .002, .5, .006, .04), M.dark, 0, top, .46);
    const holes = []; for (const s of [-1, 1]) for (let r = 0; r < 14; r++) for (let c = 0; c < 3; c++) holes.push([s * (1.1 + c * .035), top + .0005, -.55 + r * .05]);
    instances(g, new T.CylinderGeometry(.008, .008, .002, 6), M.dark, holes);
    cyl(g, .035, 1.7, M.grayDark, 0, top + .005, -D / 2 + .035, ACROSS, 18);
    const lidG = sub(g, 0, top + .012, -D / 2 + .035); lidG.rotation.x = 1.24;
    box(lidG, W, .04, 1.62, M.body, 0, -.006, -.82, .09); box(lidG, W - .05, .008, 1.56, M.glass, 0, .03, -.82, .07);
    const mat = new T.MeshBasicMaterial({ color: 0x0a0a0a, toneMapped: false, fog: false });
    const s = new T.Mesh(new T.PlaneGeometry(2.36, 2.36 / 1.6), mat);
    s.userData.keep = true; s.rotation.x = -B; s.position.set(0, .0395, -.825); lidG.add(s);
    const img = new Image();
    img.onload = () => {
      const t = new T.Texture(img);
      t.colorSpace = T.SRGBColorSpace; t.anisotropy = maxAniso; t.needsUpdate = true;
      mat.map = t; mat.color.set(0xf2f2f2); mat.needsUpdate = true; wake();
    };
    img.src = '/assets/screens/cannery/live-1000.webp';
    cyl(lidG, .012, .003, M.dark, 0, .0395, -1.6, null, 12);

    // USB plug seated in the port, adapter body, and a nine-pin connector held by thumbscrews.
    const u = sub(g, W / 2, PY, PZ);
    box(u, .046, .2, .124, M.tin, -.13, 0, 0, .004, OUT);
    box(u, .085, .1, .17, M.black, .045, 0, 0, .02, OUT);
    box(u, .13, .5, .3, M.blackMatte, .14, 0, 0, .03, OUT);
    box(u, .42, .012, .2, M.grayDark, .39, .065, 0, .02);
    decal(u, .34, .085, etched('USB – CAN', .8), .39, .0785, .02);
    cyl(u, .012, .006, std(0x7fd08a, .4, 0, { emissive: 0x3fae55, emissiveIntensity: 1.2 }), .56, .08, -.06, null, 10);
    box(u, .14, .025, .4, M.tin, .64, 0, 0, .012, OUT);   // chassis flange
    box(u, .11, .05, .22, M.tin, .665, 0, 0, .03, OUT);   // D shell
    box(u, .14, .025, .4, M.tin, .7, 0, 0, .012, OUT);    // cable flange
    box(u, .15, .3, .37, M.gray, .725, 0, 0, .035, OUT); // hood
    for (let i = 0; i < 4; i++) for (const b of [-1, 1]) box(u, .1, .014, .012, M.grayDark, .85 + i * .035, 0, b * .186, .003, OUT);
    for (const b of [-1, 1]) { cyl(u, .02, .36, M.bolt, .85, 0, b * .158, OUT, 12); cyl(u, .034, .09, M.black, 1.06, 0, b * .158, OUT, 12); }
    boot(u, .062, .044, .17, 1.02, 0, 0);
    u.updateWorldMatrix(true, false);
    ends.db9 = u.localToWorld(V(1.18, 0, 0));
  }

  // ---------------------------------------------------------------- cables

  // Light that travels along a wire. uLive fades a wire between dead and live.
  function wireMaterial(color, len, dead, base, rough) {
    const u = { uPhase: { value: 0 }, uLive: { value: 0 }, uFlow: { value: 0 }, uLen: { value: len }, uDead: { value: new T.Color(dead) }, uBase: { value: base } };
    const m = std(color, rough);
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRun;\nuniform float uLen;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvRun = uv.x * uLen;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRun;\nuniform float uPhase, uLive, uFlow, uBase;\nuniform vec3 uDead;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 hot = diffuseColor.rgb;\ndiffuseColor.rgb = mix(uDead, hot, uLive);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float k = fract(vRun * .8 - uPhase);
          float pulse = smoothstep(.5, .96, k) * (1. - smoothstep(.96, 1., k));
          totalEmissiveRadiance += hot * uLive * (uBase + uFlow * pulse * .7);`);
    };
    return { m, u };
  }
  const LOOK = { hv: [0xbf4308, 0x74300c, .015, .46], lv: [0xb9b2a4, 0x57524a, .05, .6], can: [0x3f86d2, 0x2b4a69, .06, .5], ground: [0x191817, 0x191817, 0, .6] };
  function net(id, kind, len) {
    const [color, dead, base, rough] = LOOK[kind], { m, u } = wireMaterial(color, len, dead, base, rough);
    nets[id] = { u, m, kind, live: 0, flow: 0, dir: 1 };
    return m;
  }
  const tube = (c, r, m, k = 12, sides = 12) => { const t = add(scene, new T.TubeGeometry(c, Math.ceil(c.getLength() * k), r, sides), m); t.userData.keep = true; return t; };
  function wire(id, kind, pts, r, radius) {
    const c = route(pts, radius);
    tube(c, r, net(id, kind, c.getLength()), kind === 'hv' ? 14 : 12, kind === 'hv' ? 16 : 10);
    return c;
  }
  // A heavy cable between two connectors, hanging in its own curve.
  function swoop(id, pts, r) {
    const c = new T.CatmullRomCurve3(pts.map(q => q.isVector3 ? q : V(...q)), false, 'catmullrom', .5);
    tube(c, r, net(id, 'hv', c.getLength()), 16, 16);
  }
  // Several thin wires laid as one loom with ties.
  function loom(id, kind, pts, count, r, ties = [], radius) {
    const c = route(pts, radius), len = c.getLength(), m = net(id, kind, len), R = r * 1.9, steps = Math.ceil(len * 9);
    for (let w = 0; w < count; w++) {
      const out = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps, p = c.getPointAt(u), t = c.getTangentAt(u), nx = V(-t.z, 0, t.x).normalize(), up = nx.clone().cross(t), a = w / count * Math.PI * 2 + u * len * .9;
        out.push(p.addScaledVector(nx, Math.cos(a) * R).addScaledVector(up, Math.sin(a) * R));
      }
      tube(new T.CatmullRomCurve3(out), r, m, 10, 7);
    }
    ties.forEach(u => tie(still, c, u, R + r));
  }
  function pair(id, pts, radius) { // twisted pair
    const c = route(pts, radius), len = c.getLength(), m = net(id, 'can', len), R = .032, steps = Math.ceil(len * 11);
    for (const side of [0, Math.PI]) {
      const out = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps, p = c.getPointAt(u), t = c.getTangentAt(u), nx = V(-t.z, 0, t.x).normalize(), up = nx.clone().cross(t), a = i * .82 + side;
        out.push(p.addScaledVector(nx, Math.cos(a) * R).addScaledVector(up, Math.sin(a) * R));
      }
      tube(new T.CatmullRomCurve3(out), .025, m, 24, 7);
    }
  }
  const E = ends, HV = .072, S = .056;
  wire('posPack', 'hv', [E.packPos, E.sdIn], HV);
  wire('negPack', 'hv', [E.packNeg, E.panelNeg], HV);
  wire('posInv', 'hv', [E.outPos, [3.85, E.outPos.y, E.outPos.z], [4.0, E.invPos.y, E.invPos.z], E.invPos], HV, .3);
  wire('negInv', 'hv', [E.outNeg, E.invNeg], HV);
  // Down over the front of the panel, along the bench in clips, up to the charger.
  wire('posChg', 'hv', [E.auxChgPos, [E.auxChgPos.x, E.auxChgPos.y, -1.0], [E.auxChgPos.x, .1, -.9], [-4.42, .1, -.9], [-4.42, E.chgPos.y, E.chgPos.z], E.chgPos], S, .26);
  wire('negChg', 'hv', [E.auxChgNeg, [E.auxChgNeg.x, E.auxChgNeg.y, -.72], [E.auxChgNeg.x, .1, -.62], [-4.2, .1, -.62], [-4.2, E.chgNeg.y, E.chgNeg.z], E.chgNeg], S, .26);
  for (const x of [-3.9, -1.75, -.1, 1.9]) { clip(still, x, -.62, 'x', S); clip(still, x + .16, -.9, 'x', S); }
  wire('posDc', 'hv', [E.auxDcPos, [E.auxDcPos.x, E.auxDcPos.y, -.95], [E.dcPos.x, E.dcPos.y, -.6], E.dcPos], S, .3);
  wire('negDc', 'hv', [E.auxDcNeg, [E.auxDcNeg.x, E.auxDcNeg.y, -.85], [E.dcNeg.x, E.dcNeg.y, -.6], E.dcNeg], S, .3);
  for (const i of [0, 1, 2]) { const a = E[`invPh${i}`], b = E[`motorPh${i}`]; swoop(`ph${i}`, [a, [a.x, a.y + .01, a.z + .22], [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2], [b.x, b.y, b.z - .24], b], HV); }
  swoop('ac', [E.inletAc, [E.inletAc.x, E.inletAc.y - .02, E.inletAc.z - .16], [E.chgAc.x, E.chgAc.y + .02, E.chgAc.z + .18], E.chgAc], HV);
  loom('pilot0', 'lv', [E.inletPilot, [E.inletPilot.x, E.inletPilot.y, 2.42], [-5.85, .1, 2.34], [-5.62, .1, 2.6], [-5.62, E.boardPilot.y, E.boardPilot.z], E.boardPilot], 2, .018, [], .16);
  loom('pilot1', 'lv', [E.boardOut, [E.boardOut.x, E.boardOut.y, 2.1], [E.boardOut.x, .07, 1.98], [-5.2, .07, 1.98], [E.chgCtl.x + .02, .07, 1.98], [E.chgCtl.x + .02, E.chgCtl.y, 1.72], E.chgCtl], 3, .018, [.4, .6], .16);
  loom('sense0', 'lv', [E.sense0, [E.sense0.x, E.sense0.y, -.84], [E.bmsSense0.x, E.bmsSense0.y + .12, -.6], E.bmsSense0], 7, .015, [.45], .2);
  loom('sense1', 'lv', [E.sense1, [E.sense1.x, E.sense1.y, -.84], [E.bmsSense1.x, E.bmsSense1.y + .12, -.6], E.bmsSense1], 7, .015, [.45], .2);
  loom('lvCoil', 'lv', [E.panelLv, [E.panelLv.x, E.panelLv.y, -.55], [E.panelLv.x, .09, -.36], [-1.34, .09, -.36], [-1.34, E.bmsCoil.y, E.bmsCoil.z], E.bmsCoil], 4, .016, [.3, .5, .7], .16);
  loom('lvBms', 'lv', [E.battPos, [E.battPos.x, E.battPos.y, -.2], [E.battPos.x, .07, -.16], [-1.2, .07, -.16], [-1.2, E.bmsLv.y, E.bmsLv.z], E.bmsLv], 2, .02, [.4, .6], .16);
  loom('lvInv', 'lv', [E.battPosR, [E.battPosR.x + .1, E.battPosR.y, .22], [2.4, .07, .1], [2.4, .07, -.2], [E.invCtl.x - .06, .07, -.2], [E.invCtl.x - .06, E.invCtl.y, -.42], E.invCtl], 2, .02, [.45, .62], .16);
  wire('lvDc', 'lv', [E.dcOutPos, [E.dcOutPos.x, .92, E.dcOutPos.z], [2.2, .92, .56], E.battPosD], .04, .2);
  wire('ground', 'ground', [E.dcOutNeg, [E.dcOutNeg.x, E.dcOutNeg.y, -.3], [2.28, .06, -.32], [E.battNeg.x, .06, -.32], [E.battNeg.x, E.battNeg.y, -.27], E.battNeg], .04, .14);
  wire('preIn', 'hv', [E.preTapIn, [E.preTapIn.x - .14, E.preTapIn.y, E.preTapIn.z + .1], [E.preRelay.x, E.preRelay.y, -2.96], E.preRelay], .034, .14);
  // Coil and shunt sense wires run on the panel to its one control connector.
  const slot = i => V(.58 + i * .06, .25, -1.32);
  loom('senseK1', 'lv', [E.kposCoil, [1.42, .2, E.kposCoil.z], [1.42, .185, -1.4], [slot(3).x, .25, -1.44], slot(3)], 2, .012, [.3, .6], .08);
  loom('senseK2', 'lv', [E.knegCoil, [1.5, .2, E.knegCoil.z], [1.3, .19, -1.36], [slot(4).x, .25, -1.42], slot(4)], 2, .012, [], .08);
  loom('senseK3', 'lv', [E.relayCoil, [E.relayCoil.x, .2, -2.12], [1.2, .185, -2.05], [1.2, .185, -1.45], [slot(2).x, .25, -1.5], slot(2)], 2, .012, [.4], .08);
  for (const i of [0, 1]) wire(`senseS${i}`, 'lv', [[.35 + (i ? .24 : -.24), .575, -1.68], [.35 + (i ? .24 : -.24), .59, -1.56], [slot(i).x, .25, -1.45], slot(i)], .011, .08);

  pair('canB', [E.hub0, [E.hub0.x, E.hub0.y, 1.34], [E.hub0.x - .1, .075, 1.5], [E.bmsCan.x + .1, .075, 1.5], [E.bmsCan.x, E.bmsCan.y, 1.4], E.bmsCan], .14);
  pair('canA', [E.hub1, [E.hub1.x, E.hub1.y, 1.4], [E.hub1.x, .075, 1.72], [E.chgCtl.x, .075, 1.72], [E.chgCtl.x, E.chgCtl.y, 1.62], E.chgCtl], .16);
  pair('canD', [E.hub2, [E.hub2.x, E.hub2.y, 1.4], [E.hub2.x, .075, 1.78], [1.95, .075, 1.78], [1.95, .095, E.db9.z], E.db9], .3);
  pair('canC', [E.hub3, [E.hub3.x, E.hub3.y, 1.3], [E.hub3.x, .075, 1.48], [4.12, .075, 1.48], [4.12, .075, 0], [E.invCtl.x + .03, .075, 0], [E.invCtl.x + .03, E.invCtl.y, -.4], E.invCtl], .2);
  for (const [x, z] of [[-2, 1.72], [-3.6, 1.72], [-5, 1.72], [1.2, 1.48], [3, 1.48], [1, 1.78]]) clip(still, x, z, 'x', .055);
  clip(still, 4.12, .7, 'z', .055); clip(still, 1.95, 2.35, 'z', .055);

  // ---------------------------------------------------------------- bench top

  {
    // One threaded hole per half unit, like an optical table.
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#211f1c'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#3a3631'; g.beginPath(); g.arc(64, 64, 8, 0, 7); g.fill();
    g.fillStyle = '#060505'; g.beginPath(); g.arc(64, 64, 6, 0, 7); g.fill();
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace; map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(2, 2); map.anisotropy = 8;
    const top = add(still, slab(15.8, .42, 8.7, .22), std(0xffffff, .5, .45, { map }), 0, -.42, -.05);
    top.castShadow = false;
    for (const x of [-7.6, 7.6]) for (const z of [-4.12, 4.02]) { cyl(still, .13, .012, M.dark, x, .003, z); screw(still, x, .004, z, 'y', .06); }
    // Soft contact shadows, so parts sit on the bench instead of floating.
    const s = document.createElement('canvas'); s.width = 1580; s.height = 910;
    const q = s.getContext('2d');
    q.shadowColor = 'rgba(0,0,0,.95)'; q.shadowOffsetX = 4000;
    for (const [x, z, w, d] of shade) for (const blur of [10, 34]) {
      q.shadowBlur = blur; q.fillRect((x - w / 2 + 7.9) * 100 - 4000, (z - d / 2 + 4.43) * 100, w * 100, d * 100);
    }
    const under = add(still, new T.PlaneGeometry(15.8, 9.1), new T.MeshBasicMaterial({ map: new T.CanvasTexture(s), transparent: true, opacity: .8, depthWrite: false }), 0, .003, .12, [-Math.PI / 2, 0, 0]);
    under.castShadow = false;
  }

  // Invisible boxes stand in for the parts when the pointer looks for one.
  const targets = [];
  for (const [id, p] of Object.entries(parts)) {
    const b = new T.Box3().setFromObject(p.g), size = b.getSize(V(0, 0, 0)), mid = b.getCenter(V(0, 0, 0));
    const m = new T.Mesh(new T.BoxGeometry(size.x, size.y, size.z), new T.MeshBasicMaterial());
    m.position.copy(mid); m.visible = false; m.userData.id = id; m.updateMatrixWorld();
    scene.add(m); targets.push(m);
    merge(p.g);
  }
  merge(still);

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
  view.append(canvas, layer);

  const panel = document.getElementById('bench-part');
  const note = document.getElementById('bench-note');
  const stateButtons = [...root.querySelectorAll('[data-state]')];
  const lidButton = root.querySelector('[data-lids]');
  let state = 'drive', selected = null, hovered = null, open = 0, openGoal = 0, touched = false;

  // Camera: where it is, and where it is going.
  const HOME = { yaw: -.03, pitch: .8, dist: 18.9, at: V(0, .1, .1) };
  const cam = { ...HOME, yaw: -.5, pitch: .5, dist: 22, at: HOME.at.clone(), shift: 0 };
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
      net.live = on ? (net.kind === 'lv' ? 1 : quiet) : 0;
      net.flow = Math.min(1, Math.abs(flow)); net.dir = flow;
    }
    if (move) { select(null, false); aim(s.cam); }
    wake();
  }

  // Yaw, pitch and distance that show a part's connections best.
  const LOOK_AT = {
    pack: { pitch: .8, dist: 8.6 }, sd: { yaw: -.35, dist: 4.4 }, fuse: { pitch: .8, dist: 4 }, kpos: { yaw: .2, pitch: .85, dist: 4.2 }, kneg: { yaw: .15, dist: 4.2 },
    pre: { pitch: 1.02, dist: 4.4 }, shunt: { yaw: -.1, dist: 4 }, inv: { yaw: -.5, pitch: .66, dist: 7.4 }, motor: { yaw: -.62, pitch: .5, dist: 6.6 },
    dcdc: { yaw: -.45, pitch: .72, dist: 5.4 }, lv: { yaw: .1, pitch: .8, dist: 5 }, bms: { pitch: .86, dist: 5.6 }, chg: { yaw: .42, pitch: .7, dist: 6.4 },
    inlet: { yaw: .34, pitch: .34, dist: 5 }, j1772: { pitch: .82, dist: 4.8 }, hub: { yaw: .1, pitch: .72, dist: 4.4 }, laptop: { yaw: .42, pitch: .62, dist: 6, at: [-.7, .35, 2.95] },
  };
  function select(id, move = true) {
    selected = id;
    for (const [k, p] of Object.entries(parts)) p.label.setAttribute('aria-pressed', k === id);
    panel.hidden = !id;
    root.classList.toggle('has-part', !!id);
    if (id) {
      const [name, text, href, link] = PARTS[id];
      panel.querySelector('h3').textContent = name;
      panel.querySelector('p').textContent = text;
      const a = panel.querySelector('a');
      a.hidden = !href;
      if (href) { a.href = href; a.textContent = link; }
      const p = parts[id], v = LOOK_AT[id];
      v.at ? goal.at.set(...v.at) : goal.at.set(p.home.x, p.top * .4, p.home.z);
      goal.dist = v.dist; goal.pitch = v.pitch ?? .74; goal.yaw = nearest(v.yaw ?? 0);
      lampGoal.set(p.home.x + .5, p.top + 1.4, p.home.z + 1.7);
    } else if (move) aim(STATES[state].cam);
    wake();
  }

  function setLids(on) {
    openGoal = on ? 1 : 0;
    if (on) goal.pitch = Math.max(goal.pitch, .92); // look down into them
    lidButton.setAttribute('aria-pressed', on);
    lidButton.textContent = on ? 'Close the cases' : 'Open the cases';
    wake();
  }
  const lampGoal = V(1, 2.6, 1);
  stateButtons.forEach(b => b.addEventListener('click', () => { touched = true; setState(b.dataset.state); }));
  lidButton.addEventListener('click', () => setLids(!openGoal));
  root.querySelector('[data-reset]').addEventListener('click', () => { select(null, false); setLids(false); aim(); wake(); });
  panel.querySelector('button').addEventListener('click', () => { const l = parts[selected]?.label; select(null); l?.focus({ preventScroll: true }); });
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && selected) select(null); });

  // ---------------------------------------------------------------- pointer

  const ray = new T.Raycaster(), mouse = new T.Vector2(), hit = V(0, 0, 0);
  const lampPlane = new T.Plane(V(0, 1, 0), -.6);
  const pick = () => {
    ray.setFromCamera(mouse, camera);
    return ray.intersectObjects(targets, false)[0]?.object.userData.id || null;
  };
  let drag = null;
  const track = e => {
    const r = canvas.getBoundingClientRect();
    mouse.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    drift.x = mouse.x; drift.y = mouse.y;
    ray.setFromCamera(mouse, camera);
    if (ray.ray.intersectPlane(lampPlane, hit)) lampGoal.set(clamp(hit.x, -8, 8), 2.4, clamp(hit.z, -4, 4.5) + .5);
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
    // Pull back when the view is narrow.
    const fit = Math.max(1, (selected ? 1.25 : narrow ? 1.7 : 1.86) / camera.aspect);
    const idle = calm || touched || selected ? 0 : Math.sin(t * .22) * .07;
    const yaw = cam.yaw + idle + (calm || drag || narrow ? 0 : drift.x * .04);
    const pitch = clamp(cam.pitch + (narrow && !selected ? .12 : 0) - (calm || drag || narrow ? 0 : drift.y * .025), .1, 1.45);
    const d = cam.dist * fit * 1.283; // distances are written for a 28 degree lens
    at.copy(cam.at);
    camera.position.set(at.x + Math.sin(yaw) * Math.cos(pitch) * d, at.y + Math.sin(pitch) * d, at.z + Math.cos(yaw) * Math.cos(pitch) * d);
    camera.lookAt(at);
    scene.fog.near = d * 1.05; scene.fog.far = d * 2.4;
    camera.setViewOffset(W, H, -cam.shift * W, 0, W, H);
  }

  // Where a label sits, from the part's middle: right, height, toward the viewer, and
  // whether it hangs below that point. They stay off connectors where they can.
  const MARK = {
    pack: [0, 1, -1.3], inv: [.1, 1, -1.2], chg: [-.1, .75, -.7], bms: [-.35, 0, .62, 1], sd: [0, 1.1, 0], fuse: [0, .75, 0], kpos: [0, .8, -.3],
    kneg: [0, .15, .5, 1], shunt: [0, .5, 0], pre: [0, .5, 0], dcdc: [.1, 0, .72, 1], lv: [0, 0, .55, 1], hub: [0, .3, -.2],
    motor: [.1, 0, .95, 1], inlet: [0, 0, .35, 1], j1772: [0, 0, .7, 1], laptop: [0, 0, .9, 1],
  };
  const p3 = V(0, 0, 0);
  function placeLabels() {
    const focus = STATES[state].focus, taken = [];
    const max = narrow ? 4 : 20;
    const rank = id => id === selected ? -2 : id === hovered ? -1 : focus.includes(id) ? focus.indexOf(id) : 50;
    let shown = 0;
    for (const id of Object.keys(parts).sort((a, b) => rank(a) - rank(b))) {
      const p = parts[id], b = p.label;
      const [dx, my, dz, under] = MARK[id] || [0, p.top, 0];
      p3.set(p.home.x + dx, my + (id === 'sd' ? ease(now.pulled) * .8 : 0), p.home.z + dz).project(camera);
      p.w ||= b.offsetWidth; p.h ||= b.offsetHeight;
      const x = (p3.x + 1) / 2 * W, y = (1 - p3.y) / 2 * H + (under ? p.h + 6 : -4);
      const r = [x - p.w / 2 - 4, y - p.h - 4, x + p.w / 2 + 4, y + 4];
      const ok = p3.z < 1 && r[0] > 0 && r[2] < W && r[1] > 0 && r[3] < H && shown < max
        && !(selected && id !== hovered) && !taken.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
      b.classList.toggle('on', ok);
      b.classList.toggle('hot', id === hovered);
      if (ok) { taken.push(r); shown++; b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; }
    }
  }

  const ease = x => x * x * (3 - 2 * x);
  const now = { spin: 0, kpos: 0, kneg: 0, pulled: 0 };
  let last = 0, clock = 0, awake = true, visible = true, running = false, slow = 0, frames = 0;
  // Shadows are only redrawn while something that casts one is moving.
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  let pose = '';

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
    goal.shift = narrow || !selected ? 0 : -.09;
    cam.shift = to(cam.shift, goal.shift, 4);
    calm ? cam.at.copy(goal.at) : cam.at.lerp(goal.at, 1 - Math.exp(-3.8 * dt));
    placeCamera(clock);
    calm ? lamp.position.copy(lampGoal) : lamp.position.lerp(lampGoal, 1 - Math.exp(-7 * dt));

    for (const n of Object.values(nets)) {
      if (n.mat) { n.mat.emissiveIntensity = to(n.mat.emissiveIntensity, n.live * .035, 5); continue; }
      n.u.uLive.value = to(n.u.uLive.value, n.live, 5);
      n.u.uFlow.value = to(n.u.uFlow.value, calm ? 0 : n.flow, 4);
      n.u.uPhase.value = (n.u.uPhase.value + dt * .85 * n.dir) % 1;
    }
    for (const k of ['spin', 'kpos', 'kneg', 'pulled']) now[k] = to(now[k], s[k] || 0, k === 'spin' ? 1.4 : 9);
    if (!calm) parts.motor.rotor.rotation.x += now.spin * dt * 9;
    parts.kpos.bar.position.y = (1 - now.kpos) * .07;
    parts.kneg.bar.position.y = (1 - now.kneg) * .07;
    parts.sd.handle.position.y = ease(now.pulled) * .8;

    open = calm ? openGoal : clamp(open + Math.sign(openGoal - open) * dt * 1.1, 0, 1);
    const span = 1 + lids.length * .05;
    for (const l of lids) l.p.rotation.x = -ease(clamp(open * span - l.delay, 0, 1)) * 1.95;
    parts.motor.bell.position.x = -ease(clamp(open * span - .3, 0, 1)) * .62;
    const is = `${open.toFixed(3)} ${now.pulled.toFixed(2)} ${now.kpos.toFixed(2)} ${now.kneg.toFixed(2)}`;
    if (is !== pose) { pose = is; renderer.shadowMap.needsUpdate = true; }

    renderer.render(scene, camera);
    placeLabels();
    if (frames === 2) { root.classList.add('is-live'); root.dataset.ready = '1'; }

    // Slow machine: draw fewer pixels.
    slow = raw > .03 && raw < .4 ? slow + 1 : Math.max(0, slow - .5);
    if (slow > 40 && ratio > 1) { slow = 0; ratio = Math.max(1, ratio - .5); resize(); }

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
  view.querySelectorAll('canvas, .bench-labels').forEach(n => n.remove());
}
