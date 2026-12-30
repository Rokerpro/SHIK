// Model output is untrusted: clamp every number, whitelist shapes/colors, drop dangling tour ids.
export const SHAPES = ["box", "cylinder", "sphere", "cone", "torus"];
export const MOVES = ["spin", "orbit", "swing", "slide", "pulse", "link"];

const num = (v, d = 0, lim = 1000) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : d);
const vec = (v, d = 0) => ({ x: num(v?.x, d), y: num(v?.y, d), z: num(v?.z, d) });
const size = (v) => ({ x: Math.max(0.01, num(v?.x, 1)), y: Math.max(0.01, num(v?.y, 1)), z: Math.max(0.01, num(v?.z, 1)) });
const str = (v, d = "") => (typeof v === "string" ? v : d);

const MOST = { swing: 180, slide: 1000, pulse: 0.9 }; // the largest `amount` of each kind
function sanitizeMotion(list, ids) {
  return (Array.isArray(list) ? list : []).slice(0, 60).flatMap((m) => {
    const known = (v) => [...new Set(Array.isArray(v) ? v : [])].filter((id) => ids.has(id));
    const parts = known(m?.parts);
    const ends = m?.kind === "link" ? known(m.ends).filter((id) => !parts.includes(id)) : [];
    if (!MOVES.includes(m?.kind) || !parts.length || (m.kind === "link" && ends.length !== 2)) return [];
    const axis = vec(m.axis);
    const turns = m.kind === "spin" || m.kind === "orbit";
    const speed = num(m.speed, 1, 6);
    const [start, end] = [num(m.start), num(m.end, 1)].map((v) => Math.max(0, Math.min(1, v)));
    const whole = end - start < 0.05; // empty or backwards
    return [{
      kind: m.kind,
      parts,
      ends,
      axis: axis.x || axis.y || axis.z ? axis : { x: 0, y: 1, z: 0 },
      center: vec(m.center),
      amount: num(m.amount, 0, MOST[m.kind] ?? 0),
      speed: turns ? speed : Math.abs(speed) || 1,
      start: whole ? 0 : start,
      end: whole ? 1 : end,
    }];
  });
}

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
  const motion = sanitizeMotion(s.motion, seen);
  return { title: str(s.title, "Untitled"), summary: str(s.summary), parts, tour, ...(motion.length && { motion }) };
}
