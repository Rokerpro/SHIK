// SHIK backend: stores users' generated models in R2 so they sync across devices and can be shared by link.
// No accounts: the browser makes a random sync code; we only ever store its SHA-256 (the owner id).
//   POST   /models          (sync code) form: meta = JSON { title, data, detail?, plan?, credit? }, glb = file?  -> { id }
//   GET    /models          (sync code) -> [{ id, title }] oldest first
//   GET    /models/:id      public: anyone with the id (the share link) can view -> meta JSON
//   GET    /models/:id/glb  public -> the downloaded 3D file
//   DELETE /models/:id      (sync code) owner only
// R2 keys: m/<id>.json (meta + owner), m/<id>.glb, u/<owner>/<time>-<id> (the owner's list; title in customMetadata).

export const LIMITS = { meta: 1e6, glb: 40e6, perOwner: 100 };
const TOKEN = /^[A-Za-z0-9_-]{32,128}$/;
const ID = /^[0-9a-f-]{36}$/;

const json = (body, status = 200) => Response.json(body, { status });
const fail = (status, error) => json({ error }, status);

async function ownerOf(req) {
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  if (!TOKEN.test(token)) return null;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function listKeys(bucket, owner) {
  const out = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix: `u/${owner}/`, cursor, include: ["customMetadata"] });
    out.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

async function create(req, env, owner) {
  if (env.UPLOADS && !(await env.UPLOADS.limit({ key: req.headers.get("CF-Connecting-IP") ?? "?" })).success) return fail(429, "Too many saves, try again in a minute.");
  const len = +(req.headers.get("Content-Length") ?? 0);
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
    if (new TextDecoder().decode(glbBuf.slice(0, 4)) !== "glTF") return fail(400, "Not a glTF model.");
  }
  if ((await listKeys(env.BUCKET, owner)).length >= LIMITS.perOwner) return fail(409, `You can save up to ${LIMITS.perOwner} models. Delete some first.`);

  const id = crypto.randomUUID();
  const { data, detail = null, plan = null, credit = null } = meta;
  // The browser re-checks all of this when it opens a model (sanitizeScene, sanitizeDetail, assemble).
  await env.BUCKET.put(`m/${id}.json`, JSON.stringify({ title, data, detail, plan, credit, glb: !!glbBuf, owner }));
  if (glbBuf) await env.BUCKET.put(`m/${id}.glb`, glbBuf, { httpMetadata: { contentType: "model/gltf-binary" } });
  await env.BUCKET.put(`u/${owner}/${Date.now().toString().padStart(15, "0")}-${id}`, "", { customMetadata: { title } });
  return json({ id }, 201);
}

async function remove(env, owner, id) {
  const obj = await env.BUCKET.get(`m/${id}.json`);
  if (!obj) return fail(404, "Not found.");
  if ((await obj.json()).owner !== owner) return fail(403, "Not your model.");
  const mine = (await listKeys(env.BUCKET, owner)).filter((o) => o.key.endsWith(`-${id}`)).map((o) => o.key);
  await env.BUCKET.delete([`m/${id}.json`, `m/${id}.glb`, ...mine]);
  return new Response(null, { status: 204 });
}

async function route(req, env) {
  const [, root, id, sub] = new URL(req.url).pathname.split("/");
  if (root !== "models" || (id && !ID.test(id)) || (sub && sub !== "glb")) return fail(404, "Not found.");

  if (req.method === "GET" && id) {
    const obj = await env.BUCKET.get(`m/${id}.${sub ? "glb" : "json"}`);
    if (!obj) return fail(404, "Not found.");
    if (sub) return new Response(obj.body, { headers: { "Content-Type": "model/gltf-binary", "Cache-Control": "public, max-age=31536000, immutable" } });
    const { owner, ...meta } = await obj.json(); // never hand out the owner id
    return json({ id, ...meta });
  }

  const owner = await ownerOf(req);
  if (!owner) return fail(401, "Missing or bad sync code.");
  if (req.method === "GET" && !id) {
    const list = await listKeys(env.BUCKET, owner);
    return json(list.map((o) => ({ id: o.key.slice(-36), title: o.customMetadata?.title ?? "" })));
  }
  if (req.method === "POST" && !id) return create(req, env, owner);
  if (req.method === "DELETE" && id && !sub) return remove(env, owner, id);
  return fail(405, "Method not allowed.");
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim());
    const cors = allowed.includes(origin)
      ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, DELETE", "Access-Control-Allow-Headers": "Authorization", "Access-Control-Max-Age": "86400", Vary: "Origin" }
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
    return out;
  },
};
