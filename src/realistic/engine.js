// Realistic models for the car engine scene. Each builder works in its part's local frame:
// same center and axes as the simple primitive in scenes/engine.js, before the part's rotation.
import { THREE, PI, M, paint, plastic, see, mesh, group, rbox, cyl, ring, around, coil, pipe, v2 } from "./kit.js";

const X = [-16.5, -5.5, 5.5, 16.5]; // cylinder centers along x (world)
const UP = [1, -1, -1, 1]; // pistons 1 & 4 at the top, 2 & 3 at the bottom
const THROW = 3; // crank pin offset from the crankshaft axis

function block() {
  const s = new THREE.Shape();
  s.moveTo(-25, -12.5).lineTo(25, -12.5).lineTo(25, 12.5).lineTo(-25, 12.5).closePath();
  for (const x of X) s.holes.push(new THREE.Path().absarc(x, 0, 4.2, 0, 2 * PI, true)); // the bores
  const g = new THREE.ExtrudeGeometry(s, { depth: 30, bevelEnabled: false, curveSegments: 40 });
  g.rotateX(-PI / 2).translate(0, -15, 0);
  return group(
    mesh(g, see(M.castIron, 0.5)),
    [-11, 0, 11].map((x) => mesh(cyl(1.2, 0.3, 32), M.castAluminum, [x, -3, 12.6], [PI / 2, 0, 0])), // freeze plugs
    mesh(rbox(10, 3, 1.2, 0.4), M.castIron, [-4, -4, -12.9]), // engine mount pad
  );
}

const piston = () =>
  group(
    mesh(cyl(3.95, 7), M.aluminum),
    mesh(cyl(3.3, 0.06), M.soot, [0, 3.53, 0]), // carbon on the crown
    [2.6, 1.9, 1.2].map((y) => mesh(ring(3.96, 0.11), M.darkSteel, [0, y, 0], [PI / 2, 0, 0])), // piston rings
    mesh(cyl(0.8, 8.2, 24), M.steel, [0, -2.5, 0], [0, 0, PI / 2]), // wrist pin
  );

// Rod center sits 10 below its piston; the small end meets the wrist pin, the big end the crank pin.
const rod = () =>
  group(
    mesh(rbox(0.9, 12, 1.5, 0.2), M.forged, [0, 0.5, 0]),
    mesh(ring(1.05, 0.45, 32), M.forged, [0, 7.5, 0], [0, PI / 2, 0]),
    mesh(ring(1.75, 0.55, 40), M.forged, [0, -7, 0], [0, PI / 2, 0]),
    [-2.4, 2.4].map((z) => mesh(cyl(0.25, 2.2, 12), M.steel, [0, -7, z])), // rod bolts
  );

// Local y runs along the shaft (world -x); local +x is world up.
function crankshaft() {
  const parts = [mesh(cyl(1.9, 56, 32), M.steel), mesh(cyl(2.6, 1.5, 32), M.steel, [0, 27.5, 0])];
  X.forEach((x, i) => {
    const s = UP[i];
    const y = -x;
    parts.push(mesh(cyl(1.4, 2.6, 32), M.steel, [THROW * s, y, 0])); // crank pin
    for (const dy of [-1.85, 1.85]) {
      parts.push(mesh(rbox(5.6, 1.1, 3.8, 0.4), M.forged, [1.3 * s, y + dy, 0])); // web
      parts.push(mesh(new THREE.CylinderGeometry(4.6, 4.6, 1.1, 32, 1, false, s > 0 ? PI : 0, PI), M.forged, [0, y + dy, 0])); // counterweight
    }
  });
  return group(parts);
}

const flywheel = () =>
  group(
    mesh(cyl(13, 2.2, 72), M.darkSteel),
    mesh(cyl(10, 2.3, 72), M.steel), // machined clutch face
    mesh(around(96, 13.5, () => new THREE.BoxGeometry(1.2, 2.4, 0.5)), M.steel), // starter ring gear
    mesh(cyl(3.4, 3.2, 32), M.forged),
    mesh(around(6, 2.4, () => cyl(0.35, 3.5, 6)), M.darkSteel), // bolts
  );

const oilPan = () => {
  const p = paint("#2b2f36");
  return group(
    mesh(rbox(46, 4, 22, 0.8), p, [0, 2, 0]),
    mesh(rbox(22, 5, 18, 1.2), p, [8, -2, 0]), // deep sump where the oil collects
    mesh(rbox(48, 0.6, 24, 0.2), M.castAluminum, [0, 3.8, 0]), // flange
    mesh(cyl(0.7, 0.8, 6), M.steel, [8, -4.8, 0]), // drain plug
  );
};

function head() {
  const valves = [];
  for (const x of X) {
    for (const dx of [-1.8, 1.8]) {
      valves.push(
        mesh(cyl(0.18, 5, 8), M.steel, [x + dx, -1, -5]),
        mesh(coil(0.75, 3, 6, 0.1), M.steel, [x + dx, -0.5, -5]), // valve spring
        mesh(cyl(1.1, 0.25, 24), M.steel, [x + dx, -3.4, -5]),
      );
    }
  }
  return group(
    mesh(rbox(50, 10, 25, 0.6), see(M.castAluminum, 0.5)),
    X.flatMap((x) => [-12.6, 12.6].map((z) => mesh(cyl(1.3, 0.3, 24), M.soot, [x, -1, z], [PI / 2, 0, 0]))), // ports
    valves,
  );
}

function lobe(angle) {
  const s = new THREE.Shape();
  s.absarc(0, 0, 1.4, 0.8 * PI, 2.2 * PI, false); // base circle
  s.absarc(0, 1.3, 0.7, 0, PI, false); // nose: this pushes the valve open
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 24 });
  return g.rotateX(PI / 2).translate(0, 0.5, 0).rotateY(angle);
}

