// Realistic models for the heart scene (local frames match scenes/heart.js).
// Muscle-colored tissue, but tinted blue/red so the textbook color code still reads.
import { THREE, PI, mesh, group, cyl, ring, pipe, v2, tissue, glow } from "./kit.js";

const MUSCLE_R = "#5a2a5c"; // right side, oxygen-poor
const MUSCLE_L = "#8f1d24"; // left side, oxygen-rich
const VEIN = "#45399a";
const ARTERY = "#b0281f";
const VALVE = "#f3d6d0";

// Rounded chamber: an ellipsoid a little squashed, so it looks less like a ball.
const atrium = (color) => (p) => mesh(new THREE.SphereGeometry(p.size.x / 2, 48, 32).scale(1, 0.85, 0.9), tissue(color, 0.72));

// Ventricle: a rounded cone, tip at +y (the part rotation flips it to point down).
function ventricle(color) {
  return (p) => {
    const R = p.size.x / 2;
    const h = p.size.y;
    const pts = [];
    for (let a = -PI / 2; a <= 0; a += PI / 16) pts.push(v2(R * Math.cos(a), -h / 2 + 0.4 * R * Math.sin(a))); // rounded base
    for (let t = 0.05; t <= 1; t += 0.05) pts.push(v2(R * Math.cos((t * PI) / 2) ** 0.8 * (1 - 0.1 * t), -h / 2 + t * h)); // taper to the apex
    pts.push(v2(0, h / 2));
    return mesh(new THREE.LatheGeometry(pts, 48), tissue(color, 0.72));
  };
}

// A blood vessel along local y with a soft rim at each end.
const vessel = (color) => (p) => {
  const r = p.size.x / 2;
  const h = p.size.y;
  return group(
    mesh(cyl(r, h, 40), tissue(color)),
    [-h / 2, h / 2].map((y) => mesh(ring(r * 0.92, r * 0.12, 40), tissue(color), [0, y, 0], [PI / 2, 0, 0])),
  );
};

// Valve ring with flaps meeting in the middle (ring lies in the local x-y plane).
const valve = (flaps) => (p) => {
  const r = p.size.x / 2;
  const mat = tissue(VALVE);
  const gap = 0.12;
  return group(
    mesh(ring(r, p.size.y / 2, 48), mat),
    Array.from({ length: flaps }, (_, i) =>
      mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.12, 24, 1, false, (i / flaps) * 2 * PI + gap, (2 * PI) / flaps - 2 * gap).rotateX(PI / 2), mat),
    ),
  );
};

export const HEART_REAL = {
  "right-atrium": atrium(MUSCLE_R),
  "left-atrium": atrium(MUSCLE_L),
  "right-ventricle": ventricle(MUSCLE_R),
  "left-ventricle": ventricle(MUSCLE_L),
  septum: () => mesh(new THREE.SphereGeometry(1, 32, 24).scale(0.3, 4.5, 2.5), tissue("#8e2442")),
  "tricuspid-valve": valve(3),
  "mitral-valve": valve(2),
  "superior-vena-cava": vessel(VEIN),
  "inferior-vena-cava": vessel(VEIN),
  "pulmonary-trunk": vessel(VEIN),
  // Local y runs along world -x; local +x is world up. Branches droop toward each lung.
  "pulmonary-arteries": () => mesh(pipe([[-0.8, -5, 0], [-0.1, -2.5, 0], [0.2, 0, 0], [-0.1, 2.5, 0], [-0.8, 5, 0]], 0.7), tissue(VEIN)),
  "pulmonary-veins": () => group([-0.6, 0.6].map((z) => mesh(pipe([[0, -2.5, z * 0.5], [0.2, 0, z], [0, 2.5, z * 1.6]], 0.45), tissue(ARTERY)))),
  "ascending-aorta": vessel(ARTERY),
  // The arch joins the ascending aorta (local -y end) to the descending aorta (local +y end),
  // with the three arteries to the head and arms rising from its top.
  "aortic-arch": () =>
    group(
      mesh(pipe([[-1.6, -1.9, 0.9], [0.6, -1.6, 0.6], [1.4, 0, 0], [0.8, 2.0, -0.8], [-0.8, 2.5, -1.1]], 1.15), tissue(ARTERY)),
      [-0.9, 0, 0.9].map((y) => mesh(pipe([[1.2, y, 0], [2.4, y * 1.2, 0.1], [3.4, y * 1.5, 0]], 0.38), tissue(ARTERY))),
    ),
  "descending-aorta": vessel(ARTERY),
  "sa-node": () => mesh(new THREE.SphereGeometry(0.45, 24, 16).scale(1, 0.6, 1), glow("#fcc419", 1.4)),
};
