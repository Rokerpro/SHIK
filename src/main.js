import "@fontsource-variable/funnel-display";
import "@fontsource-variable/funnel-sans";
import { createViewer } from "./viewer.js";
import { makeQuiz, hintOut } from "./quiz.js";
import { questionText, buildingTitle } from "./text.js";
import { getSecret, setSecret } from "./vault.js";
import { sanitizeScene } from "./sanitize.js";
import { motionOf } from "./motion.js";
import { keepUnsaved, takeUnsaved } from "./unsaved.js";
import { SCENES, READY, MOTION } from "./scenes/index.js";
import { REALISTIC } from "./realistic/index.js";
import { MODELS, loadModel } from "./models.js";
import { hasBackend, saveModel, getModel, deleteModel, listModels, signedIn, providers, me, signIn, signOut, deleteAccount, finishSignIn, freeLeft, freeServer } from "./saved.js";

sessionStorage.removeItem("shik.retry"); // this script loaded, so index.html can stop retrying

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? "", className: cls ?? "" });
const icon = (id) => {
  const t = document.createElement("template");
  t.innerHTML = `<svg class="i" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  return t.content.firstChild;
};

let scene = null;
let sceneKey = null; // built-in scene key, null for generated scenes
let step = -1; // -1 = free explore, otherwise tour step index
let lastFocus = [];
let mode = localStorage.getItem("shik.mode") ?? "realistic";

const hooks = {
  onHover(part, e) {
    if (quiz) part = null; // the tooltip would give the answer away
    const tip = $("tip");
    tip.hidden = !part;
    if (part) {
      tip.textContent = part.name;
      Object.assign(tip.style, { left: `${e.offsetX + 14}px`, top: `${e.offsetY + 14}px` });
    }
    $("canvas").style.cursor = part ? "pointer" : "grab";
  },
  onPick(part) {
    if (document.body.dataset.view === "landing") part && (location.hash = "engine"); // the hero engine opens in the viewer
    else if (!quiz) select(part);
  },
  onFrame: () => placeCallouts(),
  onLost: (lost) => status(lost ? "The graphics card stopped responding. The model should come back in a moment; if not, reload the page." : "", "err"),
};
let viewer;
try {
  viewer = createViewer($("canvas"), hooks);
} catch (e) {
  const msg = el("p", "Your browser or device can't show 3D right now (WebGL is off or unsupported). Try another browser, or turn on hardware acceleration.");
  msg.id = "nogl";
  msg.role = "alert";
  document.body.classList.add("nogl");
  $("canvas").replaceWith(msg);
  document.body.dataset.view = "app";
  $("app").hidden = false;
  throw e; // nothing else on the page works without the viewer
}

// Which screen is showing: landing, building, auth or app. The landing hero borrows the 3D view, its
// controls and the ask bar, so there is one of each on the page.
const popovers = () => document.querySelectorAll("[popover]:popover-open").forEach((p) => p.hidePopover());
function view(name) {
  const was = document.body.dataset.view;
  delete document.documentElement.dataset.link; // set by index.html while a link is still opening
  document.body.dataset.view = name;
  for (const id of ["landing", "building", "auth", "app"]) $(id).hidden = id !== name;
  const home = name === "landing";
  const move = (node, to) => node.parentNode === to || to.append(node);
  move($("view"), $(home ? "hero-view" : "stage"));
  move($("controls"), $(home ? "hero-view" : "stage"));
  move($("gen"), $(home ? "hero-ask" : "head-ask"));
  viewer.setEmbedded(home);
  popovers();
  if (name !== "app") $("models-label").textContent = "Models";
  document.title = name === "app" ? `${scene.title} | SHIK` : "SHIK: see how things work";
  if (name !== was) stopAnim(), ($("tip").hidden = true);
  if (name === "app" && was !== "app") setExplode(0.55); // partly open, so the insides show
}

// When the focused control goes away or is switched off, the keyboard would start again from the top of the page.
function catchFocus(node) {
  const at = document.activeElement;
  if (!at || at === document.body || at.disabled || !at.checkVisibility()) node.focus({ preventScroll: true });
}

// Mark the ready-made model on screen in the models menu (none for generated scenes).
const markChip = (key) =>
  document.querySelectorAll("#examples button").forEach((b) => {
    b.classList.toggle("on", b.dataset.scene === key);
    b.ariaCurrent = b.dataset.scene === key ? "true" : null;
  });

function markPart(id) {
  document.querySelectorAll("#parts li > button").forEach((b) => {
    b.classList.toggle("on", b.dataset.id === id);
    b.ariaPressed = String(b.dataset.id === id);
    if (b.dataset.id === id) placeAsk(b), b.parentNode.scrollIntoView({ block: "nearest" });
  });
  if (!id) placeAsk(null);
}

// The question box sits under the selected part. It's one form that moves, so keep hold of it while it's off the page.
const ask = $("ask-part");
const [askText, askGo, askOut] = [$("ask-q"), $("ask-go"), $("ask-a")];
let asked = 0; // counts questions and part changes, so a late answer can't land under another part
function placeAsk(b) {
  if (b && ask.parentNode === b.parentNode) return;
  asked++;
  ask.remove();
  ask.reset();
  askOut.textContent = "";
  askGo.disabled = false;
  if (!b) return;
  askText.ariaLabel = `Ask about: ${b.firstChild.textContent}`;
  ask.hidden = false;
  b.after(ask);
}
ask.onsubmit = async (e) => {
  e.preventDefault();
  const question = askText.value.trim();
  const part = scene.parts.find((p) => p.id === ask.previousElementSibling.dataset.id);
  if (!question || askGo.disabled) return;
  const n = ++asked;
  askGo.disabled = true;
  try {
    const apiKey = await getSecret(KEY).catch(() => null);
    if (!apiKey) return status("Add your Anthropic API key first.", "err"), openSettings();
    askOut.textContent = "Thinking…";
    const ai = await import("./ai.js"); // SDK loads only when needed
    if (n !== asked) return;
    const before = ai.spend.usd; // shortcut: off if realistic detail finishes in between; have askClaude return its cost if that matters
    const { answer, parts } = await ai.askAboutPart(scene, part, question, { apiKey, model: localStorage.getItem(MODEL) ?? "claude-opus-5-6" });
    if (n !== asked) return;
    askOut.replaceChildren(answer, el("span", costNote(ai.spend.usd - before)));
    viewer.focus((lastFocus = [part.id, ...parts]));
    ask.scrollIntoView({ block: "nearest" });
  } catch (err) {
    console.error(err);
    if (n === asked) (askOut.textContent = ""), status(err.message, "err");
  } finally {
    if (n === asked) askGo.disabled = false;
  }
};

function select(part) {
  step = -1;
  renderTour();
  $("info").textContent = part ? `${part.name}. ${part.description}` : "";
  viewer.focus((lastFocus = part ? [part.id] : []));
  markPart(part?.id);
}

function goStep(i) {
  if (quiz) endQuiz();
  step = i;
  renderTour();
  $("info").textContent = "";
  markPart(null);
  viewer.focus((lastFocus = i < 0 ? [] : scene.tour[i].focus));
}

const segments = (box, n, now, cls) => box.replaceChildren(...Array.from({ length: n }, (_, k) => el("i", "", k < now ? "past" : k === now ? cls : "")));
function pane(name) {
  for (const id of ["explore", "tour", "quiz"]) $(id).hidden = id !== name;
  document.querySelector("aside").dataset.pane = name;
}

function renderTour() {
  const t = scene.tour;
  $("tour-start").hidden = !t.length;
  if (step < 0) return pane("explore"), catchFocus($("title"));
  pane("tour");
  $("steps").replaceChildren(
    ...t.map((s, i) => {
      const li = el("li", "", i < step ? "done" : i === step ? "now" : "");
      const b = el("button", s.title);
      b.type = "button";
      b.onclick = () => i !== step && goStep(i);
      li.append(b);
      if (i === step) b.ariaCurrent = "step", li.append(el("p", s.text));
      return li;
    }),
  );
  $("steps").children[step].scrollIntoView({ block: "nearest" });
  segments($("t-segs"), t.length, step, "cur");
  $("t-count").textContent = `Step ${step + 1} of ${t.length}`;
  $("tour-live").textContent = `Step ${step + 1} of ${t.length}. ${t[step].title}. ${t[step].text}`;
  $("prev").disabled = step === 0;
  $("next").textContent = step === t.length - 1 ? "Finish" : `Next: ${t[step + 1].title}`;
  catchFocus($("next")); // #tour-live reads the step out
}

// Realistic mode: detailed models where we have them, simple shapes (with studio lighting) elsewhere.
// A real model (from the library) has its own meshes and no simple version.
let modelBuilders = null;
let genBuilders = null; // Claude's realistic detail for a generated scene
let genRec = null; // the generated diagram on screen: { rec, id?, key?, prev?, next?, opened? } = its record, its id if saved, its key if it's a ready-made one, the versions before and after a change, and whether it was opened from a link
const builders = () => modelBuilders ?? (mode === "realistic" ? (REALISTIC[sceneKey] ?? genBuilders ?? {}) : null);
let built = null; // like genRec, but also for a real model from the library: what's lost if this page goes away while it has no link
let motion = null; // how the scene on screen moves when it runs (a real model's pieces carry their own)
// Re-render the current scene (new mode or new detail), keeping the view, explode, focus and whether it's running.
function reload() {
  const on = $("run").ariaPressed === "true";
  viewer.load(scene, builders(), { keepView: true, motion });
  setRunning(on);
  viewer.focus(lastFocus, false);
}
function renderMode() {
  document.querySelectorAll("#mode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === mode));
  $("m-mode").textContent = `Switch to ${mode === "simple" ? "Realistic" : "Simple"}`;
}
const otherMode = () => document.querySelector(`#mode [data-mode="${mode === "simple" ? "realistic" : "simple"}"]`).click();
$("m-mode").onclick = () => (popovers(), otherMode());
$("mode").onclick = (e) => {
  const b = e.target.closest("button[data-mode]");
  if (!b || b.dataset.mode === mode || !scene) return;
  localStorage.setItem("shik.mode", (mode = b.dataset.mode));
  renderMode();
  if (MODELS[sceneKey]) return openBuiltin(sceneKey); // real model and simple scene have different parts
  reload();
};
renderMode();

// real: { builders, credit, from } for a real model (downloaded, or built-in in Realistic mode)
let shown = 0; // counts show() calls, so a slow model load can't replace a newer scene
function show(data, key = null, real = null) {
  shown++;
  sceneKey = key;
  modelBuilders = real?.builders ?? null;
  genBuilders = genRec = built = null;
  $("detail").hidden = $("refine").hidden = $("undo").hidden = $("redo").hidden = true;
  $("mode").hidden = $("m-mode").hidden = !!real && !key;
  const c = real?.credit;
  $("credit").hidden = !c;
  if (c) {
    // Library links come from Sketchfab's API: only ever link to https://sketchfab.com (or our own credits' sites).
    const url = URL.canParse(c.url ?? "") ? new URL(c.url) : null;
    const safe = url?.protocol === "https:" && (url.hostname === "sketchfab.com" || url.hostname.endsWith(".sketchfab.com") || url.hostname === "lifesciencedb.jp");
    const a = el(safe ? "a" : "span", `"${c.name}"`);
    if (safe) Object.assign(a, { href: url.href, target: "_blank", rel: "noopener noreferrer" });
    $("credit").replaceChildren("3D model: ", a, ` by ${c.author} on ${c.site ?? "Sketchfab"} (${c.license})`);
  }
  scene = sanitizeScene(data);
  if (quiz) endQuiz();
  view("app");
  $("models-label").textContent = key ? document.querySelector(`#examples [data-scene="${key}"]`).textContent.trim() : scene.title;
  $("title").textContent = scene.title;
  $("summary").textContent = scene.summary;
  $("canvas").ariaLabel = `3D model of ${scene.title}: ${scene.summary} Parts: ${scene.parts.map((p) => p.name).join(", ")}. Drag to rotate, scroll to zoom, click a part to learn about it.`;
  $("parts").replaceChildren(
    ...scene.parts.map((p) => {
      const b = el("button", p.name);
      b.type = "button";
      b.append(el("small", p.description));
      b.dataset.id = p.id;
      b.onclick = () => select(b.classList.contains("on") ? null : p);
      return el("li").appendChild(b).parentNode;
    }),
  );
  $("psearch").value = "";
  $("psearch").placeholder = `Search ${scene.parts.length} parts`;
  filterParts();
  motion = modelBuilders ? null : (MOTION[key] ?? motionOf(scene));
  viewer.load(scene, builders(), { motion, from: real?.from });
  setRunning(false);
  $("run").hidden = !motion && !MOTION[key];
  goStep(-1);
}

// A generated diagram (g as in genRec), with its realistic detail if it has some.
const plainParts = ({ data, detail }) => data.parts.filter((p) => !detail?.[p.id]).map((p) => p.id); // no realistic detail yet
const linkOf = (g) => (g.key ? `#${g.key}` : g.id ? `#m/${g.id}` : "");
function showBuilt(g, buildDetail) {
  show(g.rec.data, g.key);
  markChip(g.key ?? null);
  genRec = built = g;
  if (g.rec.detail) (genBuilders = buildDetail(g.rec.detail)), reload();
  $("detail").hidden = !plainParts(g.rec).length || !!g.opened; // adding detail replaces the saved copy, which would break a link already shared
  $("refine").hidden = false;
  $("undo").hidden = !g.prev;
  $("redo").hidden = !g.next;
}

$("explode").oninput = (e) => setExplode(+e.target.value);
$("handle").onclick = () => ($("handle").ariaExpanded = String(document.querySelector("aside").classList.toggle("tall")));
$("tour-start").onclick = () => goStep(0);
$("prev").onclick = () => goStep(step - 1);
$("next").onclick = () => goStep(step + 1 < scene.tour.length ? step + 1 : -1);
$("exit").onclick = () => goStep(-1);

// --- Labels on the 3D view: a pin, a leader line and a name for each focused part ("?" in the quiz) ---
// The landing engine has its own: [part, name, label offset from the pin, pin position in the part's box].
const HERO = [
  ["ignition", "Spark wires", 200, -28],
  ["intake", "Air scoop", 160, -10],
  ["exhaust", "Exhaust headers", 120, -40, [0, 0, -0.8]],
  ["block", "Engine block", 215, -80],
  ["transmission", "Transmission", 60, -100],
  ["cooling", "Radiator and fan", -60, 190],
];
function placeCallouts() {
  const box = $("labels");
  const W = box.clientWidth;
  const home = document.body.dataset.view === "landing";
  const want = home
    ? HERO.slice(0, W < 560 ? 1 : 6).map(([id, text, dx, dy, at], i) => ({ id, text, dx: W < 560 ? 50 : dx, dy: W < 560 ? -74 : dy, at, hot: !i }))
    : $("app").hidden ? [] : lastFocus.slice(0, 4).map((id) => ({ id, text: quiz ? "?" : (scene.parts.find((p) => p.id === id)?.name ?? ""), dx: Math.min(200, W * 0.2), dy: -44, hot: true }));
  while (box.children.length < want.length) box.append(Object.assign(el("div", "", "callout"), { innerHTML: "<svg><path/><circle/></svg><span></span>" }));
  const shown = [];
  [...box.children].forEach((c, i) => {
    const w = want[i];
    const p = w && viewer.anchor(w.id, w.at);
    c.hidden = !p;
    if (!p) return;
    c.classList.toggle("hot", w.hot);
    if (c.lastChild.textContent !== w.text) c.lastChild.textContent = w.text;
    shown.push({ c, p, w, y: p.y + w.dy });
  });
  let floor = home ? 0 : 16; // the lowest y still free: labels stack instead of overlapping
  for (const { c, p, w, y } of shown.sort((a, b) => a.y - b.y)) {
    const tag = c.lastChild;
    const left = w.dx < 0 ? p.x + w.dx - tag.offsetWidth : Math.max(8, Math.min(p.x + w.dx, W - tag.offsetWidth - (home ? 0 : 12)));
    const top = Math.max(floor, y - 16);
    if (w.dx > 0) floor = top + 40;
    tag.style.left = `${left}px`;
    tag.style.top = `${top}px`;
    const svg = c.firstChild;
    svg.style.left = `${p.x}px`;
    svg.style.top = `${p.y}px`;
    svg.firstChild.setAttribute("d", `M0 0L${left + (w.dx < 0 ? tag.offsetWidth : 0) - p.x} ${top + 16 - p.y}`);
  }
}

// --- Part search ---
function filterParts() {
  const q = $("psearch").value.trim().toLowerCase();
  const buttons = [...document.querySelectorAll("#parts li > button")];
  let n = 0;
  for (const b of buttons) {
    const hit = !q || b.textContent.toLowerCase().includes(q);
    b.parentNode.hidden = !hit;
    n += hit;
  }
  $("pcount").textContent = q ? (n ? `Showing ${n} of ${buttons.length} parts matching "${q}"` : `No parts match "${q}"`) : "";
}
$("psearch").oninput = filterParts;

// --- Explode: slider, E to toggle, Space / ▶ to play back and forth ---
let reduce = false;
let anim = null; // requestAnimationFrame id
function setExplode(t) {
  $("explode").value = t;
  $("explode").style.setProperty("--p", `${t * 100}%`);
  viewer.setExplode(t);
}
function stopAnim() {
  cancelAnimationFrame(anim);
  anim = null;
  $("play").ariaPressed = "false";
}
// Move the slider to `to` over ~0.8 s, or forever back and forth when `to` is null.
function animate(to) {
  stopAnim();
  if (reduce) return to == null || setExplode(to); // no motion: jump, and no looping playback
  let t = +$("explode").value;
  let dir = to == null ? (t >= 1 ? -1 : 1) : Math.sign(to - t);
  let last = performance.now();
  if (to == null) $("play").ariaPressed = "true";
  const tick = (now) => {
    t += (dir * (now - last)) / (to == null ? 2000 : 800);
    last = now;
    if (to != null && (t - to) * dir >= 0) return setExplode(to), stopAnim();
    if (t >= 1 || t <= 0) (t = Math.min(1, Math.max(0, t))), (dir = -dir);
    setExplode(t);
    anim = requestAnimationFrame(tick);
  };
  anim = requestAnimationFrame(tick);
}
$("explode").addEventListener("input", stopAnim);
$("play").onclick = () => (anim && $("play").ariaPressed === "true" ? stopAnim() : animate(null));

// --- Run: the parts move the way they do in the real thing ---
function setRunning(on) {
  viewer.setRunning(on);
  $("run").ariaPressed = String(on);
}
$("run").onclick = () => {
  if (reduce) return viewer.advance(Math.PI / 4); // no looping motion: each press moves it on a little
  setRunning($("run").ariaPressed !== "true");
};

// --- Share: link and image ---
$("share-pop").addEventListener("beforetoggle", (e) => {
  if (e.newState !== "open") return;
  const linkable = !!location.hash; // built-in scenes (#engine) and saved models (#m/<id>)
  $("share-link").value = linkable ? location.href : "";
  $("copy").disabled = !linkable;
  $("share-note").textContent = linkable
    ? "Anyone with the link can open it. They don’t need an account or a key."
    : "This model has no link because it wasn’t saved. Use Image to share a picture instead.";
});
$("copy").onclick = async () => {
  await navigator.clipboard.writeText($("share-link").value).then(
    () => ($("copy").textContent = "Copied"),
    () => $("share-link").select(), // clipboard blocked: leave it selected for Ctrl+C
  );
  setTimeout(() => ($("copy").textContent = "Copy link"), 1500);
};
$("m-image").onclick = () => (popovers(), $("image-btn").click());
$("image-btn").onclick = () => {
  // The 3D canvas is transparent (the page shows through), so paint the page color behind it.
  const shot = new Image();
  shot.onload = () => {
    const c = Object.assign(document.createElement("canvas"), { width: shot.width, height: shot.height });
    const g = c.getContext("2d");
    g.fillStyle = getComputedStyle(document.body).getPropertyValue("--bg");
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(shot, 0, 0);
    Object.assign(document.createElement("a"), { href: c.toDataURL("image/png"), download: `${scene.title.replace(/[^\w -]+/g, "").trim() || "shik"}.png` }).click();
  };
  shot.src = viewer.snapshot();
};

// --- Quiz mode: built from the scene's parts, no API call ---
let quiz = null; // { qs, i, score, answered }
function startQuiz() {
  const qs = makeQuiz(scene.parts);
  if (!qs.length) return status("This model has too few described parts for a quiz.", "err");
  step = -1;
  markPart(null);
  quiz = { qs, i: 0, score: 0, answered: 0 };
  pane("quiz");
  renderQuestion();
}
function endQuiz() {
  quiz = null;
  pane("explore");
  catchFocus($("title"));
  viewer.focus((lastFocus = []));
}
function renderQuestion() {
  const { qs, i } = quiz;
  const q = qs[i];
  $("q-count").textContent = `Question ${i + 1} of ${qs.length}`;
  segments($("q-segs"), qs.length, i, "past");
  $("q-text").textContent = questionText(q.part.description);
  $("q-opts").replaceChildren(
    ...q.options.map((p, k) => {
      const b = el("button");
      b.type = "button";
      b.append(el("kbd", "ABCD"[k]), p.name, icon("check"));
      b.onclick = () => answer(p);
      return el("li").appendChild(b).parentNode;
    }),
  );
  $("q-feedback").hidden = true;
  $("q-hint").disabled = false;
  $("q-next").textContent = i + 1 < qs.length ? "Next question" : "Finish";
  $("q-next").disabled = true;
  $("q-score").textContent = `${quiz.score} right so far`;
  $("q-text").focus({ preventScroll: true }); // so a screen reader reads the new question
  viewer.focus((lastFocus = [q.part.id]));
}
function answer(p) {
  const q = quiz.qs[quiz.i];
  if (!$("q-next").disabled) return; // already answered
  const right = p === q.part;
  quiz.answered++;
  quiz.score += right;
  [...$("q-opts").querySelectorAll("button")].forEach((b, k) => {
    b.classList.toggle("pick", q.options[k] === p && !right);
    b.classList.toggle("right", q.options[k] === q.part);
  });
  $("q-feedback").className = right ? "" : "wrong";
  $("q-feedback").replaceChildren(el("b", right ? "Correct" : `Not quite, it’s: ${q.part.name}`), q.part.description);
  $("q-feedback").hidden = false;
  $("q-hint").disabled = true;
  $("q-next").disabled = false;
  $("q-score").textContent = `${quiz.score} right so far`;
  $("q-next").focus();
  $("q-feedback").scrollIntoView({ block: "nearest" });
}
$("q-hint").onclick = () => {
  const out = hintOut(quiz.qs[quiz.i]);
  [...$("q-opts").querySelectorAll("button")].forEach((b, k) => out.includes(quiz.qs[quiz.i].options[k]) && (b.disabled = true));
  $("q-hint").disabled = true;
};
$("q-next").onclick = () => {
  if (++quiz.i < quiz.qs.length) return renderQuestion();
  status(`Quiz done: ${quiz.score} of ${quiz.qs.length} right.`);
  endQuiz();
};
$("q-exit").onclick = endQuiz;
$("quiz-btn").onclick = startQuiz;

// --- Theme and reduced motion (saved in this browser; "auto" follows the device) ---
const darkQuery = matchMedia("(prefers-color-scheme: light)");
function applyTheme(t = localStorage.getItem("shik.theme") ?? "auto") {
  const light = t === "auto" ? darkQuery.matches : t === "light";
  document.documentElement.dataset.theme = light ? "light" : "dark";
  document.querySelector(`#theme-seg input[value="${t}"]`).checked = true;
}
const setTheme = (t) => (localStorage.setItem("shik.theme", t), applyTheme(t));
darkQuery.onchange = () => applyTheme();
$("theme-btn").onclick = () => setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
$("theme-seg").onchange = (e) => setTheme(e.target.value);
applyTheme();

const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
function applyMotion() {
  const saved = localStorage.getItem("shik.reduce");
  reduce = saved == null ? motionQuery.matches : saved === "1";
  $("reduce").checked = reduce;
  viewer.setReducedMotion(reduce);
  document.body.classList.toggle("reduce", reduce);
  if (reduce && anim) stopAnim();
  if (reduce) setRunning(false);
}
motionQuery.onchange = applyMotion;
$("reduce").onchange = (e) => (localStorage.setItem("shik.reduce", e.target.checked ? "1" : "0"), applyMotion());
applyMotion();

// Single-key shortcuts can be turned off: they misfire with speech input.
$("keys").checked = localStorage.getItem("shik.keys") !== "0";
$("keys").onchange = (e) => localStorage.setItem("shik.keys", e.target.checked ? "1" : "0");

document.querySelectorAll("[data-help]").forEach((b) => (b.onclick = (e) => (e.preventDefault(), $("help").showModal())));
document.querySelectorAll("[data-goto]").forEach((a) => (a.onclick = (e) => {
  e.preventDefault(); // the hash is for scenes, so scroll without it
  popovers();
  $(a.dataset.goto).scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
}));

// Turning the model without dragging: buttons and arrow keys.
const TURN = Math.PI / 6;
$("turn-left").onclick = () => viewer.turn(-TURN, 0);
$("turn-right").onclick = () => viewer.turn(TURN, 0);

// --- Keyboard shortcuts (press ? for the list) ---
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open], :popover-open")) return;
  if (e.target.matches?.("input:not([type=range]), textarea, select")) {
    if (e.key === "Escape") e.target.blur();
    return;
  }
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k.length === 1 && k !== " " && !$("keys").checked) return;
  if (k === "?") return $("help").showModal();
  if (k === "d" && !quiz) return $("theme-btn").click();
  if (!scene || $("app").hidden) return;
  if (quiz) {
    const n = "abcd1234".indexOf(k) % 4;
    if (k.length === 1 && n >= 0 && !e.repeat) return $("q-opts").querySelectorAll("button")[n]?.click();
    if (k === "Enter" && !$("q-next").disabled && e.target === document.body) return $("q-next").click();
    if (k === "Escape") return endQuiz();
  }
  const act = {
    ArrowRight: () => (step >= 0 ? $("next").click() : viewer.turn(TURN, 0)),
    ArrowLeft: () => (step >= 0 ? $("prev").click() : viewer.turn(-TURN, 0)),
    ArrowUp: () => viewer.turn(0, -TURN / 2),
    ArrowDown: () => viewer.turn(0, TURN / 2),
    Escape: () => (step >= 0 ? goStep(-1) : select(null)),
    " ": () => $("play").click(),
    r: () => !$("run").hidden && $("run").click(),
    e: () => animate(+$("explode").value > 0.5 ? 0 : 1),
    t: () => scene.tour.length && goStep(0),
    q: () => quiz || startQuiz(),
    "/": () => (quiz || $("psearch").focus()),
    m: () => !$("mode").hidden && otherMode(),
  }[k];
  if (!act || (k === " " && e.target.matches("button, a"))) return; // Space on a focused button presses it
  if (k.startsWith("Arrow") && e.target.closest("input, aside")) return; // arrows move the slider and scroll the panel
  e.preventDefault();
  act();
});

