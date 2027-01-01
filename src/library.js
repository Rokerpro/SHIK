// Realistic topics from a model library: search Sketchfab, let Claude pick the best model,
// download it with the user's own Sketchfab token, then let Claude label its pieces.
import { z } from "zod";
import { LoadingManager } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { askClaude, SMALL } from "./ai.js";
import { normalize, pieces, describePieces, assemble, modernMaterials } from "./model.js";

const API = "https://api.sketchfab.com/v3";
const MAX_BYTES = 25e6; // the backend can store files up to 25 MB (KV); bigger ones also load slowly on phones

// Displaying a model is fine under every Sketchfab license except "no derivatives" (we take it apart).
const usable = (m) => !m.isAgeRestricted && !/NoDeriv/i.test(m.license?.label ?? "") && (m.archives?.glb?.size ?? Infinity) <= MAX_BYTES;

async function search(q) {
  const res = await fetch(`${API}/search?type=models&downloadable=true&count=24&q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error(`Sketchfab search failed (${res.status}).`);
  return (await res.json()).results.filter(usable);
}

const thumb = (m) => {
  const imgs = [...(m.thumbnails?.images ?? [])].sort((a, b) => a.width - b.width);
  return (imgs.find((i) => i.width >= 256) ?? imgs.at(-1))?.url;
};

const Queries = z.object({ queries: z.array(z.string()) });
const Pick = z.object({ choice: z.number().int(), reason: z.string() });
const Plan = z.object({
  title: z.string(),
  summary: z.string(),
  parts: z.array(z.object({ id: z.string(), name: z.string(), description: z.string(), pieces: z.array(z.number().int()) })),
  tour: z.array(z.object({ title: z.string(), text: z.string(), focus: z.array(z.string()) })),
  omit: z.array(z.number().int()),
  showsInside: z.boolean(),
});

const PICK_SYSTEM = `You choose a 3D model for an interactive "how it works" explainer where the model is exploded into labeled parts.
Prefer, in order: models that actually show the topic; realistic over stylized or low-poly; models with separate parts or visible internals (cutaways, assemblies) over single solid shells; complete objects over fragments; one copy of the object over scenes showing it twice or more (e.g. assembled next to exploded, or color variants side by side).
Reply with the index of the best candidate, or -1 if none of them really shows the topic. Also reply -1 if the thing works by parts hidden inside a casing (phones, computers, appliances, machines) and every candidate looks like just the outside: a detailed model with its insides gets built instead.`;

const LABEL_SYSTEM = `You turn a real 3D model into an interactive "how it works" lesson. The model is already split into numbered pieces; you see each piece's name from the file, its center and size (the whole model is about 60 units across, y is up), and its material names. Names can be meaningless (like "Object_12"): then use position, size, materials and the picture.
Group the pieces into 4-25 meaningful parts a learner would care about. Every part lists the piece numbers it is made of; a piece belongs to at most one part. Leave out pieces you can't identify (they become "Other pieces").
The file may hold more than one copy of the object (e.g. an assembled and an exploded version side by side, or variants in different colors), or extras like a ground plane, stand, backdrop or text labels. Keep only the single most complete copy: list the piece numbers of every other copy and of those extras in omit (empty if there are none).
Each part: a short unique kebab-case id, a plain name, and a 1-3 sentence description of what it does and why it matters. Only name parts you are confident about; don't invent internals the model doesn't have.
showsInside: false if the thing works by parts hidden inside a casing (a phone's board, chips and battery) and this model has only the outside, so it can't teach how the thing works. True if the main inner parts are there, or if the thing has no hidden insides (a bicycle, a bridge).
title: a short title for the lesson. summary: 1-2 sentences on what the thing is and does.
tour: 4-8 steps that teach how the thing works, in a logical order. Each step has a title, 2-4 sentences for a curious beginner, and focus = the ids of the parts that step is about (empty = whole object).
Plain text only, no markdown.`;

// onStatus(doing, done) reports progress: the step now running, and its text once finished. Returns null when the library has nothing suitable (including models that are only an outer shell).
export async function libraryScene(topic, { apiKey, model, sketchfabToken, onStatus = () => {} }) {
  const ask = (o) => askClaude({ apiKey, model, ...o });
  const small = (o) => askClaude({ apiKey, model: SMALL, ...o }); // cheap model for the helper steps

  onStatus("Searching the model library", "Searched the model library");
  const { queries } = await small({
    system: "Write 1-3 short search queries (2-4 words each) to find a 3D model of the physical object at the heart of the topic on a 3D model site. Most specific first.",
    content: `Topic: ${topic}`,
    schema: Queries,
    maxTokens: 2000,
  });
  const seen = new Set();
  const found = [];
  for (const q of [...queries.slice(0, 3), topic]) {
    for (const m of await search(q)) if (!seen.has(m.uid) && seen.add(m.uid)) found.push(m);
    if (found.length >= 12) break;
  }
  const candidates = found.slice(0, 12);
  if (!candidates.length) return null;

  onStatus(`Comparing ${candidates.length} models`, `Compared ${candidates.length} models`);
  const content = [{ type: "text", text: `Topic: ${topic}\nCandidates:` }];
  candidates.forEach((m, i) => {
    content.push({ type: "text", text: `${i}: "${m.name}" by ${m.user?.username}. ${m.faceCount} faces. Tags: ${(m.tags ?? []).map((t) => t.name).slice(0, 10).join(", ")}. ${(m.description ?? "").slice(0, 200)}` });
    if (thumb(m)) content.push({ type: "image", source: { type: "url", url: thumb(m) } });
  });
  const { choice } = await small({ system: PICK_SYSTEM, content, schema: Pick, maxTokens: 4000 });
  const pick = candidates[choice];
  if (!pick) return null;

  onStatus("Downloading the best match", "Downloaded the best match");
  const dl = await fetch(`${API}/models/${pick.uid}/download`, { headers: { Authorization: `Token ${sketchfabToken}` } });
  if (dl.status === 401 || dl.status === 403) throw new Error("Sketchfab rejected that token. Check it under API key.");
  if (!dl.ok) throw new Error(`Sketchfab download failed (${dl.status}).`);
  const glb = (await dl.json()).glb;
  if (!glb?.url) return null;
  const buf = await (await fetch(glb.url)).arrayBuffer();

  onStatus("Labeling the parts", "Labeled the parts");
  const list = await load(buf);
  if (list.length < 4) return null; // a solid shell: nothing to take apart, so don't pay to label it
  const plan = await ask({
    system: LABEL_SYSTEM,
    content: [
      { type: "text", text: `Topic: ${topic}\nModel: "${pick.name}". ${(pick.description ?? "").slice(0, 400)}\nPieces:\n${describePieces(list)}` },
      ...(thumb(pick) ? [{ type: "image", source: { type: "url", url: thumb(pick) } }] : []),
    ],
    schema: Plan,
  });
  if (!plan.showsInside) return null;
  const credit = { name: pick.name, author: pick.user?.displayName || pick.user?.username, license: pick.license?.label, url: pick.viewerUrl };
  return { ...build(list, plan, credit), saved: { glb: buf, plan, credit } };
}

// Pieces come out in the same order every time for the same file, so a saved plan still matches them.
// Shared models come from strangers: a file may only use data it carries, never fetch other URLs (tracking).
const offline = new LoadingManager().setURLModifier((u) => (/^(data:|blob:)/.test(u) ? u : "data:,"));
const load = async (buf) => {
  const loader = new GLTFLoader(offline).setMeshoptDecoder(MeshoptDecoder);
  loader.register(({ json }) => (modernMaterials(json), { name: "modern-materials" }));
  const { scene } = await loader.parseAsync(buf, "");
  scene.traverse((o) => (o.userData = {})); // the loader fills this from the file, and the viewer trusts what it finds here
  return pieces(normalize(scene));
};
function build(list, plan, credit) {
  const { scene, builders } = assemble(list, plan);
  return { scene: { ...scene, credit }, builders, credit };
}

// Rebuild a saved library model ({ glb, plan, credit }) without asking Claude or Sketchfab again.
export const savedScene = async ({ glb, plan, credit }) => build(await load(glb), plan, credit);
