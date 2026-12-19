import "@fontsource-variable/space-grotesk";
import { createViewer } from "./viewer.js";
import { makeQuiz, hintOut } from "./quiz.js";
import { getSecret, setSecret } from "./vault.js";
import { sanitizeScene } from "./sanitize.js";
import { SCENES } from "./scenes/index.js";
import { REALISTIC } from "./realistic/index.js";
import { MODELS, loadModel } from "./models.js";
import { hasBackend, saveModel, getModel, deleteModel, listModels, signedIn, providers, me, signIn, signOut, finishSignIn } from "./saved.js";

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? "", className: cls ?? "" });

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
  onPick: (part) => quiz || select(part),
  onFrame: () => placeCallouts(),
};
let viewer;
try {
  viewer = createViewer($("canvas"), hooks);
} catch (e) {
  const msg = el("p", "Your browser or device can't show 3D right now (WebGL is off or unsupported). Try another browser, or turn on hardware acceleration.");
  msg.id = "nogl";
  $("canvas").replaceWith(msg);
  throw e; // nothing else on the page works without the viewer
}

// Highlight the example chip for the scene on screen (none for generated scenes).
const markChip = (key) => document.querySelectorAll("#examples button").forEach((b) => b.classList.toggle("on", b.dataset.scene === key));

function select(part) {
  step = -1;
  renderTour();
  $("info").replaceChildren(...(part ? [el("h3", part.name), el("p", part.description)] : []));
  viewer.focus((lastFocus = part ? [part.id] : []));
  document.querySelectorAll("#parts button").forEach((b) => b.classList.toggle("on", b.dataset.id === part?.id));
}

function goStep(i) {
  if (quiz) endQuiz();
  step = i;
  renderTour();
  $("info").replaceChildren();
  document.querySelectorAll("#parts button").forEach((b) => b.classList.remove("on"));
  viewer.focus((lastFocus = i < 0 ? [] : scene.tour[i].focus));
}

function renderTour() {
  const t = scene.tour;
  $("tour-step").replaceChildren(...(step < 0 ? [] : [el("h3", `${step + 1}/${t.length} · ${t[step].title}`), el("p", t[step].text)]));
  $("tour-start").hidden = step >= 0 || !t.length;
  $("tour-nav").hidden = step < 0;
  $("prev").disabled = step <= 0;
  $("next").textContent = step === t.length - 1 ? "Finish" : "Next";
}

