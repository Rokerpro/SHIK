// Motion for generated scenes: turns scene.motion (Claude's data, checked by sanitizeScene) into the viewer's
// moves, part id -> (angle) => { at, turn, scale }. One cycle is a full turn of `angle`. The kinds are explained in ai.js.
import * as THREE from "three";

const vector = ({ x, y, z }) => new THREE.Vector3(x, y, z);
const TURN = 2 * Math.PI;

// Out and back once between `start` and `end` of each repeat: 0 at rest, 1 at the far end.
function wave({ speed, start, end }, cycles) {
  const p = (((cycles * speed) % 1) + 1) % 1;
  return p <= start || p >= end ? 0 : (1 - Math.cos((TURN * (p - start)) / (end - start))) / 2;
}

// Applies one motion entry to a pose { position, turn, scale }, in place.
function step(m, cycles, pose) {
  const axis = vector(m.axis).normalize();
  const center = vector(m.center);
  if (m.kind === "slide") return pose.position.addScaledVector(axis, m.amount * wave(m, cycles));
  if (m.kind === "pulse") {
    const s = 1 + m.amount * wave(m, cycles);
    pose.position.sub(center).multiplyScalar(s).add(center);
    pose.scale *= s;
    return;
  }
  const q = new THREE.Quaternion().setFromAxisAngle(axis, m.kind === "swing" ? (m.amount * wave(m, cycles) * Math.PI) / 180 : TURN * m.speed * cycles);
  pose.position.sub(center).applyQuaternion(q).add(center);
  if (m.kind !== "orbit") pose.turn.premultiply(q);
}

export function motionOf({ parts, motion = [] }) {
  const rest = new Map(parts.map((p) => [p.id, vector(p.position)]));
  const pose = (id, cycles) => {
    const out = { position: rest.get(id).clone(), turn: new THREE.Quaternion(), scale: 1 };
    for (const m of motion) if (m.kind !== "link" && m.parts.includes(id)) step(m, cycles, out);
    return out;
  };
  // A rod keeps its place between its two ends, and turns with the line that joins them.
  const linked = (id, [from, to], cycles) => {
    const [a, b, c] = [from, to, id].map((k) => rest.get(k));
    const line = b.clone().sub(a);
    const along = c.clone().sub(a).dot(line) / (line.lengthSq() || 1);
    const [a2, b2] = [from, to].map((k) => pose(k, cycles).position);
    const line2 = b2.clone().sub(a2);
    const turn = new THREE.Quaternion().setFromUnitVectors(line.clone().normalize(), line2.clone().normalize());
    const aside = c.clone().sub(a).addScaledVector(line, -along).applyQuaternion(turn);
    return { position: a2.addScaledVector(line2, along).add(aside), turn, scale: 1 };
  };

  const moves = {};
  for (const id of new Set(motion.flatMap((m) => m.parts))) {
    const link = motion.find((m) => m.kind === "link" && m.parts.includes(id));
    moves[id] = (angle) => {
      const { position, turn, scale } = link ? linked(id, link.ends, angle / TURN) : pose(id, angle / TURN);
      const { x, y, z } = new THREE.Euler().setFromQuaternion(turn);
      return { at: position.sub(rest.get(id)).toArray(), turn: [x, y, z], scale: [scale, scale, scale] };
    };
  }
  return Object.keys(moves).length ? moves : null;
}

// Whether a part turns around its own long axis (a wheel or a gear, not a swinging lever).
export function spinsOnAxis(move, { rotation: r }) {
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(move?.turn ?? [0, 0, 0])));
  const axis = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(...[r.x, r.y, r.z].map(THREE.MathUtils.degToRad)));
  return turn.angleTo(new THREE.Quaternion()) > 1e-3 && axis.clone().applyQuaternion(turn).distanceTo(axis) < 1e-3;
}
