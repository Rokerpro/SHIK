// Model output is untrusted: clamp every number, whitelist shapes/colors, drop dangling tour ids.
export const SHAPES = ["box", "cylinder", "sphere", "cone", "torus"];

const num = (v, d = 0, lim = 1000) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : d);
const vec = (v, d = 0) => ({ x: num(v?.x, d), y: num(v?.y, d), z: num(v?.z, d) });
const size = (v) => ({ x: Math.max(0.01, num(v?.x, 1)), y: Math.max(0.01, num(v?.y, 1)), z: Math.max(0.01, num(v?.z, 1)) });
const str = (v, d = "") => (typeof v === "string" ? v : d);

export function sanitizeScene(s) {
  if (!s || !Array.isArray(s.parts) || s.parts.length === 0) throw new Error("The model returned no parts.");
  const seen = new Set();
  const parts = s.parts.slice(0, 80).map((p, i) => {
    let id = str(p?.id) || `part-${i}`;
    if (seen.has(id)) id = `${id}-${i}`;
    seen.add(id);
    return {
      id,
      name: str(p?.name, "Part"),
      description: str(p?.description),
      shape: SHAPES.includes(p?.shape) ? p.shape : "box",
      size: size(p?.size),
      position: vec(p?.position),
      rotation: vec(p?.rotation),
      explode: vec(p?.explode),
      color: /^#[0-9a-f]{6}$/i.test(p?.color) ? p.color : "#9a9a9a",
      opacity: Math.max(0.1, Math.min(1, num(p?.opacity, 1))),
    };
  });
  const tour = (Array.isArray(s.tour) ? s.tour : []).slice(0, 12).map((t) => ({
    title: str(t?.title),
    text: str(t?.text),
    focus: (Array.isArray(t?.focus) ? t.focus : []).filter((id) => seen.has(id)),
  }));
  return { title: str(s.title, "Untitled"), summary: str(s.summary), parts, tour };
}
