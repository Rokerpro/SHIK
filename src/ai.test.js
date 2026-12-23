import { test } from "node:test";
import assert from "node:assert/strict";
import { cost } from "./ai.js";

test("cost prices input, output, cache writes and reads per model", () => {
  const u = { input_tokens: 1e6, output_tokens: 1e6, cache_creation_input_tokens: 1e6, cache_read_input_tokens: 1e6 };
  assert.equal(cost("claude-opus-5-5", u), 4 + 20 + 5 + 0.2);
  assert.equal(cost("claude-fable-5-2", u), 8 + 40 + 10 + 0.2);
  assert.equal(cost("claude-sonnet-5-6", u), 2 + 10 + 2.5 + 0.1);
  assert.equal(cost("claude-haiku-5-5", { input_tokens: 1e6, output_tokens: 0 }), 0.1);
  assert.equal(cost("some-new-model", { input_tokens: 1e6, output_tokens: 0 }), 4); // unknown: priced like Opus
});
