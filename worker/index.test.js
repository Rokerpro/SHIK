import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "./index.js";
import { sha256 } from "./auth.js";

// Just enough of the KV API for the worker.
function kv() {
  const m = new Map();
  return {
    m,
    async put(key, v, opts) {
      this.ttl = opts?.expirationTtl;
      m.set(key, typeof v === "string" ? v : new Uint8Array(v).slice().buffer);
    },
    async get(key, type) {
      const v = m.get(key);
      return v === undefined ? null : type === "json" ? JSON.parse(v) : v;
    },
    async delete(key) {
      m.delete(key);
    },
  };
}

// A and B are signed-in session tokens.
const A = "a".repeat(43);
const B = "b".repeat(43);
const env = { KV: kv(), ALLOWED_ORIGINS: "https://site.test", GITHUB_CLIENT_ID: "gh-id", GITHUB_CLIENT_SECRET: "gh-secret" };
for (const [t, owner] of [[A, "ownerA"], [B, "ownerB"]]) await env.KV.put(`s/${await sha256(t)}`, JSON.stringify({ owner, name: t[0], provider: "github" }));
const call = (method, path, { token, body, origin, headers } = {}) =>
  worker.fetch(new Request(`https://api.test${path}`, { method, body, redirect: "manual", headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(origin && { Origin: origin }), ...headers } }), env);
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
  assert.deepEqual([...env.KV.m.keys()].filter((k) => k.startsWith("m/")), []);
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

test("GitHub sign-in: state, safe return address, session", async () => {
  assert.deepEqual(await (await call("GET", "/auth/providers")).json(), ["github"]);
  const N = "n".repeat(32);
  assert.equal((await call("GET", `/auth/github?return=https://evil.test/&nonce=${N}`)).status, 400);
  assert.equal((await call("GET", "/auth/github?return=https://site.test/")).status, 400); // no nonce
  assert.equal((await call("GET", `/auth/google?return=https://site.test/&nonce=${N}`)).status, 503); // no secrets set

  const start = await call("GET", `/auth/github?return=https://site.test/SHIK/?x=1&nonce=${N}`);
  assert.equal(start.status, 302);
  assert.match(start.headers.get("Set-Cookie"), /^shik_oauth=[\w-]{43}; Path=\/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600$/);
  const to = new URL(start.headers.get("Location"));
  assert.equal(to.origin + to.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(to.searchParams.get("redirect_uri"), "https://api.test/auth/github/callback");
  const state = to.searchParams.get("state");
  assert.equal(env.KV.ttl, 600);

  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url.includes("access_token")) {
      assert.equal(new URLSearchParams(init.body).get("client_secret"), "gh-secret");
      return Response.json({ access_token: "gho_x" });
    }
    return Response.json({ id: 42, login: "octo", name: "", avatar_url: "javascript:alert(1)" });
  };
  try {
    const cookie = { Cookie: `other=1; shik_oauth=${state}` };
    assert.equal((await call("GET", "/auth/github/callback?code=c&state=wrong", { headers: cookie })).status, 400);
    // Login CSRF: the right state from a browser that didn't start the sign-in is refused.
    assert.equal((await call("GET", `/auth/github/callback?code=c&state=${state}`)).status, 400);
    const back = await call("GET", `/auth/github/callback?code=c&state=${state}`, { headers: cookie });
    const loc = back.headers.get("Location");
    assert.match(loc, new RegExp(`^https://site\\.test/SHIK/#login=[\\w-]{43}&n=${N}$`)); // query dropped, token in the fragment
    assert.match(back.headers.get("Set-Cookie"), /Max-Age=0/);
    assert.equal((await call("GET", `/auth/github/callback?code=c&state=${state}`, { headers: cookie })).status, 400); // state is single-use
    const token = loc.match(/login=([\w-]+)/)[1];
    assert.deepEqual(await (await call("GET", "/auth/me", { token })).json(), { name: "octo", avatar: null, provider: "github" });
    assert.equal((await call("POST", "/auth/logout", { token })).status, 204);
    assert.equal((await call("GET", "/auth/me", { token })).status, 401);
  } finally {
    globalThis.fetch = real;
  }
});

test("claiming an old sync code moves its models into the account", async () => {
  const code = "c".repeat(43);
  const old = await sha256(code);
  await env.KV.put("m/00000000-0000-0000-0000-000000000001.json", JSON.stringify({ title: "Old", data: {}, owner: old }));
  await env.KV.put(`u/${old}`, JSON.stringify([{ id: "00000000-0000-0000-0000-000000000001", title: "Old" }]));
  assert.equal((await call("POST", "/auth/claim", { headers: { "X-Sync-Code": code } })).status, 401); // must be signed in
  assert.deepEqual(await (await call("GET", "/auth/claim", { token: A, headers: { "X-Sync-Code": code } })).json(), { count: 1 });
  assert.deepEqual(await (await call("POST", "/auth/claim", { token: A, headers: { "X-Sync-Code": code } })).json(), { moved: 1 });
  assert.deepEqual(await (await call("GET", "/models", { token: A })).json(), [{ id: "00000000-0000-0000-0000-000000000001", title: "Old" }]);
  assert.deepEqual(await (await call("POST", "/auth/claim", { token: B, headers: { "X-Sync-Code": code } })).json(), { moved: 0 }); // only once
  assert.equal((await call("DELETE", "/models/00000000-0000-0000-0000-000000000001", { token: B })).status, 403);
  assert.equal((await call("DELETE", "/models/00000000-0000-0000-0000-000000000001", { token: A })).status, 204);
});