// --- Bring your own key + generate ---
const KEY = "shik.apiKey";
const MODEL = "shik.model";
const SKETCHFAB = "shik.sketchfab";

// Messages at the top of the screen. Errors stay until dismissed; the rest clear themselves.
let statusTimer;
function status(msg, kind = "") {
  clearTimeout(statusTimer);
  // The browser's own wording for a script file that didn't load (Chrome and Firefox, then Safari).
  if (/dynamically imported module|importing a module script/i.test(msg)) msg = "Part of SHIK didn’t load. Check your connection, then reload the page.";
  const box = $("toast").firstElementChild;
  box.className = kind;
  box.querySelector("use").setAttribute("href", kind === "err" ? "#i-alert" : "#i-check");
  $("status").textContent = msg;
  box.hidden = !msg.trim();
  if (!kind) statusTimer = setTimeout(status, 8000, "");
}
$("toast-x").onclick = () => status("");

// A deploy replaces the script files, so a tab opened before it can't load the rest: reload to get the new version.
let opening = null; // the saved model being opened, to come back to
const RELOADED = "shik.reloaded";
const TOPIC = "shik.topic";
addEventListener("vite:preloadError", () => {
  const unsaved = scene && !sceneKey && !location.hash.startsWith("#m/"); // a built model with no link would be lost
  if (unsaved || !navigator.onLine || Date.now() - sessionStorage.getItem(RELOADED) < 60000) return; // status() explains instead
  sessionStorage.setItem(RELOADED, Date.now());
  sessionStorage.setItem(TOPIC, $("topic").value);
  if (opening) history.replaceState(null, "", `#m/${opening}`);
  location.reload();
});
$("topic").value ||= sessionStorage.getItem(TOPIC) ?? "";
sessionStorage.removeItem(TOPIC);

