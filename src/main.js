import { createViewer } from "./viewer.js";
import { sanitizeScene } from "./sanitize.js";
import { LAPTOP } from "./demo.js";

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? "", className: cls ?? "" });

let scene = null;
let step = -1; // -1 = free explore, otherwise tour step index

const viewer = createViewer($("canvas"), {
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
});

function select(part) {
  step = -1;
  renderTour();
  $("info").replaceChildren(...(part ? [el("h3", part.name), el("p", part.description)] : []));
  viewer.focus(part ? [part.id] : []);
  document.querySelectorAll("#parts button").forEach((b) => b.classList.toggle("on", b.dataset.id === part?.id));
}

function goStep(i) {
  step = i;
  renderTour();
  $("info").replaceChildren();
  document.querySelectorAll("#parts button").forEach((b) => b.classList.remove("on"));
  viewer.focus(i < 0 ? [] : scene.tour[i].focus);
}

function renderTour() {
  const t = scene.tour;
  $("tour-step").replaceChildren(...(step < 0 ? [] : [el("h3", `${step + 1}/${t.length} · ${t[step].title}`), el("p", t[step].text)]));
  $("tour-start").hidden = step >= 0 || !t.length;
  $("tour-nav").hidden = step < 0;
  $("prev").disabled = step <= 0;
  $("next").textContent = step === t.length - 1 ? "Finish" : "Next";
}

function show(data) {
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
  viewer.load(scene);
  goStep(-1);
}

$("explode").oninput = (e) => viewer.setExplode(+e.target.value);
$("tour-start").onclick = () => goStep(0);
$("prev").onclick = () => goStep(step - 1);
$("next").onclick = () => goStep(step + 1 < scene.tour.length ? step + 1 : -1);
$("exit").onclick = () => goStep(-1);
addEventListener("keydown", (e) => {
  if (step < 0 || e.target.matches("input, textarea")) return;
  if (e.key === "ArrowRight") $("next").click();
  if (e.key === "ArrowLeft" && step > 0) $("prev").click();
  if (e.key === "Escape") goStep(-1);
});

show(LAPTOP);
