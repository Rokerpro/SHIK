import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const DEG = Math.PI / 180;
const HIGHLIGHT = new THREE.Color("#c2410c");

function geometry({ shape, size: { x, y, z } }) {
  switch (shape) {
    case "cylinder": return new THREE.CylinderGeometry(x / 2, x / 2, y, 40);
    case "cone": return new THREE.ConeGeometry(x / 2, y, 40);
    case "sphere": return new THREE.SphereGeometry(x / 2, 40, 20);
    case "torus": return new THREE.TorusGeometry(x / 2, y / 2, 16, 64);
    default: return new THREE.BoxGeometry(x, y, z);
  }
}

export function createViewer(canvas, { onHover, onPick }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#f4f1ea");
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 10000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(3, 5, 4);
  scene.add(sun);

  let group = new THREE.Group();
  let meshes = [];
  let explodeT = 0;
  let fly = null; // camera animation target: { pos, look }
  controls.addEventListener("start", () => (fly = null)); // user takes over

  function setExplode(t) {
    explodeT = t;
    for (const m of meshes) m.position.copy(m.userData.base).addScaledVector(m.userData.dir, t);
  }

  // Fly the camera so `objs` fill the view, keeping the current viewing angle.
  function frame(objs = meshes) {
    if (!objs.length) return;
    const box = new THREE.Box3();
    objs.forEach((o) => box.expandByObject(o));
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.5);
    const dist = (radius / Math.sin((camera.fov * DEG) / 2)) * 1.05;
    const dir = camera.position.clone().sub(controls.target).normalize();
    fly = { pos: center.clone().addScaledVector(dir, dist), look: center };
  }

  function load(data) {
    scene.remove(group);
    group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    group = new THREE.Group();
    meshes = data.parts.map((p) => {
      const mat = new THREE.MeshStandardMaterial({ color: p.color, transparent: p.opacity < 1, opacity: p.opacity, roughness: 0.55, metalness: 0.15, depthWrite: p.opacity >= 1 });
      const m = new THREE.Mesh(geometry(p), mat);
      m.rotation.set(p.rotation.x * DEG, p.rotation.y * DEG, p.rotation.z * DEG);
      m.userData = { part: p, base: new THREE.Vector3(p.position.x, p.position.y, p.position.z), dir: new THREE.Vector3(p.explode.x, p.explode.y, p.explode.z) };
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 })));
      group.add(m);
      return m;
    });
    scene.add(group);
    // Frame the fully exploded model so nothing leaves the screen when the slider moves.
    camera.position.set(1, 0.8, 1.3);
    controls.target.set(0, 0, 0);
    const t = explodeT;
    setExplode(1);
    frame();
    camera.position.copy(fly.pos);
    controls.target.copy(fly.look);
    fly = null;
    setExplode(t);
    focus([]);
  }

  // Highlight the given part ids and fade the rest; [] resets.
  function focus(ids) {
    for (const m of meshes) {
      const { part } = m.userData;
      const on = ids.length === 0 || ids.includes(part.id);
      m.material.emissive.copy(ids.length && on ? HIGHLIGHT : new THREE.Color(0));
      m.material.emissiveIntensity = 0.35;
      m.material.opacity = on ? part.opacity : Math.min(part.opacity, 0.12);
      m.material.transparent = m.material.opacity < 1;
      m.material.depthWrite = m.material.opacity >= 1;
    }
    frame(ids.length ? meshes.filter((m) => ids.includes(m.userData.part.id)) : meshes);
  }

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  function hit(e) {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    // Skip near-invisible faded parts so clicks reach what you can see.
    return ray.intersectObjects(meshes, false).find((h) => h.object.material.opacity > 0.2)?.object.userData.part ?? null;
  }
  canvas.addEventListener("pointermove", (e) => onHover(hit(e), e));
  let down = null;
  canvas.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
  canvas.addEventListener("pointerup", (e) => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) onPick(hit(e)); // ignore drags
  });

  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }).observe(canvas.parentElement);

  renderer.setAnimationLoop(() => {
    if (fly) {
      camera.position.lerp(fly.pos, 0.08);
      controls.target.lerp(fly.look, 0.08);
      if (camera.position.distanceTo(fly.pos) < 0.01) fly = null;
    }
    controls.update();
    renderer.render(scene, camera);
  });

  return { load, setExplode, focus };
}