// The building screen: each step gets a check mark once the next one starts.
function buildStep(doing, done = doing) {
  const last = $("build-steps").lastElementChild;
  if (last) (last.className = "tick"), (last.textContent = last.dataset.done);
  const li = el("li", doing);
  li.dataset.done = done;
  $("build-steps").append(li);
}

// Tells people who can still get a free build, next to the topic box.
const showFree = async () => ($("free-note").hidden = !(await freeLeft()));
$("free-signin").onclick = () => {
  sessionStorage.setItem(TOPIC, $("topic").value); // still there when the page comes back
  signingIn = true;
  signIn("guest");
};

async function openSettings(offerFree = false) {
  $("free-signin").hidden = $("free-offer").hidden = !offerFree;
  [$("key").value, $("sftoken").value] = await Promise.all([getSecret(KEY), getSecret(SKETCHFAB)]).then((v) => v.map((s) => s ?? ""), () => ["", ""]);
  $("model").value = localStorage.getItem(MODEL) ?? "claude-opus-5-6";
  $("save").textContent = $("topic").value.trim() || photo ? "Save key and build" : "Save key";
  $("settings").showModal();
}
$("settings-btn").onclick = () => (popovers(), openSettings());
$("cancel").onclick = () => $("settings").close();
$("free").onclick = () => {
  $("settings").close();
  if (!scene) location.hash = "laptop";
};
$("reveal").onclick = () => {
  const show = $("key").type === "password";
  $("key").type = show ? "text" : "password";
  $("reveal").ariaPressed = String(show);
};
$("settings").onclose = () => ($("key").type = "password");
$("save").onclick = async () => {
  popovers();
  const build = $("key").value.trim() && $("save").textContent !== "Save key";
  localStorage.setItem(MODEL, $("model").value);
  try {
    await Promise.all([setSecret(SKETCHFAB, $("sftoken").value.trim()), setSecret(KEY, $("key").value.trim())]);
  } catch (e) {
    console.error(e);
    return status("Couldn't store the key securely in this browser (private window or storage blocked?).", "err");
  }
  status("Key saved, encrypted in this browser.");
  if (build) $("gen").requestSubmit();
};
$("forget").onclick = () => {
  setSecret(SKETCHFAB, "");
  $("sftoken").value = "";
  setSecret(KEY, "");
  $("key").value = "";
  status("Key removed from this browser.");
};

