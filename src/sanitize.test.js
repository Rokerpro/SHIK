import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeScene } from "./sanitize.js";
import { readFileSync } from "node:fs";
import { SCENES, READY } from "./scenes/index.js";
import { sanitizeDetail } from "./detail.js";
import { motionOf } from "./motion.js";

// A hand-written scene that changes under sanitize has a typo: bad id, dangling tour focus, bad color...
for (const [name, scene] of Object.entries(SCENES)) {
  test(`built-in scene "${name}" is valid as written`, () => {
    assert.deepEqual(sanitizeScene(scene), scene);
    assert.ok(scene.tour.length >= 4, "tour has at least 4 steps");
  });
}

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

test("part ids are safe to use as object keys", () => {
  const { parts } = sanitizeScene({ parts: ["__proto__", "constructor", "rod"].map((id) => ({ id })) });
  assert.deepEqual(parts.map((p) => p.id), ["__proto__-0", "constructor-1", "rod"]);
});

test("a shared scene can't carry huge text or endless lists", () => {
  const long = "x".repeat(1e5);
  const part = (id) => ({ id, name: long, description: long });
  const s = sanitizeScene({ title: long, summary: long, parts: [part("a"), part(long)], tour: [{ title: long, text: long, focus: Array(1e5).fill("a") }] });
  assert.ok(JSON.stringify(s).length < 10000);
  assert.deepEqual(s.tour[0].focus, ["a"]);
});

for (const key of Object.keys(READY))
  test(`ready-made model "${key}" is valid as written, fully detailed, and can run`, () => {
    const { data, detail } = JSON.parse(readFileSync(new URL(`./scenes/ready/${key}.json`, import.meta.url)));
    assert.deepEqual(sanitizeScene(data), data);
    const ids = data.parts.map((p) => p.id);
    assert.deepEqual(sanitizeDetail(detail, new Set(ids)), detail);
    assert.deepEqual(Object.keys(detail).sort(), [...ids].sort());
    assert.ok(motionOf(data));
  });
