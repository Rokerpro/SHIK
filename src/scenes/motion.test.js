import test from "node:test";
import assert from "node:assert/strict";
import { DRONE, DRONE_MOTION } from "./drone.js";
import { BICYCLE, BICYCLE_MOTION } from "./bicycle.js";
import { HEART, HEART_MOTION, beat } from "./heart.js";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} is not ${b}`);

for (const [scene, motion] of [[DRONE, DRONE_MOTION], [BICYCLE, BICYCLE_MOTION], [HEART, HEART_MOTION]])
  test(`${scene.title}: moving parts exist and start at rest`, () => {
    for (const [id, move] of Object.entries(motion)) {
      assert.ok(scene.parts.some((p) => p.id === id), `${id} is a part`);
      for (const v of [...(move(0).at ?? []), ...(move(0).turn ?? [])]) near(v, 0, id);
      for (const v of move(0).scale ?? []) near(v, 1, id);
    }
  });

test("propellers turn the way their descriptions say, with their motors", () => {
  for (const id of ["fr", "fl", "br", "bl"]) {
    const clockwise = / spins clockwise/.test(DRONE.parts.find((p) => p.id === `prop-${id}`).description);
    assert.equal(DRONE_MOTION[`prop-${id}`](1).turn[1] < 0, clockwise);
    assert.deepEqual(DRONE_MOTION[`motor-${id}`](1), DRONE_MOTION[`prop-${id}`](1));
  }
});

test("bicycle: the pedal stays on the crank, and the link runs smoothly forward along the top", () => {
  const at = (id, a) => {
    const { position: p } = BICYCLE.parts.find((p) => p.id === id);
    const [x, y] = BICYCLE_MOTION[id](a).at;
    return [p.x + x, p.y + y];
  };
  assert.ok(at("master-link", 0.1)[0] > at("master-link", 0)[0]);
  assert.ok(at("pedal", 0.1)[0] < at("pedal", 0)[0]); // at the bottom of the stroke the foot moves back
  for (let a = 0; a < 30; a += 0.01) {
    const [px, py] = at("pedal", a);
    const [cx, cy] = at("crank", a);
    near(px, 2 * cx + 8, "pedal x"); // the bottom bracket is at (-8, 28), and the crank's center halfway out
    near(py, 2 * cy - 28, "pedal y");
    const [p, q] = [at("master-link", a), at("master-link", a + 0.01)];
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.11, `link jumps at ${a}`);
  }
});

test("drone: left and right are the drone's own, and each arm reaches the motors it names", () => {
  const p = Object.fromEntries(DRONE.parts.map((p) => [p.id, p]));
  assert.ok(p.camera.position.z > 0); // facing +z with y up, right is -x
  for (const id of ["motor-fr", "motor-br", "prop-fr", "prop-br", "leg-right"]) assert.ok(p[id].position.x < 0, id);
  for (const id of ["motor-fl", "motor-bl", "prop-fl", "prop-bl", "leg-left"]) assert.ok(p[id].position.x > 0, id);
  for (const [arm, motor] of [["arm-a", "motor-fr"], ["arm-a", "motor-bl"], ["arm-b", "motor-fl"], ["arm-b", "motor-br"]]) {
    const a = (p[arm].rotation.y * Math.PI) / 180; // the arm runs along (cos a, -sin a) in x, z
    near(p[motor].position.x * Math.sin(a) + p[motor].position.z * Math.cos(a), 0, `${arm} to ${motor}`);
  }
});

test("heart: spark, then atria, then ventricles, then arteries, and the valves shut as the ventricles squeeze", () => {
  const steps = ["spark", "atria", "ventricles", "arteries"];
  const peak = (step) => Array.from({ length: 100 }, (_, i) => i / 100).reduce((best, p) => (beat(p * Math.PI)[step] > beat(best * Math.PI)[step] ? p : best), 0);
  const peaks = steps.map(peak);
  assert.deepEqual(peaks, [...peaks].sort((a, b) => a - b));
  assert.equal(new Set(peaks).size, 4);
  const squeezed = peak("ventricles") * Math.PI;
  assert.ok(HEART_MOTION["left-ventricle"](squeezed).scale[0] < 0.9);
  assert.ok(HEART_MOTION["mitral-valve"](squeezed).scale[0] < 0.6);
  near(HEART_MOTION["mitral-valve"](peak("atria") * Math.PI).scale[0], 1, "open while the atria squeeze");
});