let busy = false;
const waitForWork = () => busy && (status("Still working on your model. Try again when it's done.", "busy"), true);
// A model that cost money and has no link is gone once something replaces it.
const hasUnsaved = () => !!built && !linkOf(built);
const wouldLose = () => hasUnsaved() && !confirm(`"${built.rec.title}" isn't saved, so you'd lose it. Go on anyway?`);
let signingIn = false; // the unsaved model is kept for after that
addEventListener("beforeunload", (e) => (busy || (hasUnsaved() && !signingIn)) && e.preventDefault());
// While Claude changes the model on screen or adds detail to it.
function working(on) {
  busy = on;
  for (const id of ["go", "detail", "refine-go", "undo", "redo"]) $(id).disabled = on;
}
// A photo (e.g. a textbook diagram), shrunk in the browser so it uploads fast and fits the API's limits.
let photo = null; // { type: "image", source } block for Claude
$("photo").onchange = async () => {
  const file = $("photo").files[0];
  photo = null;
  $("photo-btn").classList.remove("on");
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    photo = { type: "image", source: { type: "base64", media_type: "image/jpeg", data: c.toDataURL("image/jpeg", 0.85).split(",")[1] } };
    $("photo-btn").classList.add("on");
    status(`Photo ready: ${file.name}. Add a note if you like, then press Build in 3D.`);
  } catch {
    $("photo").value = "";
    status("That file isn't an image this browser can read.", "err");
  }
};

