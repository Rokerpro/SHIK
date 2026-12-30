import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeScene } from "./sanitize.js";
import { motionOf, spinsOnAxis } from "./motion.js";
import { SCENES, MOTION } from "./scenes/index.js";

const part = (id, x, y, z = 0) => ({ id, position: { x, y, z }, size: { x: 1, y: 1, z: 1 } });
const Z = { x: 0, y: 0, z: 1 };
const O = { x: 0, y: 0, z: 0 };
const scene = (parts, motion) => sanitizeScene({ parts, motion });
const near = (a, b, msg = "") => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${msg} ${a} is not ${b}`));
const cycle = (c) => c * 2 * Math.PI;

test("spin carries parts around the axis and turns them; orbit keeps them upright", () => {
  const m = motionOf(scene([part("a", 2, 0), part("b", 2, 0)], [
    { kind: "spin", parts: ["a"], axis: Z, center: O, speed: 1 },
    { kind: "orbit", parts: ["b"], axis: Z, center: O, speed: -1 },
  ]));
  near(m.a(cycle(0.25)).at, [-2, 2, 0]); // (2, 0) -> (0, 2)
  near(m.a(cycle(0.25)).turn, [0, 0, Math.PI / 2]);
  near(m.b(cycle(0.25)).at, [-2, -2, 0]);
  near(m.b(cycle(0.25)).turn, [0, 0, 0]);
});

test("slide, swing and pulse rest outside their share of the cycle and peak in the middle of it", () => {
  const m = motionOf(scene([part("s", 0, 0), part("w", 0, -2), part("p", 1, 0)], [
    { kind: "slide", parts: ["s"], axis: { x: 0, y: 3, z: 0 }, amount: 5, speed: 1, start: 0.5, end: 1 },
    { kind: "swing", parts: ["w"], axis: Z, center: O, amount: 90, speed: 1, start: 0, end: 1 },
    { kind: "pulse", parts: ["p"], center: O, amount: -0.5, speed: 2, start: 0, end: 1 },
  ]));
  near(m.s(cycle(0.25)).at, [0, 0, 0]);
  near(m.s(cycle(0.75)).at, [0, 5, 0]);
  near(m.w(cycle(0.5)).at, [2, 2, 0]);
  near(m.p(cycle(0.25)).scale, [0.5, 0.5, 0.5]);
  near(m.p(cycle(0.25)).at, [-0.5, 0, 0]);
});

test("several entries apply inner motion first: a moon circles an earth that circles the sun", () => {
  const m = motionOf(scene([part("earth", 10, 0), part("moon", 12, 0)], [
    { kind: "orbit", parts: ["moon"], axis: Z, center: { x: 10, y: 0, z: 0 }, speed: 4 },
    { kind: "orbit", parts: ["earth", "moon"], axis: Z, center: O, speed: 1 },
  ]));
  for (let c = 0; c < 1; c += 0.07) {
    const [e, n] = [m.earth(cycle(c)).at, m.moon(cycle(c)).at];
    assert.ok(Math.abs(Math.hypot(12 + n[0] - 10 - e[0], n[1] - e[1]) - 2) < 1e-9, "the moon stays 2 away from the earth");
  }
});

test("a link stays joined to its crank pin and piston", () => {
  const m = motionOf(scene([part("pin", 0, 2), part("piston", 0, 12), part("rod", 0, 7)], [
    { kind: "spin", parts: ["pin"], axis: Z, center: O, speed: 1 },
    { kind: "slide", parts: ["piston"], axis: { x: 0, y: -1, z: 0 }, amount: 4, speed: 1, start: 0, end: 1 },
    { kind: "link", parts: ["rod"], ends: ["pin", "piston"] },
  ]));
  for (let c = 0; c < 1; c += 0.05) {
    const [pin, piston, rod] = ["pin", "piston", "rod"].map((id) => m[id](cycle(c)));
    near([rod.at[0], 7 + rod.at[1]], [pin.at[0] / 2, (2 + pin.at[1] + 12 + piston.at[1]) / 2], "the rod's middle");
    const up = [-Math.sin(rod.turn[2]), Math.cos(rod.turn[2])];
    const line = [piston.at[0] - pin.at[0], 10 + piston.at[1] - pin.at[1]];
    assert.ok(Math.abs(up[0] * line[1] - up[1] * line[0]) < 1e-9, "the rod points along the line between them");
  }
});

test("every moving part starts at rest", () => {
  const kinds = ["spin", "orbit", "swing", "slide", "pulse"].map((kind) => ({ kind, parts: ["a"], axis: Z, center: { x: 3, y: 1, z: 0 }, amount: 0.5, speed: 1.5, start: 0, end: 1 }));
  for (const k of kinds) {
    const { at, turn, scale } = motionOf(scene([part("a", 2, 0)], [k])).a(0);
    near([...at, ...turn, ...scale], [0, 0, 0, 0, 0, 0, 1, 1, 1], k.kind);
  }
});

test("hostile or broken motion is dropped or clamped, and scenes without any stay as they were", () => {
  const parts = [part("a", 1, 0), part("b", 2, 0), part("c", 3, 0)];
  assert.equal("motion" in scene(parts, undefined), false);
  assert.equal(motionOf(scene(parts, "spin")), null);
  const { motion } = scene(parts, [
    null, "x", { kind: "teleport", parts: ["a"] }, { kind: "spin", parts: ["ghost"] }, { kind: "spin", parts: "a" },
    { kind: "link", parts: ["a"], ends: ["b"] }, { kind: "link", parts: ["a"], ends: ["a", "b"] },
    { kind: "spin", parts: ["a", "a", "ghost"], speed: 1e9, axis: { x: 0, y: 0, z: 0 }, center: { x: NaN } },
    { kind: "pulse", parts: ["b"], amount: -50, speed: 0, start: 0.9, end: 0.2 },
  ]);
  assert.equal(motion.length, 2);
  assert.deepEqual([motion[0].parts, motion[0].speed, motion[0].axis, motion[0].center], [["a"], 6, { x: 0, y: 1, z: 0 }, O]);
  assert.deepEqual([motion[1].amount, motion[1].speed, motion[1].start, motion[1].end], [-0.9, 1, 0, 1]);
  for (const move of Object.values(motionOf({ parts: scene(parts).parts, motion })))
    for (let a = 0; a < 7; a += 0.5) assert.ok(Object.values(move(a)).flat().every(Number.isFinite));
});

test("only cylinders turning around their own axis get a stripe", () => {
  const striped = (key) => SCENES[key].parts.filter((p) => p.shape === "cylinder" && spinsOnAxis(MOTION[key][p.id]?.(1), p)).map((p) => p.id);
  assert.deepEqual(striped("engine"), ["crankshaft", "flywheel", "camshaft"]);
  assert.deepEqual(striped("bicycle"), ["rear-spokes", "front-spokes", "chainring", "cassette"]); // not the crank arm, which swings around its end
  assert.equal(striped("drone").length, 8);
  assert.deepEqual(striped("heart"), []);
  // A planet gear that spins while its carrier takes it around still shows its spin.
  const planet = { ...part("p", 3, 0), rotation: { x: 90, y: 0, z: 0 } };
  const m = motionOf(scene([planet], [
    { kind: "spin", parts: ["p"], axis: Z, center: { x: 3, y: 0, z: 0 }, speed: 0.7 },
    { kind: "spin", parts: ["p"], axis: Z, center: O, speed: -0.25 },
  ]));
  assert.ok(spinsOnAxis(m.p(1), planet));
});
