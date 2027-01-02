import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { FreeBuilds, LIMITS } from "./index.js";
import { ipOf, sha256 } from "./auth.js";
import { GUEST_SHARE, GUESTS_A_DAY } from "./free.js";

// Just enough of the KV API for the worker.
function kv() {
  const m = new Map();
  const tags = new Map();
  return {
    m,
    async put(key, v, opts) {
      this.ttl = opts?.expirationTtl;
      tags.set(key, opts?.metadata);
      m.set(key, typeof v === "string" ? v : new Uint8Array(v).slice().buffer);
    },
    async get(key, type) {
      const v = m.get(key);
      return v === undefined ? null : type === "json" ? JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v)) : v;
    },
    async list({ prefix, cursor = 0 }) { // two to a page
      const names = [...m.keys()].filter((k) => k.startsWith(prefix));
      return { keys: names.slice(cursor, cursor + 2).map((name) => ({ name, metadata: tags.get(name) })), list_complete: cursor + 2 >= names.length, cursor: cursor + 2 };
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
  worker.fetch(new Request(`https://api.test${path}`, { method, body, redirect: "manual", headers: { ...(body && { "Content-Length": "1000" }), ...(token && { Authorization: `Bearer ${token}` }), ...(origin && { Origin: origin }), ...headers } }), env);
const GLB = new Uint8Array([...new TextEncoder().encode("glTF"), 2, 0, 0, 0, 12, 0, 0, 0]);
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

  assert.deepEqual(await (await call("GET", "/models", { token: A })).json(), [{ id, title: "Engine", bytes: JSON.stringify({ title: "Engine", data: { parts: [] }, detail: null, plan: null, credit: null, glb: false, owner: "ownerA" }).length }]);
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
  assert.equal((await call("POST", "/models", { token: A, body: form({ title: "M", data: {} }, GLB) })).status, 400); // no plan
  assert.equal((await call("POST", "/models", { token: A, body: form({ title: "M", data: {}, plan: {} }, new TextEncoder().encode("<html>")) })).status, 400);
  assert.equal((await call("POST", "/models", { token: A, body: form({ title: "M", data: {}, plan: {} }, new TextEncoder().encode("glTF=1;alert(1)")) })).status, 400);
  const { id } = await (await call("POST", "/models", { token: A, body: form({ title: "M", data: {}, plan: {} }, GLB) })).json();
  assert.deepEqual(await (await call("GET", `/models/${id}/glb`)).bytes(), GLB);
  await call("DELETE", `/models/${id}`, { token: A });
});

test("bad input and CORS", async () => {
  assert.equal((await call("POST", "/models", { token: "short", body: form({ title: "X", data: {} }) })).status, 401);
  assert.equal((await call("POST", "/models", { token: A, body: form({ title: "", data: {} }) })).status, 400);
  assert.equal((await call("GET", "/models/../x")).status, 404);
  assert.equal((await call("POST", "/models", { token: A, body: form({ title: "X", data: {} }), headers: { "Content-Length": "" } })).status, 411);
  const res = await call("GET", "/models", { token: A });
  assert.deepEqual([res.headers.get("Cache-Control"), res.headers.get("X-Content-Type-Options")], ["no-store", "nosniff"]);
  assert.equal((await call("GET", "/models", { token: A, origin: "https://site.test" })).headers.get("Access-Control-Allow-Origin"), "https://site.test");
  assert.equal((await call("GET", "/models", { token: A, origin: "https://evil.test" })).headers.get("Access-Control-Allow-Origin"), null);
});

