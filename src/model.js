// Real 3D models (glTF): split a loaded model into candidate pieces, then turn a part plan
// (which pieces make up which labeled part) into a scene the viewer can explode and highlight.
import * as THREE from "three";

const SIZE = 60; // every model is scaled to about this many units across, like the built-in scenes

const hasMesh = (o) => {
  let found = false;
  o.traverse((c) => (found ||= c.isMesh));
  return found;
};
const meshCount = (o) => {
  let n = 0;
  o.traverse((c) => c.isMesh && n++);
  return n;
};

// Center the model on the origin and scale it to SIZE.
export function normalize(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3()).length() || 1;
  const s = SIZE / size;
  const c = box.getCenter(new THREE.Vector3());
  const wrap = new THREE.Group();
  wrap.add(root);
  root.position.sub(c);
  wrap.scale.setScalar(s);
  wrap.updateMatrixWorld(true);
  return wrap;
}

// Break the model into up to `max` pieces: keep splitting the piece with the most meshes
// into its children until there are enough pieces to label (or nothing splits further).
export function pieces(root, max = 48) {
  root.updateMatrixWorld(true);
  const kidsOf = (o) => o.children.filter(hasMesh);
  let list = [root];
  const done = new Set(); // pieces that would overflow max if split
  for (;;) {
    const o = list.filter((x) => kidsOf(x).length && !done.has(x) && !x.userData.selfOnly).sort((a, b) => meshCount(b) - meshCount(a))[0];
    if (!o) break;
    // A mesh with child meshes stays as a piece of its own (without the children).
    const next = [...(o.isMesh ? [o] : []), ...kidsOf(o)];
    if (list.length - 1 + next.length > max) {
      done.add(o);
      continue;
    }
    if (o.isMesh) o.userData.selfOnly = true;
    list = list.flatMap((x) => (x === o ? next : [x]));
  }
  return list.map((object, index) => {
    const box = new THREE.Box3();
    if (object.userData.selfOnly) {
      object.geometry.computeBoundingBox();
      box.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld);
    } else box.setFromObject(object);
    const mats = new Set();
    object.traverse((c) => c.isMesh && [c.material].flat().forEach((mt) => mt?.name && mats.add(mt.name)));
    return {
      index,
      object,
      name: pathName(object),
      center: box.getCenter(new THREE.Vector3()),
      size: box.getSize(new THREE.Vector3()),
      meshes: object.userData.selfOnly ? 1 : meshCount(object),
      materials: [...mats].slice(0, 4),
    };
  });
}

// "Engine > Piston_2" style name from the nearest meaningful ancestors.
function pathName(o) {
  const names = [];
  for (let x = o; x && names.length < 3; x = x.parent) if (x.name && !/^(RootNode|Sketchfab_model|root|GLTF_SceneRootNode|.*\.fbx)$/i.test(x.name)) names.unshift(x.name);
  return names.join(" > ") || "(unnamed)";
}

// The middle of a mesh's surface. For a wheel or a propeller that's its axle, which the middle of its box often isn't.
export function hubOf({ object }) {
  const { index, attributes } = object.geometry;
  const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  const hub = new THREE.Vector3();
  let total = 0;
  for (let i = 0; i < (index ?? attributes.position).count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(attributes.position, index ? index.getX(i + k) : i + k).applyMatrix4(object.matrixWorld));
    const area = new THREE.Triangle(a, b, c).getArea();
    hub.addScaledVector(a.add(b).add(c), area / 3);
    total += area;
  }
  return hub.divideScalar(total);
}

// Text summary of the pieces for Claude: index, name, where it sits and how big it is.
export const describePieces = (list) =>
  list
    .map((p) => {
      const r = (v) => `${Math.round(v.x)},${Math.round(v.y)},${Math.round(v.z)}`;
      return `${p.index}: "${p.name}" center(${r(p.center)}) size(${r(p.size)}) meshes:${p.meshes}${p.materials.length ? ` materials:${p.materials.join("/")}` : ""}`;
    })
    .join("\n");