// Realistic mode: detailed models where we have them, simple shapes (with studio lighting) elsewhere.
// A real model (from the library) has its own meshes and no simple version.
let modelBuilders = null;
let genBuilders = null; // Claude's realistic detail for a generated scene (phase 6)
let genRec = null; // { rec, id? } of the generated diagram on screen, for "Add realistic detail"
const builders = () => modelBuilders ?? (mode === "realistic" ? (REALISTIC[sceneKey] ?? genBuilders ?? {}) : null);
// Re-render the current scene (new mode or new detail), keeping the view, explode and focus.
function reload() {
  viewer.load(scene, builders(), { keepView: true });
  viewer.setExplode(+$("explode").value);
  viewer.focus(lastFocus, false);
}
function renderMode() {
  document.querySelectorAll("#mode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === mode));
  $("mode").dataset.mode = mode; // moves the sliding pill
}
$("mode").onclick = (e) => {
  const b = e.target.closest("button[data-mode]");
  if (!b || b.dataset.mode === mode || !scene) return;
  localStorage.setItem("shik.mode", (mode = b.dataset.mode));
  renderMode();
  if (MODELS[sceneKey]) return openBuiltin(sceneKey); // real model and simple scene have different parts
  reload();
};
renderMode();

// real: { builders, credit } for a real model (downloaded, or built-in in Realistic mode)
let shown = 0; // counts show() calls, so a slow model load can't replace a newer scene
function show(data, key = null, real = null) {
  shown++;
  sceneKey = key;
  modelBuilders = real?.builders ?? null;
  genBuilders = genRec = null;
  $("detail").hidden = true;
  $("mode").hidden = !!real && !key;
  const c = real?.credit;
  $("credit").hidden = !c;
  if (c) {
    // Library links come from Sketchfab's API: only ever link to https://sketchfab.com (or our own credits' sites).
    const url = URL.parse(c.url ?? "");
    const safe = url?.protocol === "https:" && (url.hostname === "sketchfab.com" || url.hostname.endsWith(".sketchfab.com") || url.hostname === "lifesciencedb.jp");
    const a = el(safe ? "a" : "span", `"${c.name}"`);
    if (safe) Object.assign(a, { href: url.href, target: "_blank", rel: "noopener noreferrer" });
    $("credit").replaceChildren("3D model: ", a, ` by ${c.author} on ${c.site ?? "Sketchfab"} (${c.license})`);
  }
  scene = sanitizeScene(data);
  if (quiz) endQuiz();
  $("landing").hidden = $("auth").hidden = true;
  $("app").hidden = false;
  $("share-pop").hidden = true;
  $("share-btn").ariaExpanded = "false";
  $("eyebrow").textContent = key ? document.querySelector(`#examples [data-scene="${key}"]`).textContent : real ? "Real 3D model" : "Generated";
  $("title").textContent = scene.title;
  $("summary").textContent = scene.summary;
  $("canvas").ariaLabel = `3D model of ${scene.title}: ${scene.summary} Parts: ${scene.parts.map((p) => p.name).join(", ")}. Drag to rotate, scroll to zoom, click a part to learn about it.`;
  $("parts").replaceChildren(
    ...scene.parts.map((p) => {
      const b = el("button", p.name);
      b.append(el("small", p.description.split(/(?<=\.)\s/)[0]));
      b.dataset.id = p.id;
      b.onclick = () => select(p);
      return el("li").appendChild(b).parentNode;
    }),
  );
  $("psearch").value = "";
  filterParts();
  viewer.load(scene, builders());
  viewer.setExplode(+$("explode").value); // browsers restore the slider on reload
  goStep(-1);
}

$("explode").oninput = (e) => viewer.setExplode(+e.target.value);
$("tour-start").onclick = () => goStep(0);
$("prev").onclick = () => goStep(step - 1);
$("next").onclick = () => goStep(step + 1 < scene.tour.length ? step + 1 : -1);
$("exit").onclick = () => goStep(-1);

// --- Labels on the 3D view: a callout for each focused part ("?" in the quiz) ---
function placeCallouts() {
  const ids = $("app").hidden ? [] : lastFocus.slice(0, 4);
  const box = $("labels");
  while (box.children.length < ids.length) box.append(Object.assign(el("div", "", "callout"), { innerHTML: "<i></i><b></b><span></span>" }));
  [...box.children].forEach((c, i) => {
    const at = i < ids.length && viewer.anchor(ids[i]);
    c.hidden = !at;
    if (!at) return;
    c.style.left = `${at.x}px`;
    c.style.top = `${at.y}px`;
    c.lastChild.textContent = quiz ? "?" : (scene.parts.find((p) => p.id === ids[i])?.name ?? "");
  });
}

// --- Part search ---
function filterParts() {
  const q = $("psearch").value.trim().toLowerCase();
  const buttons = [...document.querySelectorAll("#parts button")];
  let n = 0;
  for (const b of buttons) {
    const hit = !q || b.textContent.toLowerCase().includes(q);
    b.parentNode.hidden = !hit;
    n += hit;
  }
  $("parts").classList.toggle("rows", !!q);
  $("pcount").textContent = q ? (n ? `Showing ${n} of ${buttons.length} parts matching "${q}"` : `No parts match "${q}"`) : "";
}
$("psearch").oninput = filterParts;

// --- Explode: slider, E to toggle, Space / ▶ to play back and forth ---
let reduce = false;
let anim = null; // requestAnimationFrame id
function setExplode(t) {
  $("explode").value = t;
  viewer.setExplode(t);
}
function stopAnim() {
  cancelAnimationFrame(anim);
  anim = null;
  $("play").textContent = "▶";
  $("play").ariaPressed = "false";
}
// Move the slider to `to` over ~0.8 s, or forever back and forth when `to` is null.
function animate(to) {
  stopAnim();
  if (reduce) return to == null || setExplode(to); // no motion: jump, and no looping playback
  let t = +$("explode").value;
  let dir = to == null ? (t >= 1 ? -1 : 1) : Math.sign(to - t);
  let last = performance.now();
  if (to == null) ($("play").textContent = "❚❚"), ($("play").ariaPressed = "true");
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

// --- Share: link and image ---
$("share-btn").onclick = () => {
  const open = $("share-pop").hidden;
  $("share-pop").hidden = !open;
  $("share-btn").ariaExpanded = String(open);
  if (!open) return;
  const linkable = !!location.hash; // built-in scenes (#engine) and saved models (#m/<id>)
  $("share-link").value = linkable ? location.href : "";
  $("copy").disabled = !linkable;
  $("share-note").textContent = linkable
    ? sceneKey ? "A built-in scene: anyone can open it, no key needed." : "Includes generated scenes, so anyone can open it without a key."
    : "This scene has no link: it wasn't saved. Use Image to share a picture instead.";
  if (linkable) $("share-link").select();
};
$("copy").onclick = async () => {
  await navigator.clipboard.writeText($("share-link").value).then(
    () => ($("copy").textContent = "Copied"),
    () => $("share-link").select(), // clipboard blocked: leave it selected for Ctrl+C
  );
  setTimeout(() => ($("copy").textContent = "Copy"), 1500);
};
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
  renderTour();
  quiz = { qs, i: 0, score: 0, answered: 0 };
  $("explore").hidden = true;
  $("quiz").hidden = false;
  $("quiz-btn").ariaPressed = "true";
  renderQuestion();
}
function endQuiz() {
  quiz = null;
  $("explore").hidden = false;
  $("quiz").hidden = true;
  $("quiz-btn").ariaPressed = "false";
  viewer.focus((lastFocus = []));
}
function renderQuestion() {
  const { qs, i } = quiz;
  const q = qs[i];
  const what = q.part.description.split(/(?<=\.)\s/)[0].replace(/\.$/, "");
  $("q-count").textContent = `${i + 1} of ${qs.length}`;
  $("q-bar").style.width = `${((i + 1) / qs.length) * 100}%`;
  $("q-text").textContent = `Which part is this? It ${what[0].toLowerCase()}${what.slice(1)}.`;
  $("q-opts").replaceChildren(
    ...q.options.map((p, k) => {
      const b = el("button");
      b.type = "button";
      b.append(el("kbd", "ABCD"[k]), p.name);
      b.onclick = () => answer(p);
      return el("li").appendChild(b).parentNode;
    }),
  );
  $("q-feedback").hidden = true;
  $("q-hint").disabled = false;
  $("q-next").textContent = i + 1 < qs.length ? "Next →" : "Finish";
  $("q-next").disabled = true;
  $("q-score").textContent = `Score ${quiz.score} / ${quiz.answered}`;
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
  $("q-feedback").textContent = right ? `Correct! ${q.part.description}` : `Not quite: it's the ${q.part.name}. ${q.part.description}`;
  $("q-feedback").hidden = false;
  $("q-hint").disabled = true;
  $("q-next").disabled = false;
  $("q-score").textContent = `Score ${quiz.score} / ${quiz.answered}`;
  $("q-next").focus();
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
$("quiz-btn").onclick = () => (quiz ? endQuiz() : startQuiz());

// --- Theme and reduced motion (saved in this browser; "auto" follows the device) ---
const darkQuery = matchMedia("(prefers-color-scheme: light)");
function applyTheme(t = localStorage.getItem("shik.theme") ?? "auto") {
  const light = t === "auto" ? darkQuery.matches : t === "light";
  document.documentElement.dataset.theme = light ? "light" : "dark";
  $("theme-btn").textContent = light ? "☀" : "☾";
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
}
motionQuery.onchange = applyMotion;
$("reduce").onchange = (e) => (localStorage.setItem("shik.reduce", e.target.checked ? "1" : "0"), applyMotion());
applyMotion();

$("help-link").onclick = (e) => (e.preventDefault(), $("help").showModal());

// --- Keyboard shortcuts (press ? for the list) ---
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
  if (e.target.matches?.("input:not([type=range]), textarea, select")) {
    if (e.key === "Escape") e.target.blur();
    return;
  }
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === "?") return $("help").showModal();
  if (k === "d") return $("theme-btn").click();
  if (!scene || $("app").hidden) return;
  if (quiz) {
    const n = "abcd1234".indexOf(k) % 4;
    if (k.length === 1 && n >= 0 && !e.repeat) return $("q-opts").querySelectorAll("button")[n]?.click();
    if (k === "Enter" && !$("q-next").disabled && e.target === document.body) return $("q-next").click();
    if (k === "Escape") return endQuiz();
  }
  const act = {
    ArrowRight: () => step >= 0 && $("next").click(),
    ArrowLeft: () => step > 0 && $("prev").click(),
    Escape: () => (step >= 0 ? goStep(-1) : ($("share-pop").hidden = true)),
    " ": () => $("play").click(),
    e: () => animate(+$("explode").value > 0.5 ? 0 : 1),
    t: () => scene.tour.length && goStep(0),
    q: () => quiz || startQuiz(),
    "/": () => (quiz || $("psearch").focus()),
    m: () => !$("mode").hidden && document.querySelector(`#mode [data-mode="${mode === "simple" ? "realistic" : "simple"}"]`).click(),
  }[k];
  if (!act || (k === " " && e.target.matches("button, a"))) return; // Space on a focused button presses it
  e.preventDefault();
  act();
});

