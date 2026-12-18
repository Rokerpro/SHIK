// Building blocks for realistic part models: materials, shape helpers. Units: cm.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export { THREE };
export const PI = Math.PI;
export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const v2 = (x, y) => new THREE.Vector2(x, y);

// --- materials (the viewer clones them per part, so sharing is fine) ---
const phys = (o) => new THREE.MeshPhysicalMaterial(o);
export const M = {
  steel: phys({ color: "#c4c8ce", metalness: 1, roughness: 0.28 }),
  darkSteel: phys({ color: "#5f646b", metalness: 1, roughness: 0.45 }),
  forged: phys({ color: "#8d939b", metalness: 1, roughness: 0.5 }),
  aluminum: phys({ color: "#d5d8dc", metalness: 1, roughness: 0.32 }),
  castAluminum: phys({ color: "#b9b6ae", metalness: 0.85, roughness: 0.6 }),
  castIron: phys({ color: "#5b5f66", metalness: 0.8, roughness: 0.7 }),
  heatTint: phys({ color: "#7d5a45", metalness: 0.85, roughness: 0.5 }),
  rubber: new THREE.MeshStandardMaterial({ color: "#1a1a1a", roughness: 0.95 }),
  ceramic: phys({ color: "#f4f1ea", roughness: 0.25, clearcoat: 0.6 }),
  soot: new THREE.MeshStandardMaterial({ color: "#151515", roughness: 1 }),
};
export const paint = (color) => phys({ color, metalness: 0.3, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.15 });
export const plastic = (color, roughness = 0.5) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
export function see(mat, opacity) {
  const m = mat.clone();
  Object.assign(m, { transparent: true, opacity, depthWrite: false });
  return m;
}

// --- objects ---
export function mesh(geo, mat, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = []) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}
export { mergeGeometries };
export const group = (...children) => new THREE.Group().add(...children.flat());

// --- geometry ---
export const rbox = (w, h, d, r = 0.3) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2) * 0.99);
export const cyl = (r, h, seg = 48, rBottom = r) => new THREE.CylinderGeometry(r, rBottom, h, seg);
export const ring = (r, tube, seg = 64) => new THREE.TorusGeometry(r, tube, 12, seg); // in the x-y plane

// `count` copies of make() spaced around the y axis at `radius`, merged into one geometry (gear teeth, bolts).
export function around(count, radius, make, start = 0) {
  const gs = [];
  for (let i = 0; i < count; i++) {
    const g = make();
    g.translate(radius, 0, 0);
    g.rotateY(start + (i / count) * 2 * PI);
    gs.push(g);
  }
  return mergeGeometries(gs);
}

class Helix extends THREE.Curve {
  constructor(r, h, turns) {
    super();
    Object.assign(this, { r, h, turns });
  }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * this.turns * 2 * PI;
    return target.set(Math.cos(a) * this.r, t * this.h - this.h / 2, Math.sin(a) * this.r);
  }
}
// A coil along the y axis, centered on the origin: springs, screw threads.
export const coil = (r, h, turns, tube) => new THREE.TubeGeometry(new Helix(r, h, turns), Math.ceil(turns * 24), tube, 8, false);

// A tube through points [[x,y,z], ...]: pipes, cables, hoses.
export const pipe = (points, r, seg = 48) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => v3(...p))), seg, r, 16, false);

// Muscle-like surface for organs: soft sheen, slightly wet.
export const tissue = (color, opacity = 1) => {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, sheen: 0.4, sheenColor: "#ff8a8a", sheenRoughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.3 });
  return opacity < 1 ? see(m, opacity) : m;
};
export const glow = (color, intensity = 1) => new THREE.MeshStandardMaterial({ color: "#000000", emissive: color, emissiveIntensity: intensity, roughness: 0.2 });
// Circuit board with a few chips scattered on top. w x d board, chips as [x, z, w, d] on its top face.
export function pcb(w, h, d, color, chips = []) {
  return group(
    mesh(rbox(w, h, d, Math.min(h / 2, 0.1)), plastic(color, 0.6)),
    chips.map(([x, z, cw, cd]) => mesh(rbox(cw, 0.15, cd, 0.04), plastic("#151515", 0.4), [x, h / 2 + 0.07, z])),
  );
}