$("gen").onsubmit = async (e) => {
  e.preventDefault();
  let topic = $("topic").value.trim();
  if ((!topic && !photo) || waitForWork() || wouldLose()) return;
  busy = true; // before the first wait, so a quick second press can't pay twice
  const apiKey = await getSecret(KEY).catch(() => null);
  const left = !apiKey && !photo && (await freeLeft()); // a photo takes an extra step that free builds don't have
  const free = left ? await freeServer() : null;
  if (!apiKey && !free) return (busy = false), status(left ? "" : photo ? "Photos need your Anthropic API key. Free builds only take a typed topic." : "Add your Anthropic API key first.", "err"), openSettings(left);
  busy = $("go").disabled = true;
  $("go").textContent = "Building";
  status("");
  const from = document.body.dataset.view; // where to go back to if it fails
  view("building");
  $("build-title").textContent = buildingTitle(topic);
  $("build-title").focus();
  $("build-steps").replaceChildren();
  try {
    const model = localStorage.getItem(MODEL) ?? "claude-opus-5-6";
    const [ai, { buildDetail }] = await Promise.all([import("./ai.js"), import("./realistic/generated.js")]); // SDK loads only when needed
    ai.spend.usd = 0;
    const image = photo;
    if (image) {
      buildStep("Reading your photo", "Read your photo");
      const seen = await ai.topicFromPhoto(image, { apiKey, hint: topic });
      if (!seen) throw new Error("Couldn't tell what this photo shows. Try a clearer photo, or type the topic.");
      topic = seen;
      $("build-title").textContent = buildingTitle(topic);
    }
    const sketchfabToken = free ? null : await getSecret(SKETCHFAB).catch(() => null);
    let real = null;
    if (sketchfabToken) {
      const { libraryScene } = await import("./library.js"); // SDK and loaders load only when needed
      real = await libraryScene(topic, { apiKey, model, sketchfabToken, onStatus: buildStep }).catch((err) => {
        if (/rejected that token/.test(err.message)) throw err; // the visitor can fix this one
        console.error(err); // the library is down or changed: build the model instead
        return null;
      });
    }
    if (!real) buildStep(sketchfabToken ? "No model shows the inside, so building one" : "Building and naming the parts", "Built and named the parts");
    const data = real ? real.scene : await ai.generateScene(topic, { apiKey, free, model, image });
    // Realistic mode includes the realistic detail; Simple mode stays cheap and offers it as a button.
    let detail = null;
    if (!real && mode === "realistic") {
      buildStep("Adding chips, screws and materials", "Added realistic detail");
      detail = await ai.generateDetail(data, { apiKey, free, model }).catch((err) => (console.error(err), null)); // keep the paid-for diagram; the button can retry
    }
    history.replaceState(null, "", location.pathname); // generated scenes have no link
    markChip(null);
    const g = { rec: { title: data.title, data, ...real?.saved, ...(detail && { detail }) } };
    if (real) show(data, null, real), (built = g);
    else showBuilt(g, buildDetail);
    if (image) (photo = null), ($("photo").value = ""), $("photo-btn").classList.remove("on");
    let note = real || sketchfabToken || free ? "" : "Tip: add a free Sketchfab token under API key to get real 3D models instead of diagrams.";
    const at = shown;
    note = (await saveBuilt(g)) || note;
    if (g.id && at === shown) history.replaceState(null, "", `#m/${g.id}`); // the share link
    if (!real && !detail && mode === "realistic") note = `Couldn't add the realistic detail: press Add realistic detail to retry${free ? " with your own API key" : ""}. ${note}`;
    status(`${free ? "That was your free build. Add an API key to build more." : costNote(ai.spend.usd)} ${note}`, note.startsWith("Couldn't") ? "err" : "");
  } catch (err) {
    console.error(err);
    if (document.body.dataset.view === "building") from === "landing" ? openLanding() : view(from);
    if (from === "app" && scene) $("models-label").textContent = sceneKey ? document.querySelector(`#examples [data-scene="${sceneKey}"]`).textContent.trim() : scene.title;
    status(err.message, "err");
  } finally {
    if (free) showFree();
    busy = $("go").disabled = false;
    $("go").textContent = "Build in 3D";
  }
};

