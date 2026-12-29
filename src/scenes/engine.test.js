import test from "node:test";
import assert from "node:assert/strict";
import { ENGINE, ENGINE_MOTION } from "./engine.js";

const part = (id) => ENGINE.parts.find((p) => p.id === id);
// A point `up` units above the part's center (y, z), after the crank has turned by a.
function point(id, a, up = 0) {
  const { position } = part(id);
  const { at = [0, 0, 0], turn = [0, 0, 0] } = ENGINE_MOTION[id](a);
  return [position.y + at[1] + up * Math.cos(turn[0]), position.z + at[2] + up * Math.sin(turn[0])];
}
const near = (p, q) => p.forEach((v, i) => assert.ok(Math.abs(v - q[i]) < 1e-9, `${p} is not ${q}`));

test("the engine stays joined up through a whole turn", () => {
  for (const id of Object.keys(ENGINE_MOTION)) assert.ok(part(id), `${id} is a part`);
  for (let i = 1; i <= 4; i++)
    for (let a = 0; a < 2 * Math.PI; a += 0.1) {
      near(point(`rod-${i}`, a, -7), point(`crank-pin-${i}`, a)); // big end on the crank pin
      near(point(`rod-${i}`, a, 7.5), point(`piston-${i}`, a, -2.5)); // small end on the piston pin
    }
});

test("parts start from their resting place, and a half turn swaps the pistons", () => {
  for (const move of Object.values(ENGINE_MOTION)) near([...(move(0).at ?? []), ...(move(0).turn ?? [])], Array(6).fill(0));
  near(point("piston-1", Math.PI), point("piston-2", 0));
  near(point("piston-2", Math.PI), point("piston-1", 0));
});
