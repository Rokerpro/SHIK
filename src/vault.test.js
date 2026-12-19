import { test } from "node:test";
import assert from "node:assert/strict";
import { seal, unseal } from "./vault.js";

test("sealed secrets round-trip, hide the plain text, and fail under another key", async () => {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const other = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const secret = "sk-ant-api03-example";
  const a = await seal(key, secret);
  assert.ok(a.startsWith("v1:") && !a.includes("sk-ant"));
  assert.notEqual(a, await seal(key, secret)); // fresh IV each time
  assert.equal(await unseal(key, a), secret);
  await assert.rejects(unseal(other, a));
});
