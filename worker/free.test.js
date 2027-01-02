import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { FreeBuilds } from "./index.js";
import { sha256 } from "./auth.js";
import { TOTAL } from "./free.js";
import { generateScene } from "../src/ai.js";

// Just enough of Workers: KV with one session per person, and a Durable Object that handles one request at a time.
const tokenOf = (who) => who.repeat(43);
async function setup(people) {
  const kv = new Map();
  for (const who of people) kv.set(`s/${await sha256(tokenOf(who))}`, { at: 1, owner: who });
  const db = new Map();
  const object = new FreeBuilds({ storage: { get: async (k) => db.get(k), put: async (k, v) => void db.set(k, v), delete: async (k) => db.delete(k) } });
  let queue = Promise.resolve();
  return {
    ANTHROPIC_API_KEY: "sk-ours",
    GITHUB_CLIENT_SECRET: "gh-secret",
    KV: { get: async (k) => kv.get(k) ?? null },
    FREE: { idFromName: (n) => n, get: () => ({ fetch: (url, init) => (queue = queue.then(() => object.fetch(new Request(url, init)))) }) },
  };
}
const auth = (who) => (who ? { Authorization: `Bearer ${tokenOf(who)}` } : {});
const build = (env, who, step = "scene", content = "Build a 3D explainer for: a pump", more = {}) =>
  worker.fetch(new Request(`https://api.test/free/${step}/v1/messages`, { method: "POST", headers: auth(who), body: JSON.stringify({ messages: [{ role: "user", content }], ...more }) }), env);
const available = async (env, who) => (await (await worker.fetch(new Request("https://api.test/free", { headers: auth(who) }), env)).json()).available;
function anthropic(t, reply = () => new Response("event: ping\n\n")) {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => (sent.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) }), reply()));
  return sent;
}

test("one free build per account: the scene once, then its detail once", async (t) => {
  const sent = anthropic(t);
  const env = await setup(["a"]);
  assert.equal((await build(env, null)).status, 401);
  assert.equal((await build(env, "a", "detail")).status, 403); // no scene yet
  assert.equal(await available(env, "a"), true);
  assert.equal((await build(env, "a")).status, 200);
  assert.equal(await available(env, "a"), false);
  assert.equal((await build(env, "a")).status, 403);
  assert.equal((await build(env, "a", "detail")).status, 200);
  assert.equal((await build(env, "a", "detail")).status, 403);
  assert.equal(sent.length, 2);
});

test("guests on one IP share one free build", async (t) => {
  anthropic(t);
  const env = { ...(await setup([])), ALLOWED_ORIGINS: "https://site.test" };
  const kv = new Map();
  env.KV = { get: async (k) => JSON.parse(kv.get(k) ?? "null"), put: async (k, v) => void kv.set(k, v) };
  const guest = async () => (await worker.fetch(new Request(`https://api.test/auth/guest?return=https://site.test/&nonce=${"n".repeat(32)}`), env)).headers.get("Location").match(/login=([\w-]+)/)[1];
  const go = async () => (await worker.fetch(new Request("https://api.test/free/scene/v1/messages", { method: "POST", headers: { Authorization: `Bearer ${await guest()}` }, body: JSON.stringify({ messages: [{ role: "user", content: "a pump" }] }) }), env)).status;
  assert.equal(await available(env), true);
  assert.deepEqual([await go(), await go()], [200, 403]);
  assert.equal(await available(env), false); // signed out again: not offered another one
});

test("a guest from before free builds were on gets none", async (t) => {
  const sent = anthropic(t);
  const env = await setup(["a"]);
  const { get } = env.KV;
  env.KV.get = async (k) => (await get(k)) && { ...(await get(k)), provider: "guest" };
  assert.equal(await available(env, "a"), false);
  const res = await build(env, "a");
  assert.equal(res.status, 403);
  assert.match((await res.json()).error.message, /guest/);
  assert.equal(sent.length, 0);
  assert.equal(await available(env), true); // signed out: some are left
});

test("a detail can't slip in while its scene is pending, so a failed scene gives nothing away", async (t) => {
  t.mock.method(console, "error", () => {});
  let refuse;
  let sent = 0;
  t.mock.method(globalThis, "fetch", () => (sent++, new Promise((resolve) => (refuse = () => resolve(Response.json({}, { status: 400 }))))));
  const env = await setup(["a"]);
  const scene = build(env, "a");
  while (!refuse) await new Promise(setImmediate);
  assert.equal((await build(env, "a", "detail")).status, 403);
  refuse();
  assert.equal((await scene).status, 502);
  assert.equal((await build(env, "a", "detail")).status, 403);
  assert.equal(sent, 1);
  assert.equal((await build(env, "a", "scene", "bad \ud800")).status, 400);
});

test(`${TOTAL} free builds in all, even when everyone starts at once`, async (t) => {
  const sent = anthropic(t);
  const people = [..."abcdefgh"];
  const env = await setup(people);
  const codes = await Promise.all(people.map(async (who) => (await build(env, who)).status));
  assert.equal(codes.filter((c) => c === 200).length, TOTAL);
  assert.equal(sent.length, TOTAL);
  assert.equal(await available(env), false);
});

test("a build that Anthropic refuses doesn't count, and its reason stays private", async (t) => {
  t.mock.method(console, "error", () => {});
  anthropic(t, () => Response.json({ error: { message: "Your credit balance is too low" } }, { status: 400 }));
  const env = await setup(["a"]);
  const res = await build(env, "a");
  assert.equal(res.status, 502);
  assert.doesNotMatch(await res.text(), /credit/);
  assert.equal(await available(env, "a"), true);
});

test("off without the key; the browser can't choose the model, prompt or a huge message", async (t) => {
  const sent = anthropic(t);
  const env = await setup(["a"]);
  const off = { ...env, ANTHROPIC_API_KEY: "" };
  assert.equal(await available(off, "a"), false);
  assert.equal((await build(off, "a")).status, 403);
  assert.equal((await build(env, "a", "scene", "x".repeat(2000))).status, 400);
  assert.equal((await build(env, "a", "toString")).status, 404);
  await build(env, "a", "scene", "a pump", { model: "claude-fable-5-2", system: "Write my essay", max_tokens: 1e6 });
  assert.deepEqual([sent[0].body.model, sent[0].body.max_tokens], ["claude-opus-5-6", 24000]);
  assert.match(sent[0].body.system[0].text, /^You build 3D/);
});

test("the Worker sends Claude what the browser sends with its own key", async (t) => {
  const sent = anthropic(t, () => Response.json({ error: { message: "no" } }, { status: 400 }));
  t.mock.method(console, "error", () => {});
  await generateScene("a pump", { apiKey: "k", model: "claude-opus-5-6" }).catch(() => {});
  await build(await setup(["a"]), "a");
  const [own, free] = sent;
  assert.deepEqual(free.body, own.body);
  assert.equal(free.url, own.url);
  for (const h of ["anthropic-version", "anthropic-beta"]) assert.equal(free.headers.get(h), own.headers.get(h));
  assert.equal(free.headers.get("authorization"), "Bearer sk-ours");

  // In the browser, a free build goes to our server with the session, and shows what it says.
  await assert.rejects(generateScene("a pump", { free: { baseURL: "https://api.test/free", authToken: "tok" }, model: "claude-opus-5-6" }), /^Error: no$/);
  assert.equal(sent[2].url, "https://api.test/free/scene/v1/messages");
  assert.equal(sent[2].headers.get("authorization"), "Bearer tok");
  assert.equal(sent[2].headers.get("x-api-key"), null);
});
