// SHIK backend: stores users' generated models in Workers KV so they sync across devices and can be shared by link.
// Accounts: sign in with Google or GitHub, or as a guest (auth.js); a session token identifies the owner.
//   POST   /models          (session) form: meta = JSON { title, data, detail?, plan?, credit? }, glb = file?  -> { id }
//   GET    /models          (session) -> [{ id, title }] oldest first
//   GET    /models/:id      public: anyone with the id (the share link) can view -> meta JSON
//   GET    /models/:id/glb  public -> the downloaded 3D file
//   DELETE /models/:id      (session) owner only
//   /auth/...               sign in, sign out, claim old sync-code models: see auth.js
//   /free/...               a few free builds on our own key: see free.js
// KV keys: m/<id>.json (meta + owner), m/<id>.glb, u/<owner> (the owner's list as JSON, [{ id, title, bytes }]: a read, not a KV list,
// because the free plan allows only 1,000 lists a day).

import { authRoute, ipOf, sessionOf, SESSION_TTL, tooMany } from "./auth.js";
import { freeRoute, guestAllowed } from "./free.js";
export { FreeBuilds } from "./free.js";

export const LIMITS = { meta: 1e6, glb: 25e6, perOwner: 100, bytesPerOwner: 100e6, bytesPerGuest: 5e6 }; // KV values max out at 25 MiB, and the free plan holds 1 GB for everyone
const ID = /^[0-9a-f-]{36}$/;

const json = (body, status = 200) => Response.json(body, { status });
const fail = (status, error) => json({ error }, status);

// shortcut: read-modify-write, so two saves from one sync code in the same second can drop one from the list
// (the model itself is still stored); fine for one person's clicks, move to D1 if that ever matters.
const listOf = async (env, owner) => (await env.KV.get(`u/${owner}`, "json")) ?? [];

// A guest can't sign in again, so what they saved goes when their session does.
const ttlOf = (session) => (session.provider === "guest" ? { expirationTtl: SESSION_TTL } : {});

async function create(req, env, session) {
  const { owner } = session;
  for (const key of [owner, ipOf(req)]) if (env.UPLOADS && !(await env.UPLOADS.limit({ key })).success) return fail(429, "Too many saves, try again in a minute.");
  const len = +(req.headers.get("Content-Length") ?? 0);
  if (!(len > 0)) return fail(411, "The upload has no size."); // without one, the whole body would be read before any check
  if (len > LIMITS.meta + LIMITS.glb + 1e5) return fail(413, "Model too large.");
  const form = await req.formData().catch(() => null);
  const metaText = form?.get("meta");
  if (typeof metaText !== "string" || metaText.length > LIMITS.meta) return fail(400, "Bad model data.");
  let meta;
  try {
    meta = JSON.parse(metaText);
  } catch {
    return fail(400, "Bad model data.");
  }
  if (typeof meta?.title !== "string" || !meta.title.trim() || typeof meta.data !== "object" || !meta.data) return fail(400, "Bad model data.");
  const title = meta.title.trim().slice(0, 120);

  const glb = form.get("glb");
  let glbBuf = null;
  if (glb != null) {
    if (typeof glb === "string" || glb.size > LIMITS.glb || !meta.plan) return fail(400, "Bad model file.");
    glbBuf = await glb.arrayBuffer();
    // "glTF", then version 2. The version also rules out a script posing as a model ("glTF=1;...").
    const head = new DataView(glbBuf);
    if (glbBuf.byteLength < 12 || head.getUint32(0, true) !== 0x46546c67 || head.getUint32(4, true) !== 2) return fail(400, "Not a glTF model.");
  }
  const list = await listOf(env, owner);
  if (list.length >= LIMITS.perOwner) return fail(409, `You can save up to ${LIMITS.perOwner} models. Delete some first.`);
  const { data, detail = null, plan = null, credit = null } = meta;
  // The browser re-checks all of this when it opens a model (sanitizeScene, sanitizeDetail, assemble).
  const record = new TextEncoder().encode(JSON.stringify({ title, data, detail, plan, credit, glb: !!glbBuf, owner }));
  const bytes = record.byteLength + (glbBuf?.byteLength ?? 0);
  // Models saved before sizes were kept count as 0.
  // shortcut: saves sent at the same moment can each pass this check, so a determined account can go over; the real
  // fix is a store with transactions (D1 or a Durable Object), worth it if someone abuses this.
  const max = session.provider === "guest" ? LIMITS.bytesPerGuest : LIMITS.bytesPerOwner;
  if (list.reduce((sum, m) => sum + (m.bytes ?? 0), bytes) > max) return fail(409, `Your saved models can take up to ${max / 1e6} MB. Delete some first.`);
  if (session.provider === "guest" && !(await guestAllowed(req, env))) return fail(429, "Guests can't save any more models today. Try again tomorrow, or use a GitHub account.");

  const id = crypto.randomUUID();
  const tag = { metadata: { owner }, ...ttlOf(session) }; // so deleting the account finds every model, even one missing from the list
  await env.KV.put(`m/${id}.json`, record, tag);
  if (glbBuf) await env.KV.put(`m/${id}.glb`, glbBuf, tag);
  await env.KV.put(`u/${owner}`, JSON.stringify([...list, { id, title, bytes }]), ttlOf(session));
  return json({ id }, 201);
}

