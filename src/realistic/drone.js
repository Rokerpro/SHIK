// Realistic models for the quadcopter scene (local frames match scenes/drone.js).
import { THREE, PI, M, plastic, see, mesh, group, rbox, cyl, ring, around, pipe, glow, pcb } from "./kit.js";

const carbon = new THREE.MeshPhysicalMaterial({ color: "#1b1d21", roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
const lensGlass = new THREE.MeshPhysicalMaterial({ color: "#0c4a6e", roughness: 0.02, clearcoat: 1, metalness: 0.5 });

const motor = () =>
  group(
    mesh(cyl(1.5, 0.8, 40), M.darkSteel, [0, -0.85, 0]), // base and stator mount
    mesh(cyl(1.45, 1.5, 40), M.aluminum, [0, 0.3, 0]), // spinning bell
    mesh(around(8, 1.46, () => new THREE.BoxGeometry(0.06, 1, 0.35)), M.soot, [0, 0.3, 0]), // cooling slots
    mesh(cyl(0.2, 0.6, 16), M.steel, [0, 1.3, 0]), // shaft
  );

// Two pitched blades plus a faint disc showing the spin.
const prop = (p) => {
  const mat = plastic(p.color, 0.35);
  const blade = (a) => mesh(rbox(5.6, 0.12, 1.1, 0.05).translate(3.4, 0, 0).rotateX(0.28).rotateY(a), mat);
  return group(
    blade(0),
    blade(PI),
    mesh(cyl(0.6, 0.5, 24), mat),
    mesh(cyl(0.35, 0.4, 6), M.steel, [0, 0.4, 0]), // prop nut
    mesh(cyl(6.5, 0.02, 64), see(plastic(p.color), 0.12)),
  );
};

const arm = () =>
  group(
    mesh(rbox(28, 1.2, 2.2, 0.5), carbon),
    [-14, 14].map((x) => mesh(cyl(1.8, 0.25, 32), carbon, [x, 0.6, 0])), // motor mounts
  );

const leg = () =>
  group(
    [-2.5, 2.5].map((z) => mesh(pipe([[0, 2.5, z * 0.6], [0, 0, z * 1.1], [0, -2.2, z * 1.5]], 0.25), carbon)),
    mesh(cyl(0.35, 10, 16), carbon, [0, -2.3, 0], [PI / 2, 0, 0]), // skid
    [-5, 5].map((z) => mesh(cyl(0.42, 0.4, 16), M.rubber, [0, -2.3, z], [PI / 2, 0, 0])),
  );

export const DRONE_REAL = {
  body: () =>
    group(
      mesh(rbox(10, 3, 14, 1.2), see(plastic("#1f2937", 0.3), 0.45)),
      mesh(rbox(10.2, 0.3, 14.2, 0.15), plastic("#e5e7eb", 0.4), [0, -1.35, 0]), // seam band
    ),
  "arm-a": arm,
  "arm-b": arm,
  ...Object.fromEntries(["fr", "fl", "br", "bl"].flatMap((c) => [[`motor-${c}`, motor], [`prop-${c}`, prop]])),
  battery: () =>
    group(
      mesh(rbox(7, 2.5, 9, 0.4), plastic("#262626", 0.5)),
      mesh(rbox(7.05, 2.55, 3, 0.4), plastic("#facc15", 0.4)), // label wrap
      [-0.6, 0.6].map((x, i) => mesh(pipe([[x, 0.8, -4.5], [x, 0.8, -5.6], [x * 1.5, 0.2, -6.6]], 0.18), plastic(i ? "#dc2626" : "#111"))),
      mesh(rbox(1.8, 0.8, 1, 0.15), plastic("#eab308", 0.4), [0, 0.2, -7]), // plug
    ),
  "flight-controller": () =>
    group(
      pcb(3.6, 0.15, 3.6, "#111827", [[0, 0, 1.2, 1.2], [-1, 1, 0.6, 0.6], [1, -1, 0.5, 0.8]]),
      [-1.5, 1.5].flatMap((x) => [-1.5, 1.5].map((z) => mesh(cyl(0.18, 0.9, 6), plastic("#e5e7eb"), [x, -0.1, z]))), // standoffs
      mesh(cyl(0.1, 0.05, 12), glow("#3b82f6", 2), [1.3, 0.1, 1.3]), // status light
    ),
  esc: () => pcb(4.5, 0.2, 4.5, "#1e40af", [[-1.2, -1.2, 0.8, 0.8], [1.2, -1.2, 0.8, 0.8], [-1.2, 1.2, 0.8, 0.8], [1.2, 1.2, 0.8, 0.8], [0, 0, 1, 1]]),
  "gps-mast": () => group(mesh(cyl(0.2, 5, 16), carbon), mesh(rbox(0.7, 0.8, 0.7, 0.15), plastic("#374151"), [0, -1, 0])),
  gps: () =>
    group(
      mesh(cyl(1.5, 1, 48, 1.75), plastic("#f1f5f9", 0.35)),
      mesh(new THREE.ConeGeometry(0.5, 1, 3).rotateX(-PI / 2).scale(1, 0.05, 1), plastic("#1f2937"), [0, 0.52, 0]), // "front" arrow
      mesh(ring(1.62, 0.06), glow("#22c55e", 1.2), [0, -0.3, 0], [PI / 2, 0, 0]),
    ),
  camera: () =>
    group(
      mesh(rbox(3, 2.6, 2.8, 0.6), plastic("#1f2937", 0.35)),
      [-1.7, 1.7].map((x) => mesh(rbox(0.3, 3.2, 1.6, 0.12), M.darkSteel, [x, 0.4, -0.4])), // gimbal arms
    ),
  // Local +y points forward (out of the camera).
  lens: () =>
    group(
      mesh(cyl(0.9, 1, 40), M.darkSteel),
      mesh(cyl(0.7, 0.06, 40), lensGlass, [0, 0.5, 0]),
      mesh(ring(0.82, 0.08), M.steel, [0, 0.5, 0], [PI / 2, 0, 0]),
    ),
  "leg-left": leg,
  "leg-right": leg,
};
