// Realistic models for the laptop scene (local frames match scenes/laptop.js).
import { THREE, PI, M, plastic, mesh, group, rbox, cyl, ring, mergeGeometries, glow, pcb } from "./kit.js";

const pcbGreen = "#1f5f3f";
const copper = new THREE.MeshPhysicalMaterial({ color: "#c87533", metalness: 1, roughness: 0.3 });
const gold = new THREE.MeshPhysicalMaterial({ color: "#d4a73a", metalness: 1, roughness: 0.25 });
const glass = new THREE.MeshPhysicalMaterial({ color: "#0b0f19", roughness: 0.05, clearcoat: 1, metalness: 0.2 });
const each = (n, make) => mergeGeometries(Array.from({ length: n }, (_, i) => make(i)));

// Screen picture: a soft wallpaper gradient drawn once on a canvas.
function wallpaper() {
  const c = Object.assign(document.createElement("canvas"), { width: 256, height: 160 });
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 256, 160);
  grad.addColorStop(0, "#1e3a8a");
  grad.addColorStop(0.55, "#7c3aed");
  grad.addColorStop(1, "#f97316");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 160);
  g.fillStyle = "rgba(255,255,255,.85)";
  g.fillRect(0, 150, 256, 10); // taskbar
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const LAPTOP_REAL = {
  "bottom-cover": () =>
    group(
      mesh(rbox(32, 0.4, 22, 0.2), M.aluminum),
      // Side walls up to the top case, so the assembled base is one closed slab (scene: cover top y=0.4, top case bottom y=1.5).
      mesh(mergeGeometries([[0, -10.85, 32, 0.3], [0, 10.85, 32, 0.3], [-15.85, 0, 0.3, 22], [15.85, 0, 0.3, 22]].map(([x, z, w, d]) => rbox(w, 1.3, d, 0.12).translate(x, 0.65, z))), M.aluminum),
      mesh(each(12, (i) => rbox(0.4, 0.42, 4, 0.15).translate(4 + i * 0.7, 0, -8)), M.soot), // air vents
      [-14, 14].flatMap((x) => [-9.5, 9.5].map((z) => mesh(cyl(0.6, 0.2, 24), M.rubber, [x, -0.25, z]))), // feet
    ),
  mainboard: () =>
    group(
      pcb(20, 0.15, 12, pcbGreen, [[5, -4, 2, 2], [-8, -3.5, 1.5, 1.5], [7.5, 1, 1.2, 2], [0.5, -4.5, 1, 1], [-1, 0.5, 1.6, 0.8]]),
      [-3, 3].map((z) => mesh(rbox(0.9, 0.35, 0.8, 0.1), M.aluminum, [9.6, 0.25, z])), // USB-C ports
      mesh(each(18, (i) => cyl(0.12, 0.25, 8).translate(-6 + (i % 6) * 0.4, 0.2, -1 + Math.floor(i / 6) * 0.4)), M.steel), // capacitors
    ),
  cpu: () => group(pcb(2.6, 0.1, 2.6, pcbGreen), mesh(rbox(1.5, 0.12, 1.3, 0.04), M.steel, [0, 0.1, 0])),
  // Rotated so local +y points at the CPU (world -x) and local +x is world up.
  "heat-pipe": () =>
    group(
      mesh(cyl(0.3, 11, 24), copper),
      mesh(rbox(0.25, 3, 3, 0.08), copper, [-0.2, 5.3, 0]), // plate pressed on the CPU
      mesh(each(14, (i) => new THREE.BoxGeometry(0.9, 0.06, 2.6).translate(0, -2.6 - i * 0.2, 0)), copper), // fins
    ),
  fan: () =>
    group(
      mesh(cyl(3, 0.08, 48), plastic("#222", 0.6), [0, -0.36, 0]),
      [-0.3, 0.3].map((y) => mesh(ring(2.95, 0.08), plastic("#222", 0.6), [0, y, 0], [PI / 2, 0, 0])),
      mesh(each(11, (i) => new THREE.BoxGeometry(1.8, 0.45, 0.06).translate(1.7, 0, 0).rotateX(0.5).rotateY((i / 11) * 2 * PI)), plastic("#2d3036", 0.4)),
      mesh(cyl(0.8, 0.55, 32), plastic("#2d3036", 0.4)),
      mesh(cyl(0.6, 0.02, 32), plastic("#d1d5db"), [0, 0.29, 0]), // sticker
    ),
  ram: () =>
    group(
      pcb(6.7, 0.1, 3, "#14532d", [[-2.4, 0, 1.2, 1.6], [-0.8, 0, 1.2, 1.6], [0.8, 0, 1.2, 1.6], [2.4, 0, 1.2, 1.6]]),
      mesh(each(24, (i) => new THREE.BoxGeometry(0.15, 0.11, 0.4).translate(-3 + i * 0.26, 0, 1.3)), gold), // contacts
    ),
  ssd: () =>
    group(
      pcb(8, 0.1, 2.2, "#111827", [[-2, 0, 1.8, 1.6], [0.5, 0, 1.8, 1.6], [2.8, 0, 1, 1]]),
      mesh(new THREE.BoxGeometry(5, 0.01, 1.8), plastic("#e5e7eb"), [-0.7, 0.21, 0]), // label
      mesh(each(10, (i) => new THREE.BoxGeometry(0.5, 0.11, 0.12).translate(3.85, 0, -0.9 + i * 0.2)), gold), // M.2 contacts
    ),
  battery: () =>
    group(
      [-8.7, 0, 8.7].map((x) => mesh(rbox(8.4, 0.75, 6.8, 0.3), plastic("#3f4652", 0.5), [x, 0, 0])),
      [-8.7, 0, 8.7].map((x) => mesh(new THREE.BoxGeometry(5, 0.01, 3), plastic("#f8fafc"), [x, 0.38, 0])),
      mesh(rbox(1.6, 0.4, 0.6, 0.1), plastic("#f8fafc"), [0, 0.2, -3.6]), // connector
    ),
  "speaker-left": () => speaker(),
  "speaker-right": () => speaker(),
  "top-case": () => mesh(rbox(32, 0.3, 22, 0.15), M.aluminum),
  keyboard: () =>
    group(
      mesh(rbox(28, 0.1, 10, 0.05), plastic("#111827", 0.7), [0, -0.08, 0]),
      mesh(each(14 * 4, (i) => rbox(1.6, 0.2, 1.6, 0.18).translate(-12.35 + (i % 14) * 1.9, 0.05, -3.8 + Math.floor(i / 14) * 1.9)), plastic("#1f2937", 0.55)),
      mesh(rbox(10, 0.2, 1.6, 0.18), plastic("#1f2937", 0.55), [0, 0.05, 3.8]), // space bar
      mesh(each(8, (i) => rbox(1.6, 0.2, 1.6, 0.18).translate(i < 4 ? -12.35 + i * 1.9 : 6.65 + (i - 4) * 1.9, 0.05, 3.8)), plastic("#1f2937", 0.55)),
    ),
  trackpad: () => mesh(rbox(11, 0.1, 7, 0.05), new THREE.MeshPhysicalMaterial({ color: "#e5e7eb", roughness: 0.2, clearcoat: 1 })),
  display: () =>
    group(
      mesh(rbox(31, 20, 0.3, 0.12), glass),
      mesh(new THREE.PlaneGeometry(29.6, 18.2), new THREE.MeshStandardMaterial({ color: "#000", emissive: "#fff", emissiveMap: wallpaper(), emissiveIntensity: 0.9 }), [0, 0.3, 0.18]),
    ),
  lid: () =>
    group(
      mesh(rbox(32, 21.5, 0.3, 0.15), M.aluminum),
      mesh(cyl(1.4, 0.04, 48), new THREE.MeshPhysicalMaterial({ color: "#f1f5f9", metalness: 1, roughness: 0.05 }), [0, 0.5, -0.17], [PI / 2, 0, 0]), // logo
      mesh(cyl(0.35, 30, 24), M.darkSteel, [0, -10.8, 0.1], [0, 0, PI / 2]), // hinge
    ),
  // Local +y faces out of the screen.
  webcam: () =>
    group(
      mesh(cyl(0.3, 0.3, 32), glass),
      mesh(ring(0.3, 0.05), M.darkSteel, [0, 0.15, 0], [PI / 2, 0, 0]),
      mesh(cyl(0.06, 0.05, 12), glow("#22c55e", 1.5), [0.7, 0.13, 0]), // camera-on light
    ),
};

function speaker() {
  return group(
    mesh(rbox(3, 0.6, 5, 0.2), plastic("#4b5563", 0.6)),
    mesh(each(24, (i) => cyl(0.1, 0.62, 8).translate(-0.8 + (i % 4) * 0.53, 0, -1.8 + Math.floor(i / 4) * 0.72)), M.soot), // grille
  );
}
