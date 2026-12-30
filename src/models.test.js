import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PropertyBinding } from "three";
import { MODELS, planFor } from "./models.js";

// Node names inside a .glb, as three.js names the loaded objects.
function nodeNames(file) {
  const b = fs.readFileSync(file);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
  return json.nodes.map((n) => PropertyBinding.sanitizeNodeName(n.name ?? ""));
}

for (const [key, m] of Object.entries(MODELS)) {
  test(`${key}: every label rule finds pieces and the tour points at real parts`, () => {
    const names = nodeNames(`public/glb/${key}.glb`);
    for (const [id, , , res] of m.parts) for (const r of res) assert.ok(names.some((n) => r.test(n)), `${key}/${id}: ${r} matches nothing`);
    const plan = planFor(m, names);
    const ids = new Set(plan.parts.map((p) => p.id));
    for (const t of plan.tour) for (const f of t.focus) assert.ok(ids.has(f), `${key}: tour points at unknown part ${f}`);
    for (const [which, around, make] of m.motion ?? []) {
      assert.ok(names.some((n) => which.test(n)) && names.some((n) => around.test(n)), `${key}: motion rule ${which} around ${around} matches nothing`);
      const { at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1] } = make({ x: 1, y: 2, z: 3 })(0);
      assert.deepEqual([...at, ...turn, ...scale].map((v) => v + 0), [0, 0, 0, 0, 0, 0, 1, 1, 1], `${key}: ${which} starts at rest`);
    }
    assert.ok(m.credit.name && m.credit.author && m.credit.license);
  });
}
