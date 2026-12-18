import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { normalize, pieces, assemble } from "./model.js";
import { sanitizeScene } from "./sanitize.js";

function box(name, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  m.name = name;
  m.position.set(x, y, z);
  return m;
}

function toy() {
  // car > (body mesh with a child spoiler mesh, wheels group > 4 wheels)
  const root = new THREE.Group();
  const car = new THREE.Group();
  car.name = "Car";
  const body = box("Body", 0, 1, 0);
  body.add(box("Spoiler", 0, 1, -2)); // child of a mesh
  const wheels = new THREE.Group();
  wheels.name = "Wheels";
  wheels.add(box("W1", 2, 0, 2), box("W2", -2, 0, 2), box("W3", 2, 0, -2), box("W4", -2, 0, -2));
  car.add(body, wheels);
  root.add(car);
  return root;
}

test("pieces splits down to separate meshes, keeping a parent mesh apart from its children", () => {
  const list = pieces(normalize(toy()));
  const names = list.map((p) => p.name.split(" > ").pop()).sort();
  assert.deepEqual(names, ["Body", "Spoiler", "W1", "W2", "W3", "W4"]);
  assert.ok(list.find((p) => p.name.endsWith("Body")).meshes === 1);
});

test("pieces respects the max count", () => {
  const list = pieces(normalize(toy()), 3);
  assert.ok(list.length <= 3, `got ${list.length}`);
  let total = 0;
  for (const p of list) total += p.meshes;
  assert.equal(total, 6); // nothing lost
});

test("assemble groups pieces into parts, adds leftovers, and builders keep meshes in place", () => {
  const list = pieces(normalize(toy()));
  const idx = (n) => list.find((p) => p.name.endsWith(n)).index;
  const plan = {
    title: "Toy car",
    summary: "A car.",
    parts: [
      { id: "wheels", name: "Wheels", description: "Round.", pieces: [idx("W1"), idx("W2"), idx("W3"), idx("W4"), 999] },
      { id: "body", name: "Body", description: "Shell.", pieces: [idx("Body"), idx("W1")] }, // W1 already used: ignored
      { id: "empty", name: "Nothing", description: "", pieces: [] },
      { id: "wheels", name: "Spoiler", description: "Duplicate id.", pieces: [idx("Spoiler")] },
    ],
    tour: [{ title: "Hi", text: "Look.", focus: ["wheels", "nope"] }],
  };
  const { scene, builders } = assemble(list, plan);
  assert.deepEqual(scene.parts.map((p) => p.id), ["wheels", "body", "wheels-2"]); // duplicate id renamed
  assert.deepEqual(Object.keys(builders), ["wheels", "body", "wheels-2"]);
  const clean = sanitizeScene(scene);
  assert.deepEqual(clean.parts.map((p) => p.id), scene.parts.map((p) => p.id)); // sanitize keeps the ids
  assert.deepEqual(clean.tour[0].focus, ["wheels"]);

  // The body mesh, re-parented under its part (placed at the part's position), sits where it was.
  const part = scene.parts.find((p) => p.id === "body");
  const g = builders.body();
  const holder = new THREE.Group();
  holder.position.set(part.position.x, part.position.y, part.position.z);
  holder.add(g);
  holder.updateMatrixWorld(true);
  const got = new THREE.Vector3().setFromMatrixPosition(g.children[0].matrixWorld);
  const want = new THREE.Vector3().setFromMatrixPosition(list[idx("Body")].object.matrixWorld);
  assert.ok(got.distanceTo(want) < 1e-6, `${got.toArray()} vs ${want.toArray()}`);
  assert.equal(g.children[0].children.length, 0); // spoiler not dragged along
  // Wheels explode outward and downward-ish, away from the middle.
  assert.ok(Math.hypot(...Object.values(scene.parts[0].explode)) > 0);
});
