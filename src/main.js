import { createViewer } from "./viewer.js";
import { sanitizeScene } from "./sanitize.js";
import { SCENES } from "./scenes/index.js";
import { REALISTIC } from "./realistic/index.js";
import { MODELS, loadModel } from "./models.js";
import { hasBackend, saveModel, getModel, deleteModel, listModels, syncCode, setSyncCode } from "./saved.js";

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? "", className: cls ?? "" });

let scene = null;
let sceneKey = null; // built-in scene key, null for generated scenes
let step = -1; // -1 = free explore, otherwise tour step index
let lastFocus = [];
let mode = localStorage.getItem("shik.mode") ?? "realistic";

const hooks = {
  onHover(part, e) {
    const tip = $("tip");
    tip.hidden = !part;
    if (part) {
      tip.textContent = part.name;
      Object.assign(tip.style, { left: `${e.offsetX + 14}px`, top: `${e.offsetY + 14}px` });
    }
    $("canvas").style.cursor = part ? "pointer" : "grab";
  },
  onPick: (part) => select(part),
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
  $("title").textContent = scene.title;
  $("summary").textContent = scene.summary;
  $("parts").replaceChildren(
    ...scene.parts.map((p) => {
      const b = el("button", p.name);
      b.dataset.id = p.id;
      b.onclick = () => select(p);
      return el("li").appendChild(b).parentNode;
    }),
  );
  viewer.load(scene, builders());
  viewer.setExplode(+$("explode").value); // browsers restore the slider on reload
  goStep(-1);
}

$("explode").oninput = (e) => viewer.setExplode(+e.target.value);
$("tour-start").onclick = () => goStep(0);
$("prev").onclick = () => goStep(step - 1);
$("next").onclick = () => goStep(step + 1 < scene.tour.length ? step + 1 : -1);
$("exit").onclick = () => goStep(-1);
addEventListener("keydown", (e) => {
  if (step < 0 || e.target.matches?.("input, textarea")) return;
  if (e.key === "ArrowRight") $("next").click();
  if (e.key === "ArrowLeft" && step > 0) $("prev").click();
  if (e.key === "Escape") goStep(-1);
});

// --- Bring your own key + generate (phase 2) ---
const KEY = "shik.apiKey";
const MODEL = "shik.model";
const SKETCHFAB = "shik.sketchfab";

function status(msg, kind = "") {
  $("status").textContent = msg;
  $("status").className = kind;
}

function openSettings() {
  $("sftoken").value = localStorage.getItem(SKETCHFAB) ?? "";
  $("key").value = localStorage.getItem(KEY) ?? "";
  $("model").value = localStorage.getItem(MODEL) ?? "claude-opus-5-5";
  $("sync-box").hidden = !hasBackend;
  if (hasBackend) $("sync").value = syncCode();
  $("settings").showModal();
}
$("settings-btn").onclick = openSettings;
$("cancel").onclick = () => $("settings").close();
$("save").onclick = () => {
  localStorage.setItem(SKETCHFAB, $("sftoken").value.trim());
  localStorage.setItem(KEY, $("key").value.trim());
  localStorage.setItem(MODEL, $("model").value);
  status("Key saved.");
  const code = $("sync").value.trim();
  if (!hasBackend || code === syncCode()) return;
  if (!setSyncCode(code)) return status("That sync code isn't valid: copy the whole code from your other device.", "err");
  status("Sync code saved: showing that code's models.");
  renderSaved();
};
$("forget").onclick = () => {
  localStorage.removeItem(SKETCHFAB);
  $("sftoken").value = "";
  localStorage.removeItem(KEY);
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
  const apiKey = localStorage.getItem(KEY);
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
    const sketchfabToken = localStorage.getItem(SKETCHFAB);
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
    let note = real || sketchfabToken ? "" : "Tip: add a free Sketchfab token in ⚙ Key to get real 3D models instead of diagrams.";
    const rec = { title: scene.title, data: scene, ...real?.saved };
    if (!real) (genRec = { rec }), ($("detail").hidden = false); // realistic detail is a second, paid step: only on request
    if (hasBackend)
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
  const apiKey = localStorage.getItem(KEY);
  if (busy || !genRec) return;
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
    if (hasBackend)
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
renderSaved();

// Built-in scenes have shareable links: #engine, #heart, ... and saved models #m/<id>.
function fromHash() {
  const key = location.hash.slice(1);
  const s = Object.hasOwn(SCENES, key) ? SCENES[key] : null; // not "#constructor" etc.
  if (s || !scene) status(""), markChip(s ? key : "laptop"), openBuiltin(s ? key : "laptop");
  if (key.startsWith("m/") && hasBackend) openSaved(key.slice(2));
}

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
fromHash();