// Saves a generated model to the user's account and sets g.id. Returns what to tell them if it wasn't saved.
async function saveBuilt(g) {
  if (!hasBackend) return "";
  if (!(await signedIn())) return "Sign in, or continue as a guest, to save this model and get a share link.";
  try {
    g.id = await saveModel(g.rec);
    renderSaved();
    return "";
  } catch (err) {
    console.error(err);
    renderAccount(); // the session may have ended
    return `Couldn't save this model (${err.message})`;
  }
}

// The user went elsewhere while Claude worked. If the result couldn't be saved, this is the last chance to see it.
function offer(g, unsaved, buildDetail) {
  if ((!unsaved && g.id) || !confirm(`"${g.rec.title}" is ready, but it isn't saved. Open it now? Otherwise it's gone.`)) return;
  showBuilt(g, buildDetail);
  history.replaceState(null, "", location.pathname);
}

const costNote = (usd) => `Cost ${usd < 0.01 ? "under $0.01" : `about $${usd.toFixed(2)}`} on your key.`;

// On request, Claude swaps each simple shape of the diagram on screen for realistic detail.
$("detail").onclick = async () => {
  if (busy || !genRec) return;
  busy = true;
  const apiKey = await getSecret(KEY).catch(() => null);
  if (!apiKey) return (busy = false), status("Add your Anthropic API key first.", "err"), openSettings();
  const g = genRec;
  const n = shown;
  working(true);
  status("Adding realistic detail… this can take a few minutes", "busy");
  try {
    const [ai, { buildDetail }] = await Promise.all([import("./ai.js"), import("./realistic/generated.js")]);
    ai.spend.usd = 0;
    const more = await ai.generateDetail(g.rec.data, { apiKey, model: localStorage.getItem(MODEL) ?? "claude-opus-5-6", only: plainParts(g.rec) });
    g.rec.detail = { ...g.rec.detail, ...more };
    const here = n === shown;
    if (here) {
      genBuilders = buildDetail(g.rec.detail);
      $("detail").hidden = !plainParts(g.rec).length;
      if (mode !== "realistic") localStorage.setItem("shik.mode", (mode = "realistic")), renderMode();
      reload();
    }
    // shortcut: the server has no update, so save a new copy and drop the old one (its link changes)
    const old = g.id;
    const unsaved = await saveBuilt(g);
    if (old && old !== g.id) await deleteModel(old).catch(console.error), renderSaved();
    if (g.id && n === shown) history.replaceState(null, "", linkOf(g));
    if (!here) offer(g, unsaved, buildDetail);
    status(`${costNote(ai.spend.usd)} ${unsaved}`, unsaved.startsWith("Couldn't") ? "err" : "");
  } catch (err) {
    console.error(err);
    status(`Couldn't add realistic detail (${err.message}).`, "err");
  } finally {
    working(false);
  }
};

