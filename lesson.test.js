import { test } from "node:test";
import assert from "node:assert/strict";

process.env.ANTHROPIC_API_KEY ||= "test"; // client is constructed at import; no request is made
const { validate } = await import("./lesson.js");

test("validate input at the trust boundary", () => {
  assert.equal(validate({ text: "photosynthesis" }), null);
  assert.equal(validate({ image: { media_type: "image/jpeg", data: "QUJD" } }), null);
  assert.match(validate({}), /Describe/);
  assert.match(validate(null), /Invalid/);
  assert.match(validate([]), /Invalid/);
  assert.match(validate({ text: "x", image: "str" }), /Bad image/);
  assert.match(validate({ text: "   " }), /Describe/);
  assert.match(validate({ text: 5 }), /string/);
  assert.match(validate({ text: "x".repeat(5001) }), /too long/);
  assert.match(validate({ image: { media_type: "image/svg+xml", data: "QUJD" } }), /JPEG/);
  assert.match(validate({ image: { media_type: "image/png", data: "not base64!" } }), /Bad image/);
  assert.match(validate({ image: { media_type: "image/png", data: "A".repeat(7_000_000) } }), /too large/);
});