test("GitHub sign-in: state, safe return address, session", async () => {
  assert.deepEqual(await (await call("GET", "/auth/providers")).json(), ["github", "guest"]);
  const N = "n".repeat(32);
  assert.equal((await call("GET", `/auth/github?return=https://evil.test/&nonce=${N}`)).status, 400);
  assert.equal((await call("GET", "/auth/github?return=https://site.test/")).status, 400); // no nonce
  assert.equal((await call("GET", `/auth/google?return=https://site.test/&nonce=${N}`)).status, 503); // no secrets set

  const start = await call("GET", `/auth/github?return=https://site.test/SHIK/?x=1&nonce=${N}`);
  assert.equal(start.status, 302);
  assert.match(start.headers.get("Set-Cookie"), /^shik_oauth=[^;]+; Path=\/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600$/);
  const to = new URL(start.headers.get("Location"));
  assert.equal(to.origin + to.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(to.searchParams.get("redirect_uri"), "https://api.test/auth/github/callback");
  const state = to.searchParams.get("state");
  assert.ok(![...env.KV.m.keys()].some((k) => k.includes(state)), "starting a sign-in writes nothing");

  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url.includes("access_token")) {
      assert.equal(new URLSearchParams(init.body).get("client_secret"), "gh-secret");
      return Response.json({ access_token: "gho_x" });
    }
    return Response.json({ id: 42, login: "octo", name: "", avatar_url: "javascript:alert(1)" });
  };
  try {
    const cookie = { Cookie: `other=1; ${start.headers.get("Set-Cookie").split(";")[0]}` };
    assert.equal((await call("GET", "/auth/github/callback?code=c&state=wrong", { headers: cookie })).status, 400);
    // Login CSRF: the right state from a browser that didn't start the sign-in is refused.
    assert.equal((await call("GET", `/auth/github/callback?code=c&state=${state}`)).status, 400);
    // A cookie can't send the session to another site.
    const evil = `shik_oauth=${encodeURIComponent(JSON.stringify({ state, provider: "github", nonce: N, back: "https://evil.test/" }))}`;
    assert.equal((await call("GET", `/auth/github/callback?code=c&state=${state}`, { headers: { Cookie: evil } })).status, 400);
    const back = await call("GET", `/auth/github/callback?code=c&state=${state}`, { headers: cookie });
    const loc = back.headers.get("Location");
    assert.match(loc, new RegExp(`^https://site\\.test/SHIK/#login=[\\w-]{43}&n=${N}$`)); // query dropped, token in the fragment
    assert.match(back.headers.get("Set-Cookie"), /Max-Age=0/);
    const token = loc.match(/login=([\w-]+)/)[1];
    assert.deepEqual(await (await call("GET", "/auth/me", { token })).json(), { name: "octo", avatar: null, provider: "github" });
    assert.equal((await call("POST", "/auth/logout", { token })).status, 204);
    assert.equal((await call("GET", "/auth/me", { token })).status, 401);
  } finally {
    globalThis.fetch = real;
  }
});

test("a guest gets an account without a login, and what it saves expires", async () => {
  const N = "n".repeat(32);
  assert.equal((await call("GET", `/auth/guest?return=https://evil.test/&nonce=${N}`)).status, 400);
  assert.equal((await call("GET", "/auth/guest/callback?code=c")).status, 401);
  const signIn = async (ip) => {
    const loc = (await call("GET", `/auth/guest?return=https://site.test/&nonce=${N}`, { headers: { "CF-Connecting-IP": ip } })).headers.get("Location");
    assert.match(loc, new RegExp(`^https://site\\.test/#login=[\\w-]{43}&n=${N}$`));
    return loc.match(/login=([\w-]+)/)[1];
  };
  const [one, two, far] = [await signIn("1.1.1.1"), await signIn("1.1.1.1"), await signIn("2.2.2.2")];
  assert.deepEqual(await (await call("GET", "/auth/me", { token: one })).json(), { name: "Guest", avatar: null, provider: "guest" });
  const sessions = await Promise.all([one, two, far].map(async (t) => env.KV.get(`s/${await sha256(t)}`, "json")));
  assert.equal(new Set(sessions.map((s) => s.owner)).size, 3); // nobody sees another guest's models
  assert.equal(sessions[0].free, sessions[1].free); // but one free build per IP
  assert.notEqual(sessions[0].free, sessions[2].free);

  const ttls = [];
  const { put } = env.KV;
  env.KV.put = (k, v, opts) => (ttls.push(opts?.expirationTtl), put.call(env.KV, k, v, opts));
  try {
    const { id } = await (await call("POST", "/models", { token: one, body: form({ title: "G", data: {}, plan: {} }, GLB) })).json();
    assert.equal((await call("DELETE", `/models/${id}`, { token: two })).status, 403);
    assert.equal((await call("DELETE", `/models/${id}`, { token: one })).status, 204);
  } finally {
    env.KV.put = put;
  }
  assert.deepEqual(ttls, Array(4).fill(30 * 24 * 3600)); // model, file, list, list again
  const big = new Uint8Array(LIMITS.bytesPerGuest);
  big.set(GLB);
  assert.equal((await call("POST", "/models", { token: one, body: form({ title: "Big", data: {}, plan: {} }, big) })).status, 409);
});

test("an IPv6 address counts as its /64 network, however it's written", () => {
  const of = (ip) => ipOf(new Request("https://api.test", { headers: ip ? { "CF-Connecting-IP": ip } : {} }));
  for (const [ip, want] of [
    ["1.2.3.4", "1.2.3.4"],
    [null, "?"],
    ["2001:db8:a:b:1:2:3:4", "2001:db8:a:b"],
    ["2001:0DB8:000A:B::9", "2001:db8:a:b"],
    ["2001:db8::1", "2001:db8:0:0"],
    ["2001:db8::1:2:3:4:5", "2001:db8:0:1"], // the "::" is inside the first half
    ["::1", "0:0:0:0"],
    ["fe80::", "fe80:0:0:0"],
    ["::ffff:1.2.3.4", "1.2.3.4"],
    ["::FFFF:0102:0304", "1.2.3.4"],
  ]) assert.equal(of(ip), want, ip);
});

