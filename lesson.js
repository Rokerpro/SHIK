import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";

const Lesson = z.object({
  title: z.string(),
  summary: z.string(),
  sections: z.array(z.object({ heading: z.string(), body: z.string() })),
  key_terms: z.array(z.object({ term: z.string(), definition: z.string() })),
  quiz: z.array(
    z.object({
      question: z.string(),
      options: z.array(z.string()),
      answer_index: z.number().int(),
      explanation: z.string(),
    }),
  ),
});

const SYSTEM = `You are a patient, clear teacher. The student gives you a topic description and/or a photo (often a textbook page, worksheet or diagram).
Teach the material so a motivated beginner truly understands it: start from intuition, then build up to the precise idea, with a worked example where it helps.
If there is a photo, teach what is on it (read the text, equations and diagrams carefully); if it contains exercises, explain how to solve them step by step.
Write 3-6 sections in plain language. Use plain text only (no markdown symbols); use line breaks between paragraphs.
End with 4 multiple-choice quiz questions (exactly 4 options each) that check understanding, not memorization. answer_index is 0-based.`;

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // Claude API per-image limit

// Validates the untrusted request body; returns an error string or null.
export function validate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Invalid body.";
  const { text, image } = body;
  if (typeof text !== "string" && text != null) return "text must be a string";
  if (!text?.trim() && !image) return "Describe a topic or upload a photo.";
  if (text && text.length > 5000) return "Description is too long (max 5000 chars).";
  if (image) {
    if (typeof image !== "object") return "Bad image data.";
    if (!IMAGE_TYPES.includes(image.media_type)) return "Image must be JPEG, PNG, GIF or WebP.";
    if (typeof image.data !== "string" || !/^[A-Za-z0-9+/]+=*$/.test(image.data)) return "Bad image data.";
    if (image.data.length * 0.75 > MAX_IMAGE_BYTES) return "Image too large (max 5 MB).";
  }
  return null;
}

const client = new Anthropic();

export async function makeLesson({ text, image }) {
  const content = [];
  if (image) content.push({ type: "image", source: { type: "base64", media_type: image.media_type, data: image.data } });
  content.push({ type: "text", text: text?.trim() || "Teach me what is on this page." });

  const res = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "medium", format: betaZodOutputFormat(Lesson) },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // re-runs on a fallback model if a safety classifier declines
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });

  if (res.stop_reason === "refusal") throw new Error("The model declined this request. Try rephrasing.");
  if (res.stop_reason === "max_tokens" || !res.parsed_output) throw new Error("Lesson came back incomplete. Try a narrower topic.");
  return res.parsed_output;
}