// Change the diagram on screen: "add a turbocharger". The version before it stays saved, and Undo goes back to it.
$("refine").onsubmit = async (e) => {
  e.preventDefault();
  const request = $("refine-q").value.trim();
  if (!request || busy || !genRec) return;
  busy = true;
  const apiKey = await getSecret(KEY).catch(() => null);
  if (!apiKey) return (busy = false), status("Add your Anthropic API key first.", "err"), openSettings();
  const prev = genRec;
  const { data: old, detail } = prev.rec;
  const n = shown;
  working(true);
  status("Changing the model… this can take a minute or two", "busy");
  try {
    const [ai, { buildDetail }] = await Promise.all([import("./ai.js"), import("./realistic/generated.js")]);
    const model = localStorage.getItem(MODEL) ?? "claude-opus-5-6";
    ai.spend.usd = 0;
    const { scene: data, note } = await ai.refineScene(old, request, { apiKey, model });
    if (JSON.stringify(data) === JSON.stringify(old)) return status(`${note || "Nothing changed."} ${costNote(ai.spend.usd)}`, "err");
    const changed = ai.changedParts(old, data);
    const rec = { title: `${data.title} (${request.slice(0, 60)})`, data }; // the request tells the versions apart in the saved list
    let plain = false;
    if (detail) {
      status("Adding realistic detail to what changed…", "busy");
      const more = changed.length ? await ai.generateDetail(data, { apiKey, model, only: changed }).catch((err) => (console.error(err), (plain = true), {})) : {};
      rec.detail = { ...Object.fromEntries(data.parts.filter((p) => detail[p.id] && !changed.includes(p.id)).map((p) => [p.id, detail[p.id]])), ...more };
    }
    const g = { rec, prev };
    const here = n === shown;
    if (here) {
      history.replaceState(null, "", location.pathname); // until it's saved: the old link shows the old version
      showBuilt(g, buildDetail);
      $("refine").reset();
      viewer.focus((lastFocus = changed.slice(0, 4))); // point out what's new
    }
    const at = shown;
    const unsaved = await saveBuilt(g);
    if (g.id && here && at === shown) history.replaceState(null, "", linkOf(g));
    if (!here) offer(g, unsaved, buildDetail);
    status([note, costNote(ai.spend.usd), plain && "The changed parts have no realistic detail, because that step failed.", unsaved].filter(Boolean).join(" "), plain || unsaved.startsWith("Couldn't") ? "err" : "");
  } catch (err) {
    console.error(err);
    status(`Couldn't change the model (${err.message})`, "err");
  } finally {
    working(false);
  }
};
$("undo").onclick = () => goTo(Object.assign(genRec.prev, { next: genRec }), "Back to the version before the change.");
$("redo").onclick = () => goTo(genRec.next, "The change is back.");
async function goTo(g, msg) {
  const n = shown;
  const { buildDetail } = await import("./realistic/generated.js");
  if (n !== shown) return;
  showBuilt(g, buildDetail);
  history.replaceState(null, "", linkOf(g) || location.pathname);
  status(msg);
}

$("examples").onclick = (e) => {
  const b = e.target.closest("button[data-scene]");
  if (b) popovers(), waitForWork() || wouldLose() || (location.hash = b.dataset.scene);
};

// The user's saved models (on our server, see saved.js): listed in the models menu, each with a delete button.
async function renderSaved() {
  if (!hasBackend) return;
  const list = await listModels().catch((e) => (console.error(e), null));
  if (!list && !(await signedIn())) return ($("saved-box").hidden = true), status("Your session ended. Sign in again, or continue as a guest.", "err");
  if (!list) return status("Couldn't load your saved models. They're safe; reload the page to try again.", "err");
  $("saved-box").hidden = !list.length;
  $("saved").replaceChildren(
    ...list.map(({ id, title }) => {
      const open = el("button", title);
      open.type = "button";
      open.onclick = () => (popovers(), wouldLose() || openSaved(id));
      const del = el("button");
      del.append(icon("trash"));
      Object.assign(del, { type: "button", title: `Delete "${title}"` });
      del.setAttribute("aria-label", `Delete saved model ${title}`);
      del.onclick = async () => {
        if (!confirm(`Delete "${title}"? Its share link stops working too.`)) return;
        await deleteModel(id).catch((e) => status(`Couldn't delete it (${e.message})`, "err"));
        renderSaved();
      };
      return el("li").appendChild(open).parentNode.appendChild(del).parentNode;
    }),
  );
}

// Puts a stored model on screen, unless something newer than show() number n got there first.
async function present(g, n) {
  const real = g.rec.glb ? await (await import("./library.js")).savedScene(g.rec) : null;
  const { buildDetail } = await import("./realistic/generated.js");
  if (n !== shown) return false;
  markChip(null);
  if (real) show(real.scene, null, real), (built = g);
  else showBuilt(g, buildDetail);
  return true;
}

// Open a saved model: one of the user's, or anyone's through a share link (#m/<id>).
async function openSaved(id) {
  if (waitForWork()) return;
  const n = ++shown; // claims the screen now, so an older pending load can't replace this one
  opening = id;
  try {
    status("Opening the model…", "busy");
    const rec = await getModel(id); // from the server, so possibly someone else's: checked like Claude's output
    const { sanitizeDetail } = await import("./detail.js");
    let g = { rec, id };
    if (!rec.glb) {
      const data = sanitizeScene(rec.data);
      const detail = rec.detail && sanitizeDetail(rec.detail, new Set(data.parts.map((p) => p.id)));
      g = { rec: { title: rec.title, data, ...(detail && { detail }) }, id, opened: true };
    }
    if (!(await present(g, n))) return; // the user opened something else meanwhile
    history.replaceState(null, "", `#m/${id}`);
    status("");
  } catch (e) {
    console.error(e);
    if (n === shown) landIfBlank(), status(/import/i.test(e.message) ? e.message : `Couldn't open that model (${e.message})`, "err");
  } finally {
    if (opening === id) opening = null;
  }
}
// --- Accounts (sign in with Google or GitHub, or as a guest; see saved.js and worker/auth.js) ---
function showAuth(kind) {
  const up = kind === "signup";
  $("auth-title").textContent = up ? "Sign up for SHIK" : "Sign in to SHIK";
  $("auth-switch").textContent = up ? "Have an account? Sign in" : "New here? Create an account";
  $("auth-switch").href = up ? "#signin" : "#signup";
  document.querySelectorAll(".providers button span").forEach((s) => (s.textContent = `${up ? "Sign up" : "Continue"} with ${s.parentNode.dataset.provider === "google" ? "Google" : "GitHub"}`));
  shown++; // a model still loading must not replace this page
  view("auth");
  $("auth").querySelector(".providers button:not([hidden])")?.focus();
}
let returnTo = ""; // the scene to go back to after signing in
document.querySelector(".providers").onclick = async (e) => {
  const b = e.target.closest("button[data-provider]");
  if (!b) return;
  if (built && !linkOf(built))
    try {
      await keepUnsaved(built);
    } catch (err) {
      console.error(err);
      if (!confirm("This browser can't keep your unsaved model while you sign in, so you'd lose it. Sign in anyway?")) return;
    }
  sessionStorage.setItem(TOPIC, $("topic").value);
  signingIn = true;
  signIn(b.dataset.provider, returnTo);
};
async function renderAccount() {
  if (!hasBackend) return;
  const user = await me().catch(async () => ((await signedIn()) ? { name: "Account" } : null)); // server down: still signed in
  $("signin-btn").hidden = $("m-signin").hidden = !!user;
  $("account-btn").hidden = !user;
  if (!user) return;
  $("account-name").textContent = user.name;
  $("avatar").hidden = !user.avatar;
  $("initial").hidden = !!user.avatar;
  $("initial").textContent = (user.name || "A")[0].toUpperCase();
  if (user.avatar) $("avatar").src = user.avatar;
  const guest = user.provider === "guest";
  $("signout").hidden = guest || !user.provider; // there's no way back into a guest account, so it only offers Delete account
  $("account-via").textContent = guest ? "You're a guest. Your models and their share links last 30 days, and only this browser can manage them." : !user.provider ? "Couldn't load your account. Reload the page to try again." : `Signed in with ${user.provider === "google" ? "Google" : "GitHub"}. Your models are saved to this account.`;
}
$("signout").onclick = async () => {
  popovers();
  await signOut();
  status("Signed out.");
  renderAccount();
  renderSaved();
};
$("delete-account").onclick = async () => {
  if (!confirm("Delete your account and every model saved to it? Their share links stop working too. This can't be undone.")) return;
  popovers();
  try {
    await deleteAccount();
    if (built?.id && !built.opened) delete built.id, history.replaceState(null, "", location.pathname); // still on screen, but no longer saved
    showFree();
    status("Your account and its models are deleted.");
  } catch (err) {
    console.error(err);
    status(`Couldn't delete everything (${err.message}). Please try again.`, "err");
  }
  renderAccount();
  renderSaved();
};

