import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeScene } from "./sanitize.js";
import { LAPTOP } from "./demo.js";

test("demo scene passes through sanitize unchanged", () => {
  assert.deepEqual(sanitizeScene(LAPTOP), LAPTOP);
});

test("sanitize cleans hostile or broken model output", () => {
  assert.throws(() => sanitizeScene({ parts: [] }), /no parts/);
  assert.throws(() => sanitizeScene(null), /no parts/);
  const s = sanitizeScene({
    parts: [
      { id: "a", shape: "teapot", size: { x: -5, y: NaN }, position: { x: 1e9 }, color: "red; background:url(x)", opacity: 7 },
      { id: "a", name: 42 },
    ],
    tour: [{ title: "t", text: "x", focus: ["a", "ghost", { evil: 1 }] }],
  });
  const [a, dup] = s.parts;
  assert.equal(a.shape, "box");
  assert.deepEqual(a.size, { x: 0.01, y: 1, z: 1 });
  assert.equal(a.position.x, 1000);
  assert.equal(a.color, "#9a9a9a");
  assert.equal(a.opacity, 1);
  assert.equal(dup.id, "a-1");
  assert.equal(dup.name, "Part");
  assert.deepEqual(s.tour[0].focus, ["a"]);
  assert.equal(s.title, "Untitled");
});
