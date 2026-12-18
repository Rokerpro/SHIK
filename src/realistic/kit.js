// Building blocks for realistic part models: materials, shape helpers. Units: cm.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { brushed, grain, weave, fibers, noise } from "./textures.js";

export { THREE };
export const PI = Math.PI;
export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const v2 = (x, y) => new THREE.Vector2(x, y);

// --- materials (the viewer clones them per part, so sharing is fine) ---
const phys = (o) => new THREE.MeshPhysicalMaterial(o);
const machined = (color, roughness) => phys({ color, metalness: 1, roughness, bumpMap: brushed, bumpScale: 0.6, anisotropy: 0.5 });
const cast = (color, metalness, roughness) => phys({ color, metalness, roughness, bumpMap: grain, bumpScale: 1.2 });
export const M = {
  steel: machined("#c4c8ce", 0.28),
  darkSteel: machined("#5f646b", 0.42),
  forged: cast("#8d939b", 1, 0.45),
  aluminum: machined("#d5d8dc", 0.3),
  castAluminum: cast("#b9b6ae", 0.85, 0.6),
  castIron: cast("#5b5f66", 0.8, 0.7),
  heatTint: cast("#7d5a45", 0.85, 0.5),
  rubber: new THREE.MeshStandardMaterial({ color: "#1a1a1a", roughness: 0.92, bumpMap: noise, bumpScale: 1.5 }),
  carbon: phys({ color: "#1b1d21", roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15, bumpMap: weave, bumpScale: 1, roughnessMap: weave }),
  ceramic: phys({ color: "#f4f1ea", roughness: 0.25, clearcoat: 0.6 }),
  soot: new THREE.MeshStandardMaterial({ color: "#151515", roughness: 1 }),
};
export const paint = (color) => phys({ color, metalness: 0.3, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.15 });
export const plastic = (color, roughness = 0.5) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, bumpMap: noise, bumpScale: 0.3 });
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
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, sheen: 0.4, sheenColor: "#ff8a8a", sheenRoughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.3, bumpMap: fibers, bumpScale: 1.5 });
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
