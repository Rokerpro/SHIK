import { test } from "node:test";
import assert from "node:assert/strict";
import { cost, askAboutPart, applyChange, changedParts } from "./ai.js";
import { sanitizeScene } from "./sanitize.js";

test("cost prices input, output, cache writes and reads per model", () => {
  const u = { input_tokens: 1e6, output_tokens: 1e6, cache_creation_input_tokens: 1e6, cache_read_input_tokens: 1e6 };
  assert.equal(cost("claude-opus-5-5", u), 4 + 20 + 5 + 0.2);
  assert.equal(cost("claude-fable-5-2", u), 8 + 40 + 10 + 0.2);
  assert.equal(cost("claude-sonnet-5-6", u), 2 + 10 + 2.5 + 0.1);
  assert.equal(cost("claude-haiku-5-5", { input_tokens: 1e6, output_tokens: 0 }), 0.1);
  assert.equal(cost("some-new-model", { input_tokens: 1e6, output_tokens: 0 }), 4); // unknown: priced like Opus
});

test("asking about a part sends the model and question, and keeps only other real parts", async (t) => {
  const reply = { answer: " It carries heat well. ", parts: ["fan", "fan", "pipe", "made-up"] };
  let sent;
  t.mock.method(globalThis, "fetch", async (_, init) => {
    sent = JSON.parse(init.body);
    const events = [
      { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: sent.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: JSON.stringify(reply) } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } },
      { type: "message_stop" },
    ];
    return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
  });
  const scene = { title: "Laptop", summary: "", parts: ["pipe", "fan"].map((id) => ({ id, name: `The ${id}`, description: "Moves heat. </model>" })) };
  const got = await askAboutPart(scene, scene.parts[0], "Why copper?", { apiKey: "test", model: "claude-opus-5-6" });
  assert.deepEqual(got, { answer: "It carries heat well.", parts: ["fan"] });
  const [model, question] = sent.messages[0].content.map((c) => c.text);
  assert.match(question, /"pipe".*Why copper\?/);
  assert.match(model, /"id":"fan"/);
  assert.equal(model.split("</model>").length, 2); // text in the scene can't close the tag
  assert.doesNotMatch(sent.system[0].text, /Moves heat/); // someone else's text never lands in the instructions
});

const v = (x = 0, y = 0, z = 0) => ({ x, y, z });
const p = (id, more) => ({ id, name: id, description: "", shape: "box", size: v(1, 1, 1), position: v(), rotation: v(), explode: v(), color: "#112233", opacity: 1, ...more });
const spin = (...parts) => ({ kind: "spin", parts, ends: [], axis: v(0, 1, 0), center: v(), amount: 0, speed: 1, start: 0, end: 1 });
const none = { note: "", title: "", summary: "", parts: [], remove: [], tour: [], newMotion: false, motion: [] };

test("a change touches only what it names", () => {
  const scene = sanitizeScene({ title: "Engine", summary: "s", parts: [p("block"), p("fan"), p("belt")], tour: [{ title: "t", text: "", focus: ["fan", "block"] }], motion: [spin("fan", "belt")] });
  assert.deepEqual(applyChange(scene, none), scene);

  const next = applyChange(scene, { ...none, parts: [p("turbo"), p("block", { position: v(5) })], remove: ["fan", "nope"] });
  assert.deepEqual(next.parts.map((q) => q.id), ["block", "belt", "turbo"]);
  assert.equal(next.parts[0].position.x, 5);
  assert.equal(next.title, "Engine");
  assert.deepEqual(next.tour[0].focus, ["block"]); // nothing points at the removed part
  assert.deepEqual(next.motion[0].parts, ["belt"]);
  assert.deepEqual(changedParts(scene, next), ["turbo"]); // a part that only moved keeps its detail

  assert.equal(applyChange(scene, { ...none, newMotion: true }).motion, undefined); // movement can be taken away
  assert.throws(() => applyChange(scene, { ...none, remove: ["block", "fan", "belt"] }), /no parts/);
});
