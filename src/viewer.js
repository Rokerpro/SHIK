import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { spinsOnAxis } from "./motion.js";

const DEG = Math.PI / 180;
const HIGHLIGHT = new THREE.Color("#ff6a13");

function geometry({ shape, size: { x, y, z } }) {
  switch (shape) {
    case "cylinder": return new THREE.CylinderGeometry(x / 2, x / 2, y, 40);
    case "cone": return new THREE.ConeGeometry(x / 2, y, 40);
    case "sphere": return new THREE.SphereGeometry(x / 2, 40, 20);
    case "torus": return new THREE.TorusGeometry(x / 2, y / 2, 16, 64);
    default: return new THREE.BoxGeometry(x, y, z);
  }
}

// Simple mode: one primitive per part, with faint outlines like a diagram.
function simpleMesh(p, realistic, spins) {
  const mat = new THREE.MeshStandardMaterial({ color: p.color, opacity: p.opacity, roughness: 0.55, metalness: 0.15 });
  const m = new THREE.Mesh(geometry(p), mat);
  if (!realistic) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 })));
  // A plain cylinder looks the same at every angle, so a stripe shows that it's turning.
  if (spins && p.shape === "cylinder") m.add(new THREE.Mesh(new THREE.BoxGeometry(p.size.x * 1.02, p.size.y * 1.02, p.size.x * 0.1), new THREE.MeshStandardMaterial({ color: 0xf4f4f5 })));
  return m;
}

