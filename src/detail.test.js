import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeDetail } from "./detail.js";

test("sanitizeDetail keeps good shapes and cleans hostile or broken ones", () => {
  const ids = new Set(["bulb", "case"]);
  const huge = Array.from({ length: 50 }, () => ({ kind: "box", size: { x: 1, y: 1, z: 1 } }));
  const d = sanitizeDetail(
    {
      parts: [
        { id: "bulb", shapes: [
          { kind: "lathe", size: { x: 1, y: 1, z: 0 }, points: [{ x: 0, y: 0, z: 0 }, { x: 2, y: 1, z: 0 }], position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, material: "glass", color: "#ffeeaa", opacity: 1 },
          { kind: "script", size: {} }, // unknown kind
          { kind: "pipe", points: [{ x: 1, y: 1, z: 1 }] }, // a pipe needs 2 points
          { kind: "sphere", size: { x: 1e9, y: -5, z: NaN }, position: { x: "1" }, material: "<img>", color: "red", opacity: 7 },
        ] },
        { id: "bulb", shapes: [{ kind: "box" }] }, // duplicate id: ignored
        { id: "nope", shapes: [{ kind: "box" }] }, // not a part of the scene
        { id: "case", shapes: huge },
      ],
    },
    ids,
  );
  assert.deepEqual(Object.keys(d), ["bulb", "case"]);
  assert.equal(d.bulb.length, 2);
  assert.equal(d.bulb[0].kind, "lathe");
  assert.equal(d.bulb[0].material, "glass");
  const s = d.bulb[1];
  assert.deepEqual(s.size, { x: 1000, y: 0.01, z: 0 });
  assert.deepEqual(s.position, { x: 0, y: 0, z: 0 });
  assert.equal(s.material, "plastic");
  assert.equal(s.color, "#9a9a9a");
  assert.equal(s.opacity, 1);
  assert.equal(d.case.length, 12);
  assert.deepEqual(sanitizeDetail(null, ids), {});
  assert.deepEqual(sanitizeDetail(JSON.parse(JSON.stringify(d)), ids), d); // a saved model opens with the detail it was saved with
});
