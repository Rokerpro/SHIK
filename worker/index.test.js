import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "./index.js";

// Just enough of the R2 API for the worker.
function bucket() {
  const m = new Map();
  return {
    m,
    async put(key, v, o = {}) {
      m.set(key, { body: typeof v === "string" ? v : new Uint8Array(v), customMetadata: o.customMetadata });
    },
    async get(key) {
      const o = m.get(key);
      return o && { body: o.body, json: async () => JSON.parse(o.body) };
    },
    async delete(keys) {
      [keys].flat().forEach((k) => m.delete(k));
    },
    async list({ prefix }) {
      const objects = [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key, customMetadata: m.get(key).customMetadata }));
      return { objects, truncated: false };
    },
  };
}

const A = "a".repeat(43);
const B = "b".repeat(43);
const env = { BUCKET: bucket(), ALLOWED_ORIGINS: "https://site.test" };
const call = (method, path, { token, body, origin } = {}) =>
  worker.fetch(new Request(`https://api.test${path}`, { method, body, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(origin && { Origin: origin }) } }), env);
const form = (meta, glb) => {
  const f = new FormData();
  f.set("meta", JSON.stringify(meta));
  if (glb) f.set("glb", new Blob([glb]));
  return f;
};

test("save, list, open, share and delete a model", async () => {
  assert.equal((await call("POST", "/models", { body: form({ title: "X", data: {} }) })).status, 401);
  const res = await call("POST", "/models", { token: A, body: form({ title: " Engine ", data: { parts: [] } }) });
  assert.equal(res.status, 201);
  const { id } = await res.json();

  assert.deepEqual(await (await call("GET", "/models", { token: A })).json(), [{ id, title: "Engine" }]);
  assert.deepEqual(await (await call("GET", "/models", { token: B })).json(), []);

  const shared = await (await call("GET", `/models/${id}`)).json(); // no token: share link
  assert.equal(shared.title, "Engine");
  assert.equal(shared.owner, undefined);

  assert.equal((await call("DELETE", `/models/${id}`, { token: B })).status, 403);
  assert.equal((await call("DELETE", `/models/${id}`, { token: A })).status, 204);
  assert.equal((await call("GET", `/models/${id}`)).status, 404);
  assert.equal(env.BUCKET.m.size, 0);
});

test("model files must be glTF and come with a plan", async () => {
  const glb = new TextEncoder().encode("glTF....");
  assert.equal((await call("POST", "/models", { token: A, body: form({ title: "M", data: {} }, glb) })).status, 400); // no plan
  assert.equal((await call("POST", "/models", { token: A, body: form({ title: "M", data: {}, plan: {} }, new TextEncoder().encode("<html>")) })).status, 400);
  const { id } = await (await call("POST", "/models", { token: A, body: form({ title: "M", data: {}, plan: {} }, glb) })).json();
  assert.equal(await (await call("GET", `/models/${id}/glb`)).text(), "glTF....");
  await call("DELETE", `/models/${id}`, { token: A });
});

test("bad input and CORS", async () => {
  assert.equal((await call("POST", "/models", { token: "short", body: form({ title: "X", data: {} }) })).status, 401);
  assert.equal((await call("POST", "/models", { token: A, body: form({ title: "", data: {} }) })).status, 400);
  assert.equal((await call("GET", "/models/../x")).status, 404);
  assert.equal((await call("GET", "/models", { token: A, origin: "https://site.test" })).headers.get("Access-Control-Allow-Origin"), "https://site.test");
  assert.equal((await call("GET", "/models", { token: A, origin: "https://evil.test" })).headers.get("Access-Control-Allow-Origin"), null);
});
