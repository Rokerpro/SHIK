// Accounts: sign in with Google or GitHub (OAuth 2.0 authorization code flow), or as a guest. We never see a password.
//   GET  /auth/providers               -> ["google", "github", "guest"] (the first two only when configured with secrets)
//   GET  /auth/:provider?return=<url>&nonce=<n> -> redirect to the provider (return must be an allowed site origin)
//   GET  /auth/guest?return=<url>&nonce=<n>    -> a new account for nobody in particular, straight back to the site
//   GET  /auth/:provider/callback      -> redirect back to the site with #login=<session token>&n=<nonce>
//   GET  /auth/me      (session)       -> { name, avatar, provider }
//   DELETE /auth/me    (session)       -> deletes the account: its models, its list and every session
//   POST /auth/logout  (session)       -> ends the session
//   GET  /auth/claim   (session, X-Sync-Code) -> { count } of models saved under an old sync code
//   POST /auth/claim   (session, X-Sync-Code) -> moves them into the account
// KV: s/<sha256(token)> (session, 30 days), r/<owner> = when its sessions were all ended (30 days),
// a/<old owner> = account owner (claimed sync code). Starting a sign-in writes nothing: what the callback needs is in the
// state cookie, so nobody can use up the day's KV writes without an account.
// The session token goes back in the URL fragment: browsers never send fragments to servers or in Referer,
// and the page removes it from the address bar at once.
// Login CSRF: a sign-in only completes in the browser that started it. The callback needs the state cookie
// set on this origin at the start, and the site accepts a token only with the nonce it made for that sign-in.

export const SESSION_TTL = 30 * 24 * 3600;
const NONCE = /^[A-Za-z0-9_-]{22,64}$/;
const COOKIE = "shik_oauth";
function cookieOf(req) {
  try {
    return JSON.parse(decodeURIComponent(req.headers.get("Cookie").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))[1]));
  } catch {
    return null;
  }
}
const TOKEN = /^[A-Za-z0-9_-]{32,128}$/;

export const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const random = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_" })[c] ?? "");
const json = (body, status = 200) => Response.json(body, { status });
const fail = (status, error) => json({ error }, status);
const redirect = (url, cookie) =>
  new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Set-Cookie": `${COOKIE}=${cookie}; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=${cookie ? 600 : 0}` } });

const PROVIDERS = {
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    scope: "openid profile",
    extra: { prompt: "select_account" },
    token: "https://oauth2.googleapis.com/token",
    user: "https://openidconnect.googleapis.com/v1/userinfo",
    profile: (u) => ({ id: u.sub, name: u.name || "Google user", avatar: u.picture }),
  },
  github: {
    authorize: "https://github.com/login/oauth/authorize",
    scope: "", // public profile only: id, login, name, avatar
    extra: { allow_signup: "true" },
    token: "https://github.com/login/oauth/access_token",
    user: "https://api.github.com/user",
    profile: (u) => ({ id: u.id, name: u.name || u.login, avatar: u.avatar_url }),
  },
};
const creds = (env, p) => ({ id: env[`${p.toUpperCase()}_CLIENT_ID`], secret: env[`${p.toUpperCase()}_CLIENT_SECRET`] });
const enabled = (env) => [...Object.keys(PROVIDERS).filter((p) => creds(env, p).id && creds(env, p).secret), "guest"];

// Who is calling: the account owner id for a valid session token, else null.
export async function sessionOf(req, env) {
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  if (!TOKEN.test(token)) return null;
  const session = await env.KV.get(`s/${await sha256(token)}`, "json");
  const ended = session && (await env.KV.get(`r/${session.owner}`));
  return ended && +ended >= (session.at ?? 0) ? null : session;
}

// Only ever send people back to our own site, never to a URL an attacker put in the link.
function safeReturn(url, env) {
  const u = URL.parse(url ?? "");
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim());
  return u && allowed.includes(u.origin) ? u.origin + u.pathname : null;
}

async function openSession(env, session) {
  const token = random();
  await env.KV.put(`s/${await sha256(token)}`, JSON.stringify({ at: Date.now(), ...session }), { expirationTtl: SESSION_TTL });
  return token;
}
// One person usually has a whole IPv6 /64, so all of it counts as one address. The URL parser lowercases and shortens every spelling the same way.
export function ipOf(req) {
  const ip = req.headers.get("CF-Connecting-IP") ?? "?";
  const v6 = URL.parse(`http://[${ip}]`)?.hostname.slice(1, -1);
  if (!v6) return ip;
  const v4 = v6.match(/^::ffff:([\da-f]+):([\da-f]+)$/)?.slice(1).map((h) => parseInt(h, 16)); // an IPv4 address written as IPv6
  if (v4) return v4.flatMap((n) => [n >> 8, n & 255]).join(".");
  const [head, tail = []] = v6.split("::").map((s) => s.split(":").filter(Boolean));
  return [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail].slice(0, 4).join(":");
}
// Each sign-in and delete writes to KV, and the free plan allows ~1,000 writes a day: limit per IP.
export const tooMany = async (req, env) => env.UPLOADS && !(await env.UPLOADS.limit({ key: `auth:${ipOf(req)}` })).success;

// Who a guest's free build and daily limit count for (free.js). By account, every new guest would start afresh. Salted with a
// secret the live site always has, so it can't be turned back into the IP.
export const visitorOf = async (req, env) => env.GITHUB_CLIENT_SECRET && sha256(`${env.GITHUB_CLIENT_SECRET}:${ipOf(req)}`);