// --- Bring your own key + generate (phase 2) ---
const KEY = "shik.apiKey";
const MODEL = "shik.model";
const SKETCHFAB = "shik.sketchfab";

function status(msg, kind = "") {
  $("status").textContent = msg;
  $("status").className = kind;
}

async function openSettings() {
  [$("key").value, $("sftoken").value] = await Promise.all([getSecret(KEY), getSecret(SKETCHFAB)]).then((v) => v.map((s) => s ?? ""), () => ["", ""]);
  $("model").value = localStorage.getItem(MODEL) ?? "claude-opus-5-5";
  $("save").textContent = $("topic").value.trim() || photo ? "Save & build" : "Save";
  $("settings").showModal();
}
$("settings-btn").onclick = openSettings;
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
  const build = $("key").value.trim() && $("save").textContent !== "Save";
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
// Phase 5: a photo (e.g. a textbook diagram), shrunk in the browser so it uploads fast and fits the API's limits.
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
  if ((!topic && !photo) || busy) return;
  const apiKey = await getSecret(KEY).catch(() => null);
  if (!apiKey) return status("Add your Anthropic API key first.", "err"), openSettings();
  busy = $("go").disabled = true;
  status(photo ? "Reading your photo…" : `Building "${topic}"… this takes 30–90 seconds`, "busy");
  try {
    const model = localStorage.getItem(MODEL) ?? "claude-opus-5-5";
    const ai = await import("./ai.js"); // SDK loads only when needed
    ai.spend.usd = 0;
    const image = photo;
    if (image) {
      const seen = await ai.topicFromPhoto(image, { apiKey, hint: topic });
      if (!seen) throw new Error("Couldn't tell what this photo shows. Try a clearer photo, or type the topic.");
      topic = seen;
      status(`Building "${topic}" from your photo… this takes 30–90 seconds`, "busy");
    }
    const sketchfabToken = await getSecret(SKETCHFAB).catch(() => null);
    let real = null;
    if (sketchfabToken) {
      const { libraryScene } = await import("./library.js"); // SDK and loaders load only when needed
      real = await libraryScene(topic, { apiKey, model, sketchfabToken, onStatus: (s) => status(s, "busy") });
      if (!real) status("No good real model found, so building a simple diagram instead…", "busy");
    }
    const data = real ? real.scene : await ai.generateScene(topic, { apiKey, model, image });
    history.replaceState(null, "", location.pathname); // generated scenes have no link
    markChip(null);
    show(data, null, real);
    if (image) (photo = null), ($("photo").value = ""), $("photo-btn").classList.remove("on");
    let note = real || sketchfabToken ? "" : "Tip: add a free Sketchfab token in API key settings to get real 3D models instead of diagrams.";
    const rec = { title: scene.title, data: scene, ...real?.saved };
    if (!real) (genRec = { rec }), ($("detail").hidden = false); // realistic detail is a second, paid step: only on request
    if (hasBackend && !(await signedIn())) note = "Sign in to save this model and get a share link.";
    else if (hasBackend)
      try {
        const id = await saveModel(rec);
        if (genRec?.rec === rec) genRec.id = id;
        history.replaceState(null, "", `#m/${id}`); // the share link
        renderSaved();
      } catch (err) {
        console.error(err);
        note ||= `Couldn't save this model (${err.message})`;
      }
    status(`${costNote(ai.spend.usd)} ${note}`, note.startsWith("Couldn't") ? "err" : "");
  } catch (err) {
    console.error(err);
    status(err.message, "err");
  } finally {
    busy = $("go").disabled = false;
  }
};

