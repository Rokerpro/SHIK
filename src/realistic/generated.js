// Builds the meshes for Claude's realistic detail (checked by sanitizeDetail in ../detail.js) with the realistic kit.
import { THREE, M, paint, plastic, see, tissue, glow, mesh, group, rbox, cyl, ring, coil, pipe, v2 } from "./kit.js";

const metal = (color, roughness) => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness });
function material(s) {
  const m = {
    steel: M.steel, "dark-steel": M.darkSteel, aluminum: M.aluminum, "cast-aluminum": M.castAluminum, "cast-iron": M.castIron,
    copper: metal("#c87533", 0.3), brass: metal("#c9a44c", 0.3), rubber: M.rubber, carbon: M.carbon, ceramic: M.ceramic,
    paint: paint(s.color), plastic: plastic(s.color), tissue: tissue(s.color), glow: glow(s.color, 1.5),
    glass: new THREE.MeshPhysicalMaterial({ color: s.color, roughness: 0.05, transmission: 0.9, thickness: 0.5, transparent: true, opacity: 0.4 }),
  }[s.material];
  return s.opacity < 1 && s.material !== "glass" ? see(m, s.opacity) : m;
}

function geometry({ kind, size, points }) {
  const { x, y, z } = size;
  switch (kind) {
    case "box": return rbox(x, y, Math.max(0.01, z || x), Math.min(x, y, z || x) * 0.12);
    case "cylinder": return cyl(x / 2, y, 48, z > 0 ? z / 2 : x / 2); // z = bottom diameter, for cones and tapers
    case "sphere": return new THREE.SphereGeometry(0.5, 48, 32).scale(x, y, Math.max(0.01, z || x)); // ellipsoids for organs
    case "torus": return ring(x / 2, y / 2);
    case "lathe": return new THREE.LatheGeometry(points.map((p) => v2(Math.max(0, p.x), p.y)), 48);
    case "pipe": return pipe(points.map((p) => [p.x, p.y, p.z]), x / 2);
    case "coil": return coil(x / 2, y, Math.max(1, Math.min(50, z || 5)), x * 0.04);
  }
}

const DEG = Math.PI / 180;
// { partId: [shape] } -> builders for the viewer (each part built in its own local frame).
export function buildDetail(detail) {
  const builders = {};
  for (const [id, shapes] of Object.entries(detail))
    builders[id] = () => group(shapes.map((s) => mesh(geometry(s), material(s), [s.position.x, s.position.y, s.position.z], [s.rotation.x * DEG, s.rotation.y * DEG, s.rotation.z * DEG])));
  return builders;
}
