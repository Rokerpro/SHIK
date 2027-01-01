import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { normalize, pieces, assemble, hubOf, modernMaterials } from "./model.js";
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

test("a moving piece gets its own pivot at the hub, and starts exactly where it was", () => {
  const list = pieces(normalize(toy()));
  const w1 = list.find((p) => p.name.endsWith("W1"));
  const hub = hubOf(w1);
  assert.ok(hub.distanceTo(w1.center) < 1e-6); // a box's surface is centered on the box
  const move = () => ({});
  const plan = { title: "Toy", summary: "", parts: [{ id: "wheels", name: "Wheels", description: "", pieces: list.filter((p) => /W\d$/.test(p.name)).map((p) => p.index) }], tour: [] };
  const { scene, builders } = assemble(list, plan, { moves: { [w1.index]: { hub, move } } });
  const g = builders.wheels();
  const { x, y, z } = scene.parts[0].position;
  g.position.set(x, y, z);
  g.updateMatrixWorld(true);
  const pivots = g.children.filter((o) => o.userData.move);
  assert.equal(pivots.length, 1);
  assert.equal(pivots[0].userData.move, move);
  const at = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
  assert.ok(at(pivots[0]).distanceTo(hub) < 0.01); // the part's position is rounded to 0.01
  assert.ok(at(pivots[0].children[0]).distanceTo(at(w1.object)) < 0.01);
});

test("old diffuse + gloss materials become ones the loader reads; others are left alone", () => {
  const old = (e) => ({ extensions: { KHR_materials_pbrSpecularGlossiness: e } });
  const modern = { pbrMetallicRoughness: { metallicFactor: 0.5 } };
  const json = { materials: [old({ diffuseFactor: [1, 0.5, 0, 1], diffuseTexture: { index: 3 }, specularFactor: [0, 0, 0], glossinessFactor: 0.75 }), old({ diffuseFactor: [0, 0, 0, 1], specularFactor: [0.9, 0.8, 0.5] }), old({}), modern] };
  modernMaterials(json);
  const [painted, metal, bare, same] = json.materials.map((m) => m.pbrMetallicRoughness);
  assert.deepEqual(painted, { baseColorFactor: [1, 0.5, 0, 1], baseColorTexture: { index: 3 }, metallicFactor: 0, roughnessFactor: 0.25 });
  assert.deepEqual(metal, { baseColorFactor: [0.9, 0.8, 0.5, 1], metallicFactor: 1, roughnessFactor: 0 });
  assert.deepEqual(bare.baseColorFactor, [1, 1, 1, 1]);
  assert.deepEqual(json.materials.slice(0, 3).map((m) => m.extensions.KHR_materials_specular.specularFactor), [0, 1, 1]); // matte stays matte
  assert.deepEqual(same, { metallicFactor: 0.5 });
  modernMaterials({}); // no materials at all
});