// Local y runs along the shaft (world -x).
function camshaft() {
  const parts = [mesh(cyl(0.9, 48, 24), M.steel)];
  X.forEach((x, i) => [-1.8, 1.8].forEach((dx, j) => parts.push(mesh(lobe(i * 1.6 + j * 2.2).translate(0, -(x + dx), 0), M.steel))));
  for (const y of [-22, -11, 0, 11, 22]) parts.push(mesh(cyl(1.25, 1.4, 32), M.steel, [0, y, 0])); // bearing journals
  parts.push(mesh(cyl(3.1, 1.2, 48), M.darkSteel, [0, -24.6, 0]), mesh(around(32, 3.2, () => new THREE.BoxGeometry(0.5, 1.2, 0.4)), M.darkSteel, [0, -24.6, 0])); // sprocket
  return group(parts);
}

function plug() {
  const ribs = [v2(0, -1.2), v2(0.55, -1.2), v2(0.55, 0.2)];
  for (let y = 0.4; y <= 1.8; y += 0.4) ribs.push(v2(0.63, y), v2(0.55, y + 0.2));
  ribs.push(v2(0.45, 3.4), v2(0, 3.4));
  return group(
    mesh(cyl(0.68, 2.2, 24), M.steel, [0, -3.4, 0]),
    mesh(coil(0.7, 2, 9, 0.06), M.steel, [0, -3.4, 0]), // threads
    mesh(cyl(0.95, 1.1, 6), M.steel, [0, -1.75, 0]), // hex for the wrench
    mesh(new THREE.LatheGeometry(ribs, 32), M.ceramic), // ribbed ceramic insulator
    mesh(cyl(0.25, 1.1, 16), M.steel, [0, 3.95, 0]), // terminal
    mesh(cyl(0.12, 0.5, 8), M.steel, [0, -4.75, 0]), // electrode
  );
}

const valveCover = () => {
  const red = paint("#b91c1c");
  return group(
    mesh(rbox(48, 4, 22, 1.4), red, [0, -0.5, 0]),
    [-6, -2.5, 2.5, 6].map((z) => mesh(rbox(40, 0.6, 1, 0.25), red, [0, 1.7, z])), // cooling ribs
    X.map((x) => mesh(cyl(1.1, 0.2, 24), M.rubber, [x, 1.55, 0])), // spark plug wells
    mesh(cyl(1.6, 1.2, 32), plastic("#111111", 0.4), [-14, 2, -6]), // oil filler cap
    mesh(rbox(49, 0.6, 23, 0.25), M.castAluminum, [0, -2.3, 0]),
    [-22, 22].flatMap((x) => [-9.5, 9.5].map((z) => mesh(cyl(0.45, 0.5, 6), M.steel, [x, 1.6, z]))), // bolts
  );
};

// The belt loop lives in the y-z plane: cam pulley at local y=+18, crank pulley at y=-18.
function timingBelt() {
  const loop = (r) => [
    [0, 18, r, 0, PI],
    [0, -18, r, PI, 2 * PI],
  ];
  const outer = new THREE.Shape();
  for (const [x, y, r, a, b] of loop(3.9)) outer.absarc(x, y, r, a, b, false);
  const inner = new THREE.Path();
  for (const [x, y, r, a, b] of loop(3.1)) inner.absarc(x, y, r, a, b, false);
  outer.holes.push(inner);
  const belt = new THREE.ExtrudeGeometry(outer, { depth: 2, bevelEnabled: false, curveSegments: 32 }).translate(0, 0, -1).rotateY(PI / 2);
  return group(
    mesh(belt, M.rubber),
    [18, -18].map((y) => mesh(cyl(3.1, 2.4, 48), M.darkSteel, [0, y, 0], [0, 0, PI / 2])), // pulleys
    mesh(cyl(1.2, 2.2, 24), M.steel, [0, 0, 4.5], [0, 0, PI / 2]), // tensioner keeps the belt tight
  );
}

// Head face is at local z=+3 (intake sits on the -z side of the engine).
const intake = () =>
  group(
    mesh(cyl(2.6, 38, 40), M.castAluminum, [0, 0, -1], [0, 0, PI / 2]), // plenum
    X.map((x) => mesh(cyl(1.2, 4.5, 24), M.castAluminum, [x, 0, 2.3], [PI / 2, 0, 0])), // runners
    mesh(cyl(2.2, 4, 32), M.aluminum, [-21, 0, -1], [0, 0, PI / 2]), // throttle body
    mesh(cyl(1.9, 0.3, 32), M.darkSteel, [-23.1, 0, -1], [0, 0, PI / 2]),
  );

// Head face is at local z=-3.
const exhaust = () =>
  group(
    X.map((x) => mesh(pipe([[x, 0, -3], [x, -0.5, 0], [x * 0.45, -3, 2], [0, -5.5, 2.5]], 1.1), M.heatTint)),
    X.map((x) => mesh(rbox(3.4, 3.4, 0.4, 0.2), M.heatTint, [x, 0, -2.8])), // flanges
    mesh(cyl(1.6, 5, 24), M.heatTint, [0, -8, 2.5]), // collector
  );

const each = (prefix, n, make) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}-${i + 1}`, make]));

export const ENGINE_REAL = {
  block,
  ...each("piston", 4, piston),
  ...each("rod", 4, rod),
  crankshaft,
  flywheel,
  "oil-pan": oilPan,
  head,
  camshaft,
  ...each("plug", 4, plug),
  "valve-cover": valveCover,
  "timing-belt": timingBelt,
  intake,
  exhaust,
};