async function start(req, env, provider, guestAllowed) {
  const p = PROVIDERS[provider];
  const { id } = creds(env, provider);
  const back = safeReturn(new URL(req.url).searchParams.get("return"), env);
  const nonce = new URL(req.url).searchParams.get("nonce") ?? "";
  if (!back) return fail(400, "Bad return address.");
  if (!NONCE.test(nonce)) return fail(400, "Bad sign-in request.");
  if (provider === "guest") {
    if ((await tooMany(req, env)) || !(await guestAllowed(req, env))) return redirect(`${back}#login-error=failed&n=${nonce}`, "");
    const session = { owner: await sha256(`guest:${random()}`), free: await visitorOf(req, env), provider, name: "Guest", avatar: null };
    return redirect(`${back}#login=${await openSession(env, session)}&n=${nonce}`, "");
  }
  if (!id) return fail(503, `${provider} sign-in isn't set up on this server.`);
  const state = random();
  const q = new URLSearchParams({ client_id: id, redirect_uri: `${new URL(req.url).origin}/auth/${provider}/callback`, response_type: "code", state, ...p.extra });
  if (p.scope) q.set("scope", p.scope);
  return redirect(`${p.authorize}?${q}`, encodeURIComponent(JSON.stringify({ state, provider, back, nonce })));
}

async function callback(req, env, provider) {
  const url = new URL(req.url);
  const saved = cookieOf(req);
  if (!saved?.state || saved.state !== url.searchParams.get("state") || saved.provider !== provider || !NONCE.test(saved.nonce) || safeReturn(saved.back, env) !== saved.back) return fail(400, "This sign-in link expired or was started in another browser. Go back to SHIK and try again.");
  const back = (msg) => redirect(`${saved.back}#${msg}&n=${saved.nonce}`, "");
  const code = url.searchParams.get("code");
  if (!code) return back("login-error=cancelled");
  if (await tooMany(req, env)) return back("login-error=failed");

  const p = PROVIDERS[provider];
  const { id, secret } = creds(env, provider);
  const tok = await fetch(p.token, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, code, grant_type: "authorization_code", redirect_uri: `${url.origin}/auth/${provider}/callback` }),
  }).then((r) => r.json());
  if (!tok?.access_token) return back("login-error=failed");
  const user = await fetch(p.user, { headers: { Authorization: `Bearer ${tok.access_token}`, Accept: "application/json", "User-Agent": "shik" } }).then((r) => (r.ok ? r.json() : null));
  const prof = user && p.profile(user);
  if (!prof?.id) return back("login-error=failed");

  const session = { owner: await sha256(`${provider}:${prof.id}`), provider, name: String(prof.name).slice(0, 80), avatar: /^https:\/\//.test(prof.avatar ?? "") ? prof.avatar : null };
  return back(`login=${await openSession(env, session)}`);
}

// Fold the models of an old sync code (the pre-account way to save) into the signed-in account.
async function claim(req, env, session, listOf) {
  const code = req.headers.get("X-Sync-Code") ?? "";
  if (!TOKEN.test(code)) return fail(400, "Bad sync code.");
  const old = await sha256(code);
  const models = await listOf(env, old);
  if (req.method === "GET") return json({ count: models.length });
  if (!models.length) return json({ moved: 0 });
  const mine = await listOf(env, session.owner);
  const ids = new Set(mine.map((m) => m.id));
  await env.KV.put(`u/${session.owner}`, JSON.stringify([...mine, ...models.filter((m) => !ids.has(m.id))]));
  await env.KV.put(`a/${old}`, session.owner); // models keep their old owner field; deletes check this alias
  await env.KV.delete(`u/${old}`);
  return json({ moved: models.length });
}

// Signs out every device first, so nothing new is saved meanwhile. The list goes last: if this stops halfway (KV has a
// daily delete limit), signing in and deleting again finishes the job.
async function deleteAccount(env, owner, listOf) {
  await env.KV.put(`r/${owner}`, String(Date.now()), { expirationTtl: SESSION_TTL });
  const keys = new Set((await listOf(env, owner)).flatMap(({ id }) => [`m/${id}.json`, `m/${id}.glb`]));
  // The list can miss a model when two were saved at once, so look through the stored ones too.
  // shortcut: reads every model's key, 1,000 at a time; keep an index per owner once there are tens of thousands.
  for (let page = { cursor: undefined }; page; page = page.list_complete ? null : page) {
    page = await env.KV.list({ prefix: "m/", cursor: page.cursor });
    for (const { name, metadata } of page.keys) if (metadata?.owner === owner) keys.add(name);
  }
  await Promise.all([...keys].map((k) => env.KV.delete(k)));
  await env.KV.delete(`u/${owner}`);
}

export async function authRoute(req, env, [provider, sub], listOf, guestAllowed) {
  if (req.method === "GET" && provider === "providers") return json(enabled(env));
  if (PROVIDERS[provider] && req.method === "GET") return sub === "callback" ? callback(req, env, provider) : sub ? fail(404, "Not found.") : start(req, env, provider);
  if (provider === "guest" && req.method === "GET" && !sub) return start(req, env, provider, guestAllowed);
  const session = await sessionOf(req, env);
  if (!session) return fail(401, "Please sign in again.");
  if (req.method === "GET" && provider === "me") return json({ name: session.name, avatar: session.avatar, provider: session.provider });
  const leaving = req.method === "DELETE" && provider === "me";
  if (leaving && (await tooMany(req, env))) return fail(429, "Too many tries, wait a minute.");
  if (leaving) await deleteAccount(env, session.owner, listOf);
  if (leaving || (req.method === "POST" && provider === "logout")) {
    await env.KV.delete(`s/${await sha256(req.headers.get("Authorization").slice(7))}`);
    return new Response(null, { status: 204 });
  }
  if (provider === "claim" && (req.method === "GET" || req.method === "POST")) return claim(req, env, session, listOf);
  return fail(404, "Not found.");
}