const costNote = (usd) => `Cost about ${usd < 0.01 ? "under $0.01" : `$${usd.toFixed(2)}`} on your key.`;

// Phase 6 on request: Claude swaps each simple shape of the diagram on screen for realistic detail.
$("detail").onclick = async () => {
  if (busy || !genRec) return;
  const apiKey = await getSecret(KEY).catch(() => null);
  if (!apiKey) return status("Add your Anthropic API key first.", "err"), openSettings();
  const g = genRec;
  const n = shown;
  busy = $("go").disabled = $("detail").disabled = true;
  status("Adding realistic detail… about a minute", "busy");
  try {
    const [ai, { buildDetail }] = await Promise.all([import("./ai.js"), import("./realistic/generated.js")]);
    ai.spend.usd = 0;
    g.rec.detail = await ai.generateDetail(g.rec.data, { apiKey, model: localStorage.getItem(MODEL) ?? "claude-opus-5-5" });
    let note = "";
    if (n === shown) {
      genBuilders = buildDetail(g.rec.detail);
      $("detail").hidden = true;
      if (mode !== "realistic") localStorage.setItem("shik.mode", (mode = "realistic")), renderMode();
      reload();
    }
    if (hasBackend && (await signedIn()))
      try {
        // shortcut: the server has no update, so save a new copy and drop the old one (its link changes)
        const old = g.id;
        g.id = await saveModel(g.rec);
        if (old) deleteModel(old).catch(console.error);
        if (n === shown) history.replaceState(null, "", `#m/${g.id}`);
        renderSaved();
      } catch (err) {
        console.error(err);
        note = `Couldn't save the detail (${err.message})`;
      }
    status(`${costNote(ai.spend.usd)} ${note}`, note ? "err" : "");
  } catch (err) {
    console.error(err);
    if (n === shown) status(`Couldn't add realistic detail (${err.message}).`, "err");
  } finally {
    busy = $("go").disabled = $("detail").disabled = false;
  }
};

