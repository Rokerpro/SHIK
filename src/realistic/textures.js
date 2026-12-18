// Surface detail drawn on canvases at startup: no image downloads. Used as bump and roughness maps.
import * as THREE from "three";

function canvasTex(size, draw, repeat = 1) {
  const c = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const g = c.getContext("2d");
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

const gray = (v) => `rgb(${v},${v},${v})`;
const rnd = (a, b) => a + Math.random() * (b - a);

// Fine horizontal streaks, like metal finished with abrasive.
export const brushed = canvasTex(256, (g, s) => {
  g.fillStyle = gray(128);
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = gray(Math.round(rnd(90, 170)));
    g.globalAlpha = rnd(0.15, 0.5);
    g.fillRect(rnd(-s, s), rnd(0, s), rnd(s * 0.3, s * 1.5), 1);
  }
}, 3);

// Speckled sand-cast surface.
export const grain = canvasTex(256, (g, s) => {
  const img = g.createImageData(s, s);
  for (let i = 0; i < s * s; i++) {
    const v = 128 + rnd(-60, 60) * (Math.random() < 0.3 ? 1.6 : 0.6);
    img.data.set([v, v, v, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
}, 4);

// 2x2 twill carbon-fiber weave.
export const weave = canvasTex(128, (g, s) => {
  const n = 8;
  const c = s / n;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const horizontal = Math.floor((x + y) / 2) % 2 === 0;
      const grad = horizontal ? g.createLinearGradient(0, y * c, 0, (y + 1) * c) : g.createLinearGradient(x * c, 0, (x + 1) * c, 0);
      grad.addColorStop(0, gray(70));
      grad.addColorStop(0.5, gray(200));
      grad.addColorStop(1, gray(70));
      g.fillStyle = grad;
      g.fillRect(x * c, y * c, c, c);
    }
}, 6);

// Wavy muscle fibers with soft blotches.
export const fibers = canvasTex(256, (g, s) => {
  g.fillStyle = gray(128);
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = gray(Math.round(rnd(80, 180)));
    g.globalAlpha = 0.25;
    g.beginPath();
    g.arc(rnd(0, s), rnd(0, s), rnd(10, 40), 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 1.5;
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = gray(Math.round(rnd(60, 200)));
    g.globalAlpha = rnd(0.2, 0.6);
    const x = rnd(0, s);
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + rnd(-20, 20), s / 3, x + rnd(-20, 20), (2 * s) / 3, x + rnd(-10, 10), s);
    g.stroke();
  }
}, 2);

// Faint noise so flat plastic and rubber don't look perfectly smooth.
export const noise = canvasTex(128, (g, s) => {
  const img = g.createImageData(s, s);
  for (let i = 0; i < s * s; i++) {
    const v = 128 + rnd(-30, 30);
    img.data.set([v, v, v, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
}, 4);