export function createViewer(canvas, { onHover, onPick, onFrame, onLost }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); // transparent: the page color shows through, untouched by tone mapping
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 10000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6);
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(3, 5, 4);
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  renderer.shadowMap.autoUpdate = false; // turning the view doesn't change the shadows: redrawn only when parts move
  scene.add(hemi, sun, sun.target);
  // A photographed studio (CC0, Poly Haven) for real reflections; a synthetic room stands in until it loads.
  let photo = null;
  let studio = null;
  function lightStudio() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const was = studio;
    // 128 is the photo's size too: with another one, every material would be prepared again when the photo arrives.
    studio = (photo ? pmrem.fromEquirectangular(photo) : pmrem.fromScene(new RoomEnvironment(), 0.04, 0.1, 100, { size: 128 })).texture;
    if (scene.environment === was) scene.environment = was && studio;
    pmrem.dispose();
    dirty = renderer.shadowMap.needsUpdate = true;
  }
  let dirty = true; // something changed since the last drawing; a still view isn't redrawn, which saves battery
  lightStudio();
  new HDRLoader().load("./env/studio_small_09_512.hdr", (hdr) => ((photo = hdr), lightStudio()));
  // The browser can take the graphics card away (sleep, driver reset) and give it back. Three.js restores the rest
  // itself, but the reflections were drawn on the card.
  canvas.addEventListener("webglcontextlost", () => onLost(true));
  canvas.addEventListener("webglcontextrestored", () => (lightStudio(), onLost(false)));
  document.addEventListener("visibilitychange", () => (dirty = true));

  // Realistic mode renders through ambient occlusion: soft darkening in creases and where parts touch.
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
  const ao = new GTAOPass(scene, camera, 1, 1);
  ao.blendIntensity = 0.9;
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(ao);
  composer.addPass(new OutputPass());
  // Invisible floor that only shows the model's shadow.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  let group = new THREE.Group();
  let nodes = [];
  let explodeT = 0;
  let moves = null; // part id -> (angle) => { at, turn, scale }, for scenes that can run
  let movers = []; // the same for single pieces inside a real model's parts (see assemble)
  let angle = 0;
  let running = false;
  let useComposer = false;
  let footer = 0; // pixels the controls bar covers at the bottom
  let fly = null; // camera animation target: { pos, look }
  controls.addEventListener("start", () => (fly = null)); // user takes over

  const euler = new THREE.Euler();
  const unturned = new THREE.Quaternion();
  function place(o, rest, { at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1] } = {}) {
    o.position.set(o.position.x + at[0], o.position.y + at[1], o.position.z + at[2]);
    o.quaternion.setFromEuler(euler.set(...turn)).multiply(rest);
    o.scale.set(...scale);
  }
  function pose() {
    dirty = renderer.shadowMap.needsUpdate = true;
    for (const n of nodes) {
      const { part, base, dir, rest } = n.userData;
      n.position.copy(base).addScaledVector(dir, explodeT);
      place(n, rest, moves?.[part.id]?.(angle));
    }
    for (const m of movers) {
      m.position.copy(m.userData.base);
      place(m, unturned, m.userData.move(angle));
    }
  }

  function setExplode(t) {
    explodeT = t;
    const a = angle;
    angle = 0; // center the resting model, so dragging the slider while it runs doesn't make it jitter
    pose();
    angle = a;
    // Parts don't fly out evenly, so without this the whole model slides sideways as it opens.
    if (!nodes.length) return;
    group.position.set(0, 0, 0);
    group.updateMatrixWorld(true);
    boxOf(nodes).getCenter(group.position).negate();
    pose();
    group.updateMatrixWorld(true);
  }

  const boxOf = (objs) => objs.reduce((b, o) => b.expandByObject(o), new THREE.Box3());

  // Fly the camera so the whole model fills the view, keeping the current viewing angle.
  // Fits the model's outline as seen from that angle, so it's centered on screen and tall (phone) views don't cut it off.
  function frame() {
    if (!nodes.length) return;
    resize(); // the view may have just changed size, before the observer reports it
    group.updateMatrixWorld(true); // just loaded or exploded, not drawn yet
    const back = camera.position.clone().sub(controls.target).normalize();
    const right = new THREE.Vector3().crossVectors(camera.up, back).normalize();
    const up = new THREE.Vector3().crossVectors(back, right);
    const seen = new THREE.Box3(); // in camera axes
    const p = new THREE.Vector3();
    for (const n of nodes) n.traverse((o) => {
      if (!o.isMesh) return;
      const { min, max } = new THREE.Box3().setFromObject(o);
      for (let k = 0; k < 8; k++) {
        p.set(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z);
        seen.expandByPoint(new THREE.Vector3(p.dot(right), p.dot(up), p.dot(back)));
      }
    });
    const c = seen.getCenter(new THREE.Vector3());
    const size = seen.getSize(new THREE.Vector3());
    const tan = Math.tan((camera.fov * DEG) / 2);
    const free = 1 - footer / canvas.parentElement.clientHeight; // share of the height above the controls bar
    const dist = Math.max((Math.max(size.y / free, size.x / camera.aspect) / 2 / tan) * 1.12 + size.z * 0.15, 1);
    const center = right.multiplyScalar(c.x).addScaledVector(up, c.y - dist * tan * (1 - free)).addScaledVector(back, c.z);
    fly = { pos: center.clone().addScaledVector(back, dist), look: center };
  }

  // Each material remembers its own resting look, so highlighting can fade and restore it.
  const materialsOf = (node) => {
    const out = [];
    node.traverse((o) => o.isMesh && out.push(o.material));
    return out;
  };

  // Graphics drivers take seconds to prepare a model's materials, and drawing with one that isn't ready freezes the page.
  // So they're prepared in the background first: as drawn straight to the screen, and as drawn for the soft shading.
  let loads = 0;
  let ready = true;
  async function prepare() {
    const mine = ++loads;
    ready = false;
    try {
      for (const target of useComposer ? [null, composer.renderTarget1] : [null]) {
        renderer.setRenderTarget(target);
        const done = renderer.compileAsync(scene, camera);
        renderer.setRenderTarget(null);
        await done;
        if (mine !== loads) return; // another model was loaded meanwhile
      }
    } catch (e) {
      console.error(e); // drawing prepares whatever is missing
    }
    ready = true;
  }

  // builders: null = simple mode; an object = realistic mode, mapping part id -> (part) => Object3D
  // built in the part's local frame (same axes as its primitive, before the part's rotation).
  // The returned promise settles when the model can be drawn.
  function load(data, builders = null, { keepView = false, motion = null, from = [1, 0.8, 1.3] } = {}) {
    const realistic = !!builders;
    moves = motion;
    angle = 0;
    running = false;
    scene.remove(group);
    group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    group = new THREE.Group();
    nodes = data.parts.map((p) => {
      const node = new THREE.Group();
      node.add(builders?.[p.id]?.(p) ?? simpleMesh(p, realistic, spinsOnAxis(moves?.[p.id]?.(1), p)));
      node.rotation.set(p.rotation.x * DEG, p.rotation.y * DEG, p.rotation.z * DEG);
      node.userData = { part: p, rest: node.quaternion.clone(), base: new THREE.Vector3(p.position.x, p.position.y, p.position.z), dir: new THREE.Vector3(p.explode.x, p.explode.y, p.explode.z) };
      node.traverse((o) => {
        if (!o.isMesh) return;
        o.material = o.material.clone(); // builders may share materials; focus() edits them per part
        o.material.userData.baseOpacity = o.material.opacity;
        o.material.userData.baseGlow = [o.material.emissive?.clone(), o.material.emissiveIntensity]; // e.g. a lit screen
        o.receiveShadow = realistic;
        o.castShadow = realistic && o.material.opacity > 0.3; // faint discs and glass casting solid shadows looks wrong
      });
      group.add(node);
      return node;
    });
    movers = [];
    group.traverse((o) => o.userData.move && movers.push(o));
    scene.add(group);

    renderer.toneMapping = realistic ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.shadowMap.enabled = realistic;
    scene.environment = realistic ? studio : null;
    hemi.intensity = realistic ? 0.15 : 1.6;
    sun.intensity = realistic ? 2.2 : 1.8;
    sun.castShadow = floor.visible = realistic;
    useComposer = realistic;

    const t = explodeT;
    setExplode(1);
    // Fit the shadow camera and floor around the fully exploded model.
    const box = boxOf(nodes);
    const center = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() / 2;
    sun.target.position.copy(center);
    sun.position.copy(center).add(new THREE.Vector3(0.5, 1, 0.6).multiplyScalar(r * 2));
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: r * 5 });
    sun.shadow.camera.updateProjectionMatrix();
    floor.position.set(center.x, box.min.y - r * 0.02, center.z);
    floor.scale.setScalar(r * 6);
    ao.updateGtaoMaterial({ radius: r * 0.06, thickness: r * 0.03, distanceFallOff: 1, scale: 1.2 });
    setExplode(t);
    focus([], false);
    if (!keepView && nodes.length) {
      camera.position.set(...from);
      controls.target.set(0, 0, 0);
      frame();
      camera.position.copy(fly.pos);
      controls.target.copy(fly.look);
      fly = null;
    }
    return prepare();
  }

  // Highlight the given part ids and fade the rest; [] resets. reframe=false keeps the camera still.
  function focus(ids, reframe = true) {
    dirty = true;
    for (const n of nodes) {
      const on = ids.length === 0 || ids.includes(n.userData.part.id);
      for (const m of materialsOf(n)) {
        if (m.emissive) {
          const [glow, glowI] = m.userData.baseGlow;
          const lit = ids.length && on;
          m.emissive.copy(lit ? HIGHLIGHT : glow);
          m.emissiveIntensity = lit ? 0.35 : glowI;
        }
        m.opacity = on ? m.userData.baseOpacity : Math.min(m.userData.baseOpacity, 0.12);
        if (m.transparent !== m.opacity < 1) (m.transparent = m.opacity < 1), (m.needsUpdate = true); // three draws a solid material solid until told it changed
        m.depthWrite = m.opacity >= 1;
      }
    }
    if (reframe) frame();
  }

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  function hit(e) {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    // Meshes only (not outlines), and skip near-invisible faded parts so clicks reach what you can see.
    const h = ray.intersectObjects(nodes, true).find((h) => h.object.isMesh && h.object.material.opacity > 0.2);
    let o = h?.object;
    while (o && !o.userData.part) o = o.parent;
    return o?.userData.part ?? null;
  }
  // Finding the part under the pointer is slow on big models: once per frame at most, and not while dragging.
  let over = null;
  canvas.addEventListener("pointermove", ({ buttons, clientX, clientY, offsetX, offsetY }) => {
    over = buttons ? null : { clientX, clientY, offsetX, offsetY };
    if (buttons) onHover(null);
  });
  canvas.addEventListener("pointerleave", () => ((over = null), onHover(null)));
  let down = null;
  canvas.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
  canvas.addEventListener("pointerup", (e) => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) onPick(hit(e)); // ignore drags
  });

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    if (!w || !h) return; // hidden
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    dirty = true;
  }
  new ResizeObserver(resize).observe(canvas.parentElement);

  let still = false; // reduced motion: camera moves jump instead of gliding
  const draw = (rough = false) => (useComposer && !rough ? composer.render() : renderer.render(scene, camera));
  // On a slow graphics card, soft shading at every step of a movement makes the whole computer lag. There, movement is
  // drawn without it and at most 30 times a second, and the full picture follows once the view rests.
  let slow = 0; // slow frames in a row
  let light = false;
  let rough = false; // the last drawing left the shading out
  let drawn = 0; // when that was
  let steps = 0; // rough drawings so far: moving parts' shadows follow on every third
  let last = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(now - last, 100); // a background tab pauses instead of jumping
    if (drawn === last && !light) light = (slow = dt > 40 ? slow + 1 : 0) >= 5;
    last = now;
    if (!canvas.clientWidth || !ready) return; // hidden, or still preparing
    if (running) (angle += (dt / 3000) * 2 * Math.PI), pose(); // one crank turn in 3 s
    if (fly) {
      camera.position.lerp(fly.pos, still ? 1 : 0.08);
      controls.target.lerp(fly.look, still ? 1 : 0.08);
      if (camera.position.distanceTo(fly.pos) < 0.01) fly = null;
    }
    if (over) onHover(hit(over), over), (over = null);
    if (controls.update()) dirty = true;
    if (dirty ? light && now - drawn < 30 : !rough || now - drawn < 200) return;
    rough = light && dirty;
    dirty = false;
    drawn = now;
    if (!rough) renderer.shadowMap.needsUpdate ||= light;
    else if (++steps % 3) renderer.shadowMap.needsUpdate = false;
    draw(rough);
    onFrame?.();
  });

  // On the landing page the model sits in a scrolling page: leave the wheel and vertical swipes to the page.
  function setEmbedded(on) {
    footer = on ? 0 : 72;
    controls.enableZoom = controls.enablePan = !on;
    canvas.style.touchAction = on ? "pan-y" : "none";
  }

  // Where a part is on screen, in canvas pixels (null when behind the camera), for HTML labels.
  // `at` moves the point off the part's center, from -1 to 1 along each axis of its box.
  function anchor(id, at = [0, 0, 0]) {
    const n = nodes.find((n) => n.userData.part.id === id);
    if (!n) return null;
    const box = boxOf([n]);
    const p = box.getSize(new THREE.Vector3()).multiplyScalar(0.5).multiply(new THREE.Vector3(...at)).add(box.getCenter(new THREE.Vector3())).project(camera);
    return p.z > 1 ? null : { x: ((p.x + 1) / 2) * canvas.clientWidth, y: ((1 - p.y) / 2) * canvas.clientHeight };
  }

  // The current view as an image; draws first because the canvas buffer is cleared after each frame.
  function snapshot(type = "image/png") {
    draw();
    return canvas.toDataURL(type);
  }

  const setRunning = (on) => (running = on);
  const turn = (left, up) => (controls.rotateLeft(left), controls.rotateUp(up));
  const advance = (by) => ((angle += by), pose());

  return { load, setExplode, setRunning, advance, turn, focus, anchor, snapshot, setEmbedded, setReducedMotion: (on) => (still = on), get explode() { return explodeT; } };
}
