// Realistic models for the bicycle scene (local frames match scenes/bicycle.js).
// Tubes made with tube() run along local y, from their start point (-y) to their end point (+y).
import { THREE, PI, M, paint, plastic, mesh, group, rbox, cyl, ring, around, pipe, mergeGeometries } from "./kit.js";

const alloy = M.aluminum;
const saddleMat = plastic("#16181d", 0.6);

const frameTube = (p) => group(mesh(cyl(p.size.x / 2, p.size.y, 32), paint(p.color)));

// Stays and fork legs come in pairs, one each side of the wheel: wide (zA) at the start, narrow (zB) at the end.
const pair = (zA, zB, extra = () => []) => (p) => {
  const h = p.size.y;
  const r = p.size.x / 2;
  const mat = paint(p.color);
  return group(
    [-1, 1].map((s) => mesh(pipe([[0, -h / 2, s * zA], [0, h / 2, s * zB]], r, 8), mat)),
    extra(h, mat),
  );
};

const tire = () => mesh(ring(34, 1.75, 96).scale(1, 1, 1.1), M.rubber);
const rim = () =>
  group(
    mesh(ring(31, 0.75, 96).scale(1, 1, 1.5), alloy),
    mesh(cyl(0.2, 2.2, 8), M.steel, [0, -30.6, 0]), // valve
  );

// Local y is the axle (world z); the wheel lies in the local x-z plane.
function spokes() {
  const spoke = (side) => {
    const L = Math.hypot(28.3, 2);
    return () => cyl(0.1, L, 5).rotateZ(PI / 2 + side * Math.atan2(2, 28.3)).translate(16.15, side * 1, 0);
  };
  return group(
    mesh(around(16, 0, spoke(1)), M.steel),
    mesh(around(16, 0, spoke(-1), PI / 16), M.steel),
    mesh(cyl(1.2, 5, 24), alloy), // hub
    [-2, 2].map((y) => mesh(cyl(2.2, 0.3, 32), alloy, [0, y, 0])), // hub flanges
  );
}

// A gear lying in the local x-z plane (axis = local y).
const cog = (r, y, teeth) => [cyl(r, 0.2, 48).translate(0, y, 0), around(teeth, r, () => new THREE.BoxGeometry(0.5, 0.2, 0.3)).translate(0, y, 0)];

function chainring() {
  const s = new THREE.Shape().absarc(0, 0, 9.6, 0, 2 * PI, false);
  s.holes.push(new THREE.Path().absarc(0, 0, 7.8, 0, 2 * PI, true));
  const disc = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 64 }).rotateX(PI / 2).translate(0, 0.15, 0);
  return group(
    mesh(disc, M.darkSteel),
    mesh(around(40, 9.85, () => new THREE.BoxGeometry(0.6, 0.3, 0.45)), M.darkSteel, [0, 0, 0]), // teeth
    mesh(around(5, 0, () => rbox(7.8, 0.4, 1.2, 0.18).translate(3.9, 0, 0)), alloy), // spider arms
    mesh(cyl(1.3, 2, 32), alloy, [0, -1, 0]), // axle
  );
}

// One run of roller chain along local y: side plates and pins every 1.27 cm (half an inch).
function chain(p) {
  const L = p.size.y;
  const n = Math.floor(L / 1.27);
  const plates = [];
  const pins = [];
  for (let i = 0; i < n; i++) {
    const y = -L / 2 + (i + 0.5) * 1.27;
    const z = i % 2 ? 0.45 : 0.32; // outer and inner links alternate
    plates.push(rbox(0.9, 1.35, 0.1, 0.04).translate(0, y, z), rbox(0.9, 1.35, 0.1, 0.04).translate(0, y, -z));
    pins.push(cyl(0.22, 1.05, 8).rotateX(PI / 2).translate(0, y - 0.635, 0));
  }
  return group(mesh(mergeGeometries(plates), M.steel), mesh(mergeGeometries(pins), M.darkSteel));
}