$("examples").onclick = (e) => {
  const b = e.target.closest("button[data-scene]");
  if (b && !busy) location.hash = b.dataset.scene;
};

// The user's saved models (on our server, see saved.js): a chip to reopen each one, × to delete it.
async function renderSaved() {
  if (!hasBackend) return;
  const list = await listModels().catch((e) => (console.error(e), [])); // server down: just show nothing
  $("saved").replaceChildren(
    ...(list.length ? ["Saved:"] : []),
    ...list.map(({ id, title }) => {
      const open = el("button", title);
      open.type = "button";
      open.onclick = () => openSaved(id);
      const del = el("button", "×", "del");
      Object.assign(del, { type: "button", title: `Delete "${title}"` });
      del.setAttribute("aria-label", `Delete saved model ${title}`);
      del.onclick = async () => {
        if (!confirm(`Delete "${title}"? Its share link stops working too.`)) return;
        await deleteModel(id).catch((e) => status(`Couldn't delete it (${e.message})`, "err"));
        renderSaved();
      };
      return el("span", "", "chip").appendChild(open).parentNode.appendChild(del).parentNode;
    }),
  );
}

// Open a saved model: one of the user's, or anyone's through a share link (#m/<id>).
async function openSaved(id) {
  if (busy) return;
  const n = ++shown; // claims the screen now, so an older pending load can't replace this one
  try {
    status("Opening the model…", "busy");
    const rec = await getModel(id); // from the server, so possibly someone else's: checked like Claude's output
    const real = rec.glb ? await (await import("./library.js")).savedScene(rec) : null;
    const [{ buildDetail }, { sanitizeDetail }] = await Promise.all([import("./realistic/generated.js"), import("./detail.js")]);
    if (n !== shown) return; // the user opened something else meanwhile
    history.replaceState(null, "", `#m/${id}`);
    markChip(null);
    show(real?.scene ?? rec.data, null, real);
    if (!real && rec.detail) (genBuilders = buildDetail(sanitizeDetail(rec.detail, new Set(scene.parts.map((p) => p.id))))), reload();
    status("");
  } catch (e) {
    console.error(e);
    if (n === shown) status(`Couldn't open that model (${e.message})`, "err");
  }
}
// --- Accounts (sign in with Google or GitHub; see saved.js and worker/auth.js) ---
function showAuth(kind) {
  const up = kind === "signup";
  $("auth-eyebrow").textContent = up ? "Create your account" : "Welcome back";
  $("auth-title").textContent = up ? "Sign up for SHIK" : "Sign in to SHIK";
  const other = el("a", up ? "Sign in" : "Create an account");
  other.href = up ? "#signin" : "#signup";
  $("auth-switch").replaceChildren(up ? "Already have an account? " : "New to SHIK? ", other);
  document.querySelectorAll(".providers button span").forEach((s) => (s.textContent = `${up ? "Sign up" : "Continue"} with ${s.parentNode.dataset.provider === "google" ? "Google" : "GitHub"}`));
  $("app").hidden = $("landing").hidden = true;
  $("auth").hidden = false;
  $("auth").querySelector(".providers button:not([hidden])")?.focus();
}
let returnTo = ""; // the scene to go back to after signing in
document.querySelector(".providers").onclick = (e) => {
  const b = e.target.closest("button[data-provider]");
  if (b) signIn(b.dataset.provider, returnTo);
};
async function renderAccount() {
  if (!hasBackend) return;
  const user = await me().catch(() => null);
  $("signin-btn").hidden = !!user;
  $("account-btn").hidden = !user;
  $("account-pop").hidden = true;
  if (!user) return;
  $("account-name").textContent = user.name;
  $("avatar").hidden = !user.avatar;
  if (user.avatar) $("avatar").src = user.avatar;
  $("account-via").textContent = `Signed in with ${user.provider === "google" ? "Google" : "GitHub"}. Your models are saved to this account.`;
}
$("account-btn").onclick = () => {
  const open = $("account-pop").hidden;
  $("account-pop").hidden = !open;
  $("account-btn").ariaExpanded = String(open);
};
$("signout").onclick = async () => {
  await signOut();
  status("Signed out.");
  renderAccount();
  renderSaved();
};

