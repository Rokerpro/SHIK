// Helpers for hand-written scenes. Arrays in, scene-schema objects out. Units: cm, y up.
const v = ([x = 0, y = 0, z = 0] = []) => ({ x, y, z });

// size: [x, y?, z?]; missing values default to x (spheres need only a diameter).
export function part(id, name, description, shape, size, position, explode, color, { opacity = 1, rotation } = {}) {
  return { id, name, description, shape, size: v([size[0], size[1] ?? size[0], size[2] ?? size[0]]), position: v(position), rotation: v(rotation), explode: v(explode), color, opacity };
}

// A cylinder from point a to point b in the x-y plane (at depth z). For frames, rods, pipes.
export function tube(id, name, description, [ax, ay], [bx, by], z, dia, explode, color, opts = {}) {
  const dx = bx - ax;
  const dy = by - ay;
  const angle = Math.round((Math.atan2(-dx, dy) * 180) / Math.PI * 10) / 10;
  return part(id, name, description, "cylinder", [dia, Math.round(Math.hypot(dx, dy) * 10) / 10], [(ax + bx) / 2, (ay + by) / 2, z], explode, color, { ...opts, rotation: [0, 0, angle] });
}
