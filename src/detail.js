// Realistic detail for generated scenes. Claude describes each part as a few detailed shapes with
// real materials (data, never code). This checks that data; realistic/generated.js builds the meshes.

export const KINDS = ["box", "cylinder", "sphere", "torus", "lathe", "pipe", "coil"];
export const MATERIALS = ["steel", "dark-steel", "aluminum", "cast-aluminum", "cast-iron", "copper", "brass", "rubber", "carbon", "ceramic", "paint", "plastic", "glass", "tissue", "glow"];
const MAX_SHAPES = 12; // per part
const MAX_POINTS = 32;

const num = (v, d = 0, lim = 1000) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : d);
const pos = (v) => ({ x: num(v?.x), y: num(v?.y), z: num(v?.z) });
const len = (v, d = 1) => Math.max(0.01, num(v, d));

// Untrusted { parts: [{ id, shapes }] } from Claude, or { partId: [shape] } from a saved model -> { partId: [shape] }
// with every value checked and clamped.
export function sanitizeDetail(d, partIds) {
  const out = {};
  for (const p of Array.isArray(d?.parts) ? d.parts : Object.entries(d ?? {}).map(([id, shapes]) => ({ id, shapes }))) {
    if (!partIds.has(p?.id) || out[p.id]) continue;
    const shapes = (Array.isArray(p.shapes) ? p.shapes : []).slice(0, MAX_SHAPES).flatMap((s) => {
      if (!KINDS.includes(s?.kind)) return [];
      const points = (Array.isArray(s.points) ? s.points : []).slice(0, MAX_POINTS).map(pos);
      if ((s.kind === "lathe" || s.kind === "pipe") && points.length < 2) return [];
      return [{
        kind: s.kind,
        size: { x: len(s.size?.x), y: len(s.size?.y), z: num(s.size?.z, 0) },
        points,
        position: pos(s.position),
        rotation: pos(s.rotation),
        material: MATERIALS.includes(s.material) ? s.material : "plastic",
        color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : "#9a9a9a",
        opacity: Math.max(0.1, Math.min(1, num(s.opacity, 1))),
      }];
    });
    if (shapes.length) out[p.id] = shapes;
  }
  return out;
}