// Built-in scenes have shareable links: #engine, #heart, ... and saved models #m/<id>.
function fromHash() {
  const key = location.hash.slice(1);
  const s = Object.hasOwn(SCENES, key) ? SCENES[key] : null; // not "#constructor" etc.
  if (s) return status(""), markChip(key), openBuiltin(key);
  if (key.startsWith("m/") && hasBackend) return openSaved(key.slice(2));
  if (quiz) endQuiz();
  stopAnim();
  markChip(null);
  if ((key === "signin" || key === "signup") && hasBackend) return showAuth(key);
  // No scene in the link: the landing page.
  $("app").hidden = $("auth").hidden = true;
  $("landing").hidden = false;
}
// Remember the scene on screen, so signing in comes back to it.
addEventListener("hashchange", (e) => {
  const was = new URL(e.oldURL).hash;
  if (/^#(signin|signup)$/.test(location.hash) && !/^#(signin|signup)$/.test(was)) returnTo = was;
});
$("cards").onclick = (e) => {
  const b = e.target.closest("button[data-scene]");
  if (b && !busy) location.hash = b.dataset.scene;
};

// Built-in scene: the hand-built version right away, then the real model in Realistic mode once it has loaded.
async function openBuiltin(key) {
  show(SCENES[key], key);
  if (mode !== "realistic" || !MODELS[key]) return;
  const n = shown;
  status("Loading the real 3D model…", "busy");
  try {
    const real = await loadModel(key);
    if (n === shown) show(real.scene, key, real), status("");
  } catch (e) {
    console.error(e);
    if (n === shown) status("Couldn't load the real 3D model, so this is the hand-built one.", "err");
  }
}
addEventListener("hashchange", fromHash);
(async () => {
  const back = hasBackend && (await finishSignIn((name, n) => confirm(`Move the ${n} model${n > 1 ? "s" : ""} saved in this browser into ${name}'s account?`)));
  fromHash();
  if (back?.error) status(back.error, "err");
  else if (back) status("Signed in. Your models are saved to your account.");
  renderAccount();
  renderSaved();
  if (hasBackend) {
    const on = await providers().catch(() => []);
    document.querySelectorAll(".providers button").forEach((b) => (b.hidden = !on.includes(b.dataset.provider)));
    $("auth-none").hidden = on.length > 0;
  }
})();
