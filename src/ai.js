import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { SHAPES, sanitizeScene } from "./sanitize.js";

const V = z.object({ x: z.number(), y: z.number(), z: z.number() });
const Scene = z.object({
  title: z.string(),
  summary: z.string(),
  parts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string(),
      shape: z.enum(SHAPES),
      size: V,
      position: V,
      rotation: V,
      explode: V,
      color: z.string(),
      opacity: z.number(),
    }),
  ),
  tour: z.array(z.object({ title: z.string(), text: z.string(), focus: z.array(z.string()) })),
});

const SYSTEM = `You build 3D exploded-view explainer models of real objects and systems, like a great textbook illustration.
Model the topic as 8-25 parts made from simple primitives.
Coordinates: y is up, the assembled object is centered at the origin. Use centimeters at real scale when sensible; scale very tiny or huge things so the whole model is 10-100 units across.
Shapes and what size means: box = {x: width, y: height, z: depth}; cylinder and cone = {x: diameter, y: height, z: unused}, axis along y; sphere = {x: diameter}; torus = {x: ring diameter, y: tube diameter}, ring in the x-y plane. rotation is Euler degrees {x, y, z}; use it to orient parts (e.g. z: 90 lays a cylinder along x).
position is where the part sits when assembled. Put parts where they really go (inside the casing, on the board, attached to their neighbors), not floating.
explode is the offset at full explosion: move each part away along the direction it would come off during disassembly, far enough that it no longer overlaps others (usually 0.5-1.5x the model size). Outer shells move most; inner parts can move less.
Colors: realistic but distinguishable, as "#rrggbb". opacity 0.25-0.4 for outer casings or shells that would hide the inside, otherwise 1.
Each part: a short unique kebab-case id, a plain name, and a 1-3 sentence description of what it does and why it matters.
tour: 4-8 steps that teach how the thing works or is put together, in a logical order. Each step has a title, 2-4 sentences for a curious beginner, and focus = the ids of the parts that step is about (empty = whole object).
Plain text only, no markdown.`;

// One structured-output call to Claude with the user's own key. Returns the parsed object.
export async function askClaude({ apiKey, model, system, content, schema, maxTokens = 16000 }) {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true }); // BYO key: lives only in this browser
  const params = {
    model,
    max_tokens: maxTokens,
    output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: "user", content }],
  };
  if (model !== "claude-haiku-5-5") Object.assign(params, { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }); // Haiku has no server-side fallback

  let res;
  try {
    res = await client.beta.messages.parse(params);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("That API key was rejected. Check it in Settings.");
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error("This key can't use that model.");
    if (e instanceof Anthropic.RateLimitError) throw new Error("Rate limited by Anthropic. Wait a moment and retry.");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("Couldn't reach Anthropic. Check your connection.");
    if (e instanceof Anthropic.APIError) throw new Error(e.error?.error?.message || e.message);
    throw e;
  }
  if (res.stop_reason === "refusal") throw new Error("Claude declined this topic. Try rephrasing.");
  if (res.stop_reason === "max_tokens" || !res.parsed_output) throw new Error("The model ran out of room. Try a simpler topic.");
  return res.parsed_output;
}

// image: optional { type: "image", source } block, e.g. a photo of a textbook diagram to follow.
export async function generateScene(topic, { apiKey, model, image = null }) {
  const text = `Build a 3D explainer for: ${topic}${image ? "\nThe photo shows a diagram or picture of it: follow its parts, labels and layout where you can." : ""}`;
  return sanitizeScene(await askClaude({ apiKey, model, system: SYSTEM, schema: Scene, content: image ? [image, { type: "text", text }] : text }));
}

const Topic = z.object({ topic: z.string() });

// What a photo (textbook diagram, object, sketch) shows, as a short topic. "" when it shows nothing explainable.
export async function topicFromPhoto(image, { apiKey, model, hint = "" }) {
  const { topic } = await askClaude({
    apiKey,
    model,
    system: "The user photographed something they want explained in 3D: often a textbook diagram, sometimes a real object or a sketch. Name the physical object or system it shows in 2-6 words (e.g. \"human eye\", \"four-stroke engine cylinder\"). If it shows nothing that could be explained as a 3D object, reply with an empty topic.",
    content: [image, { type: "text", text: hint ? `The user adds: ${hint}` : "What does this show?" }],
    schema: Topic,
    maxTokens: 2000,
  });
  return topic.trim();
}