// plan: { title, summary, parts: [{ id, name, description, pieces: [index] }], tour, omit?: [index] }
// Returns { scene, builders }: scene in the usual format (bounding boxes stand in as the simple shapes),
// builders map each part id to its real meshes, positioned around the part's center.
// moves: piece index -> { hub, move }, for pieces that can run: move(angle) is applied around the hub.
export function assemble(list, plan, { otherName = "Other pieces", moves = {} } = {}) {
  const used = new Set(plan.omit); // omitted pieces are left out entirely
  const parts = plan.parts
    .map((p) => ({ ...p, pieces: p.pieces.filter((i) => list[i] && !used.has(i) && used.add(i)) }))
    .filter((p) => p.pieces.length);
  const rest = list.filter((p) => !used.has(p.index)).map((p) => p.index);
  if (rest.length) parts.push({ id: "other", name: otherName, description: "Smaller pieces of the model that aren't one of the labeled parts.", pieces: rest });
  // Unique ids by the same rule sanitizeScene uses, so builder keys still match after it runs.
  const seen = new Set();
  parts.forEach((p, i) => {
    let id = (typeof p.id === "string" && p.id.slice(0, 64)) || `part-${i}`;
    if (seen.has(id) || id in {}) id = `${id}-${i}`;
    seen.add((p.id = id));
  });

  const all = new THREE.Box3();
  for (const p of list) all.expandByPoint(p.center);
  const mid = all.getCenter(new THREE.Vector3());

  const builders = {};
  const sceneParts = parts.map((p) => {
    const box = new THREE.Box3();
    for (const i of p.pieces) box.union(new THREE.Box3().setFromCenterAndSize(list[i].center, list[i].size));
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    // Explode outward from the model's middle, more for parts far from it.
    const away = c.clone().sub(mid);
    const dir = away.lengthSq() > 1e-6 ? away.normalize() : new THREE.Vector3(0, 1, 0);
    const explode = dir.multiplyScalar(SIZE * 0.35 + away.length() * 0.5);
    builders[p.id] = () => {
      const g = new THREE.Group();
      const inv = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z);
      for (const i of p.pieces) {
        const src = list[i].object;
        src.updateMatrixWorld(true);
        const copy = list[i].object.userData.selfOnly ? new THREE.Mesh(src.geometry, src.material) : src.clone(true);
        copy.matrixAutoUpdate = false;
        copy.matrix.copy(inv).multiply(src.matrixWorld);
        if (!moves[i]) {
          g.add(copy);
          continue;
        }
        const pivot = new THREE.Group();
        pivot.position.copy(moves[i].hub).sub(c);
        pivot.userData = { base: pivot.position.clone(), move: moves[i].move };
        copy.matrix.premultiply(new THREE.Matrix4().makeTranslation(pivot.position.clone().negate()));
        g.add(pivot.add(copy));
      }
      return g;
    };
    const v = (w) => ({ x: +w.x.toFixed(2), y: +w.y.toFixed(2), z: +w.z.toFixed(2) });
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      shape: "box",
      size: v(s.max(new THREE.Vector3(0.01, 0.01, 0.01))),
      position: v(c),
      rotation: { x: 0, y: 0, z: 0 },
      explode: v(explode),
      color: "#9a9a9a",
      opacity: 1,
    };
  });
  return { scene: { title: plan.title, summary: plan.summary, parts: sceneParts, tour: plan.tour }, builders };
}

// Older files (many on Sketchfab) describe their materials as diffuse + gloss, which GLTFLoader ignores, so they'd
// come out plain white. Rewrites them, in the file's JSON, as the color + roughness it does read.
// shortcut: specularGlossinessTexture is dropped, so gloss is even across a part; convert it if that ever shows.
export function modernMaterials(json) {
  for (const m of json.materials ?? []) {
    const old = m.extensions?.KHR_materials_pbrSpecularGlossiness;
    if (!old) continue;
    const { diffuseFactor = [1, 1, 1, 1], diffuseTexture, specularFactor = [1, 1, 1], glossinessFactor = 1 } = old;
    // Bare metal has no diffuse color of its own: its color is the reflection's.
    const metal = !diffuseTexture && Math.max(...diffuseFactor.slice(0, 3)) < 0.05 && Math.max(...specularFactor) > 0.3;
    m.pbrMetallicRoughness = {
      baseColorFactor: metal ? [...specularFactor, diffuseFactor[3]] : diffuseFactor,
      ...(diffuseTexture && { baseColorTexture: diffuseTexture }),
      metallicFactor: metal ? 1 : 0,
      roughnessFactor: 1 - glossinessFactor,
    };
    // Ordinary surfaces reflect 4% of the light; a file asking for less (often none) would get a pale glare without this.
    m.extensions.KHR_materials_specular = { specularFactor: Math.min(1, Math.max(...specularFactor) / 0.04) };
  }
}