async function remove(env, session, id) {
  const { owner } = session;
  const list = await listOf(env, owner);
  const meta = await env.KV.get(`m/${id}.json`, "json");
  if (!meta && !list.some((m) => m.id === id)) return fail(404, "Not found.");
  // Models saved before accounts keep their sync-code owner; claiming that code points it at the account.
  if (meta && meta.owner !== owner && (await env.KV.get(`a/${meta.owner}`)) !== owner) return fail(403, "Not your model.");
  // The list goes last: if a delete fails (KV has a daily limit), the model is still there to try again.
  if (meta?.glb) await env.KV.delete(`m/${id}.glb`);
  await env.KV.delete(`m/${id}.json`);
  await env.KV.put(`u/${owner}`, JSON.stringify(list.filter((m) => m.id !== id)), ttlOf(session));
  return new Response(null, { status: 204 });
}

async function route(req, env) {
  const [, root, id, sub, ...rest] = new URL(req.url).pathname.split("/");
  if (root === "free") return freeRoute(req, env, [id, sub, ...rest]);
  if (root === "auth") return authRoute(req, env, [id, sub], listOf, guestAllowed);
  if (root !== "models" || (id && !ID.test(id)) || (sub && sub !== "glb")) return fail(404, "Not found.");

  if (req.method === "GET" && id) {
    if (sub) {
      const glb = await env.KV.get(`m/${id}.glb`, "stream");
      return glb ? new Response(glb, { headers: { "Content-Type": "model/gltf-binary", "Cache-Control": "public, max-age=31536000, immutable" } }) : fail(404, "Not found.");
    }
    const meta = await env.KV.get(`m/${id}.json`, "json");
    if (!meta) return fail(404, "Not found.");
    const { owner, ...rest } = meta; // never hand out the owner id
    return json({ id, ...rest });
  }

  const session = await sessionOf(req, env);
  if (!session) return fail(401, "Please sign in to save models.");
  if (req.method === "GET" && !id) return json(await listOf(env, session.owner));
  if (req.method === "POST" && !id) return create(req, env, session);
  if (req.method === "DELETE" && id && !sub) return (await tooMany(req, env)) ? fail(429, "Too many deletes, try again in a minute.") : remove(env, session, id);
  return fail(405, "Method not allowed.");
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim());
    const cors = allowed.includes(origin)
      ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, DELETE", "Access-Control-Allow-Headers": "Authorization, X-Sync-Code", "Access-Control-Max-Age": "86400", Vary: "Origin" }
      : {};
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let res;
    try {
      res = await route(req, env);
    } catch (e) {
      console.error(e);
      res = fail(500, "Server error.");
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    out.headers.set("X-Content-Type-Options", "nosniff");
    if (!out.headers.has("Cache-Control")) out.headers.set("Cache-Control", "no-store"); // account data stays out of caches
    return out;
  },
};