function saddle() {
  const s = new THREE.Shape();
  s.moveTo(13, 0).quadraticCurveTo(13, 2.2, 8, 2.4).lineTo(-2, 3.2).quadraticCurveTo(-9, 7.5, -13, 6);
  s.quadraticCurveTo(-14.5, 0, -13, -6).quadraticCurveTo(-9, -7.5, -2, -3.2).lineTo(8, -2.4).quadraticCurveTo(13, -2.2, 13, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.4, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.6, bevelSegments: 4, curveSegments: 24 });
  return group(
    mesh(g.rotateX(PI / 2).translate(0, 1.8, 0), saddleMat),
    [-1.4, 1.4].map((z) => mesh(pipe([[6, 0.2, z * 0.6], [3, -0.6, z], [-7, -0.6, z], [-10, 0.2, z * 2]], 0.18, 16), M.steel)), // rails
    mesh(rbox(3, 1, 3.6, 0.3), alloy, [-1, -1, 0]), // clamp
  );
}

export const BICYCLE_REAL = {
  "rear-tire": tire,
  "front-tire": tire,
  "rear-rim": rim,
  "front-rim": rim,
  "rear-spokes": spokes,
  "front-spokes": spokes,
  "seat-tube": frameTube,
  "top-tube": frameTube,
  "down-tube": frameTube,
  "head-tube": (p) => group(frameTube(p), [-1, 1].map((s) => mesh(cyl(2.5, 0.8, 32), M.darkSteel, [0, (s * p.size.y) / 2, 0]))), // headset bearings
  chainstays: pair(3.5, 1.6),
  seatstays: pair(3.5, 1.2),
  fork: pair(1.2, 3.6, (h, mat) => mesh(rbox(3, 2.4, 8.2, 0.8), mat, [0, -h / 2 + 1, 0])), // crown on top
  stem: (p) => group(mesh(cyl(p.size.x / 2, p.size.y, 24), alloy), mesh(cyl(1.6, 2.2, 24), alloy, [0, p.size.y / 2, 0], [PI / 2, 0, 0])),
  // Local y runs across the bike (world z).
  handlebar: () =>
    group(
      mesh(cyl(1.25, 46, 32), alloy),
      [-1, 1].map((s) => mesh(cyl(1.6, 10, 32), M.rubber, [0, s * 20, 0])), // grips
      [-1, 1].map((s) => mesh(rbox(5, 0.8, 0.5, 0.2), M.darkSteel, [2.4, s * 14, -0.6], [0, 0, 0.15])), // brake levers
    ),
  "seat-post": (p) => group(mesh(cyl(p.size.x / 2, p.size.y, 24), alloy), mesh(cyl(1.9, 1.4, 24), alloy, [0, -p.size.y / 2, 0])),
  saddle,
  chainring,
  crank: (p) =>
    group(
      mesh(rbox(1.8, p.size.y, 1.2, 0.5), alloy),
      [-1, 1].map((s) => mesh(cyl(1.3, 1.4, 32), alloy, [0, (s * p.size.y) / 2, 0], [PI / 2, 0, 0])),
    ),
  pedal: () =>
    group(
      mesh(rbox(8, 1, 6, 0.4), plastic("#111", 0.5)),
      mesh(cyl(0.45, 8, 16), M.steel, [0, 0, -1], [PI / 2, 0, 0]), // spindle
      [-1, 1].map((s) => mesh(rbox(0.3, 0.8, 3, 0.1), plastic("#f97316", 0.2), [s * 4, 0, 0])), // reflectors
    ),
  "chain-top": chain,
  "chain-bottom": chain,
  // Local y is the axle (world z): the biggest sprocket sits nearest the wheel.
  cassette: () => {
    const parts = [];
    for (let i = 0; i < 9; i++) {
      const r = 5 - i * 0.3;
      parts.push(...cog(r, -1.3 + i * 0.33, Math.round(r * 6.5)));
    }
    return group(mesh(mergeGeometries(parts), M.steel), mesh(cyl(1.4, 3.4, 24), M.darkSteel));
  },
  brake: () => {
    const red = paint("#dc2626");
    return group(
      mesh(rbox(1.4, 1, 6.4, 0.4), red, [0, 1.2, 0]),
      [-1, 1].map((s) => mesh(rbox(1, 3, 0.6, 0.25), red, [0, 0, s * 2.9])), // arms
      [-1, 1].map((s) => mesh(rbox(1.8, 0.9, 0.5, 0.2), M.rubber, [0, -1, s * 2.35])), // pads
      mesh(cyl(0.35, 2, 12), M.steel, [0, 2, 0]), // pivot bolt
    );
  },
};