test("guests share a daily limit on sign-ins and saves; accounts don't, and bad requests don't count", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-02T23:00:00Z") });
  const db = new Map();
  const object = new FreeBuilds({ storage: { get: async (k) => db.get(k), put: async (k, v) => void db.set(k, v) } });
  let queue = Promise.resolve();
  env.FREE = { idFromName: (n) => n, get: () => ({ fetch: (url, init) => (queue = queue.then(() => object.fetch(new Request(url, init)))) }) };
  t.after(() => delete env.FREE);
  const signIn = async (back = "https://site.test/", ip = "1.1.1.1") => (await call("GET", `/auth/guest?return=${back}&nonce=${"n".repeat(32)}`, { headers: { "CF-Connecting-IP": ip } })).headers.get("Location");
  const save = async (token, title = "G") => call("POST", "/models", { token, body: form({ title, data: {} }) });
  const used = () => db.get("guests")?.count;

  const guest = (await signIn()).match(/login=([\w-]+)/)[1];
  assert.equal((await save(guest)).status, 201);
  assert.equal(used(), 2);
  await signIn("https://evil.test/");
  assert.equal((await save(guest, "")).status, 400);
  assert.equal((await save(A)).status, 201);
  assert.equal(used(), 2);

  for (let i = 0; i < GUEST_SHARE; i++) await signIn(undefined, "6.6.6.6");
  assert.match(await signIn(undefined, "6.6.6.6"), /login-error/); // one visitor's share is used up
  assert.match(await signIn(undefined, "7.7.7.7"), /#login=/); // and nobody else's

  db.set("guests", { day: "2027-01-02", count: GUESTS_A_DAY - 1, by: {} });
  const both = await Promise.all([save(guest), save(guest)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 429]); // at once, and still only one gets the last place
  assert.match((await both.find((r) => r.status === 429).json()).error, /GitHub/);
  const writes = env.KV.m.size;
  assert.match(await signIn(), /#login-error=failed&n=n+$/);
  assert.equal(env.KV.m.size, writes);
  assert.equal((await save(A)).status, 201);

  t.mock.timers.setTime(Date.parse("2027-01-03T00:00:00Z"));
  assert.match(await signIn(), /#login=/);
  assert.equal(used(), 1);
  env.UPLOADS = { limit: async () => ({ success: false }) };
  for (const path of ["/auth/me", `/models/${crypto.randomUUID()}`]) assert.equal((await call("DELETE", path, { token: guest })).status, 429);
  delete env.UPLOADS;
  for (const token of [A, guest]) for (const { id } of await (await call("GET", "/models", { token })).json()) await call("DELETE", `/models/${id}`, { token });
});

test("deleting an account removes its models and every session, and nobody else's", async () => {
  const [C, C2] = ["d".repeat(43), "e".repeat(43)];
  for (const t of [C, C2]) await env.KV.put(`s/${await sha256(t)}`, JSON.stringify({ at: Date.now(), owner: "ownerC", name: "c", provider: "github" }));
  const save = async (token, ...f) => (await (await call("POST", "/models", { token, body: form(...f) })).json()).id;
  await save(C, { title: "One", data: {} });
  await save(C, { title: "Two", data: {}, plan: {} }, GLB);
  await env.KV.put("u/ownerC", JSON.stringify(JSON.parse(env.KV.m.get("u/ownerC")).slice(1))); // two saves at once: one fell off the list
  const kept = await save(B, { title: "B's", data: {} });
  assert.equal((await call("DELETE", "/auth/me")).status, 401);
  assert.equal((await call("DELETE", "/auth/me", { token: C })).status, 204);
  assert.deepEqual([...env.KV.m.keys()].filter((k) => k.startsWith("m/") || k === "u/ownerC"), [`m/${kept}.json`]);
  for (const t of [C, C2]) assert.equal((await call("GET", "/auth/me", { token: t })).status, 401);
  // Signing in again later starts a fresh, empty account.
  await env.KV.put(`s/${await sha256(C)}`, JSON.stringify({ at: Date.now() + 1000, owner: "ownerC", name: "c", provider: "github" }));
  assert.deepEqual(await (await call("GET", "/models", { token: C })).json(), []);
  await call("DELETE", `/models/${kept}`, { token: B });
});

test("storage per account is limited, and a failed delete can be tried again", async () => {
  await env.KV.put("u/ownerB", JSON.stringify([{ id: "x", title: "Big", bytes: LIMITS.bytesPerOwner - 10 }]));
  assert.equal((await call("POST", "/models", { token: B, body: form({ title: "X", data: {} }) })).status, 409);
  await env.KV.put("u/ownerB", "[]");
  const { id } = await (await call("POST", "/models", { token: B, body: form({ title: "X", data: {} }) })).json();
  const real = env.KV.delete;
  env.KV.delete = async () => { throw new Error("daily limit"); };
  const log = console.error;
  console.error = () => {};
  assert.equal((await call("DELETE", `/models/${id}`, { token: B })).status, 500);
  [env.KV.delete, console.error] = [real, log];
  assert.equal((await (await call("GET", "/models", { token: B })).json()).length, 1);
  assert.equal((await call("DELETE", `/models/${id}`, { token: B })).status, 204);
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