// Built-in scenes have shareable links: #engine, #heart, ... and saved models #m/<id>.
function fromHash() {
  const key = location.hash.slice(1);
  const s = Object.hasOwn(SCENES, key) ? SCENES[key] : null; // not "#constructor" etc.
  if (s) return status(""), markChip(key), openBuiltin(key);
  if (Object.hasOwn(READY, key)) return status(""), openReady(key);
  if (key.startsWith("m/") && hasBackend) return openSaved(key.slice(2));
  if (quiz) endQuiz();
  stopAnim();
  markChip(null);
  if ((key === "signin" || key === "signup") && hasBackend) return showAuth(key);
  if (!key && built && !linkOf(built) && document.body.dataset.view === "auth") {
    view("app"); // back from the sign-in page without signing in: the unsaved model is still there
    $("models-label").textContent = scene.title;
    return;
  }
  openLanding(); // no scene in the link
}

// The landing page: a still of the engine right away, then the live model over it.
async function openLanding() {
  const n = ++shown;
  placeAsk(null);
  lastFocus = [];
  $("hero-view").classList.remove("live");
  view("landing");
  $("landing").scrollTop = 0;
  setExplode(0.8);
  try {
    const real = await loadModel("engine");
    if (n !== shown || document.body.dataset.view !== "landing") return;
    await viewer.load(real.scene, real.builders);
    if (n !== shown || document.body.dataset.view !== "landing") return;
    $("hero-view").classList.add("live");
  } catch (e) {
    console.error(e); // the still stays up
  }
}
// A link that fails to open when the page has just loaded leaves nothing on screen.
const landIfBlank = () => "link" in document.documentElement.dataset && openLanding();
// Remember the scene on screen, so signing in comes back to it.
addEventListener("hashchange", (e) => {
  const was = new URL(e.oldURL).hash;
  if (/^#(signin|signup)$/.test(location.hash) && !/^#(signin|signup)$/.test(was)) returnTo = was;
});
$("models").onclick = (e) => {
  const b = e.target.closest("button[data-scene]");
  if (b && !waitForWork() && !wouldLose()) location.hash = b.dataset.scene;
};

// Built-in scene: the hand-built version right away, then the real model in Realistic mode once it has loaded.
async function openBuiltin(key) {
  show(SCENES[key], key);
  if (mode !== "realistic" || !MODELS[key]) return;
  const n = shown;
  status("Loading the real 3D model…", "busy");
  try {
    const real = await loadModel(key);
    if (n !== shown) return;
    const on = $("run").ariaPressed === "true"; // started while this was loading
    show(real.scene, key, real);
    setRunning(on);
    status("");
  } catch (e) {
    console.error(e);
    if (n === shown) status("Couldn't load the real 3D model, so this is the hand-built one.", "err");
  }
}
// Ready-made models that load on demand.
async function openReady(key) {
  const n = ++shown;
  status("Opening the model…", "busy");
  try {
    const { data, detail, explode = 0.55 } = (await READY[key]()).default;
    if (await present({ rec: { title: data.title, data, detail }, key }, n)) setExplode(explode), status("");
  } catch (e) {
    console.error(e);
    if (n === shown) landIfBlank(), status(`Couldn't open that model (${e.message})`, "err");
  }
}
addEventListener("hashchange", fromHash);
(async () => {
  const back = hasBackend && (await finishSignIn((name, n) => confirm(`Move the ${n} model${n > 1 ? "s" : ""} saved in this browser into ${name}'s account?`)).catch((e) => (console.error(e), { error: "Sign-in didn't finish. Please try again." })));
  const kept = await takeUnsaved().catch((e) => (console.error(e), null));
  const restored = kept && (await present(kept, shown).catch((e) => (console.error(e), false)));
  if (!restored) fromHash();
  const problem = restored && !back?.error && (await signedIn()) ? await saveBuilt(kept) : "";
  if (kept?.id && built === kept) history.replaceState(null, "", `#m/${kept.id}`);
  if (back?.error || problem) status(back?.error || problem, "err");
  else if (back && (await me().catch(() => null))?.provider === "guest") status(`You're in as a guest.${kept?.id ? " Your model is saved." : $("topic").value ? " Press Build in 3D to start." : ""}`);
  else if (back) status(kept?.id ? "Signed in, and your model is saved to your account." : "Signed in. Your models are saved to your account.");
  renderAccount();
  renderSaved();
  showFree();
  if (hasBackend) {
    const on = await providers().catch((e) => {
      console.error(e);
      $("auth-none").textContent = "Couldn't reach the server. Check your connection, then reload the page.";
      return [];
    });
    document.querySelectorAll(".providers button").forEach((b) => (b.hidden = !on.includes(b.dataset.provider)));
    $("auth-none").hidden = on.length > 0;
  }
})();
