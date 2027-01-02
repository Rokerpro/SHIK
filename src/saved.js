// The user's generated models, stored by our backend (worker/) so they follow the user across devices
// and each one has a share link. A record: { title, data } for a diagram, plus detail (realistic shapes)
// or { glb, plan, credit } for a library model. Saving needs an account: sign in with Google or GitHub, or as a guest.
import { getSecret, setSecret } from "./vault.js";

const API = import.meta.env.VITE_API ?? ""; // set at build time; empty = saving and accounts are off
export const hasBackend = !!API;
const SESSION = "shik.session"; // encrypted like the API key
const OLD_SYNC = "shik.sync"; // the pre-account sync code: claimed into the account on first sign-in
const RETURN = "shik.return";
const NONCE = "shik.nonce"; // proves a #login= link comes from a sign-in this tab started (login CSRF)

let token = null;
const loaded = getSecret(SESSION).then((t) => (token = t), () => null);

async function call(path, { auth = true, headers = {}, seconds = 30, ...opts } = {}) {
  await loaded;
  const res = await fetch(API + path, { ...opts, signal: AbortSignal.timeout(seconds * 1000), headers: { ...headers, ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (res.status === 401 && auth && token) await forget(); // session expired or signed out elsewhere
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Server error (${res.status}).`);
  return res;
}
const forget = async () => ((token = null), setSecret(SESSION, ""));

// --- Accounts ---
export const signedIn = async () => (await loaded, !!token);
export const providers = async () => (hasBackend ? (await call("/auth/providers", { auth: false })).json() : []);
export const me = async () => (await signedIn()) ? (await call("/auth/me")).json().catch(() => null) : null;

// Off to Google/GitHub (or just our server, for a guest); they send the browser back here with #login=<token>.
export function signIn(provider, returnHash = "") {
  // Already signed in, here or in another tab: a new guest account would replace that one, and there's no way back into a guest's.
  if (provider === "guest" && localStorage.getItem(SESSION)) return history.replaceState(null, "", location.pathname + returnHash), location.reload();
  const nonce = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  sessionStorage.setItem(RETURN, returnHash);
  sessionStorage.setItem(NONCE, nonce);
  location.href = `${API}/auth/${provider}?${new URLSearchParams({ return: location.origin + location.pathname, nonce })}`;
}

// On page load: take the session token out of the address bar, store it encrypted, and claim any
// models saved under this browser's old sync code (after confirm(name) says yes).
// Returns { error } or { hash } (where to go next), or null.
export async function finishSignIn(confirm) {
  const m = location.hash.match(/^#login(-error)?=([\w-]+)&n=([\w-]+)$/);
  if (!m && !location.hash.startsWith("#login")) return null;
  const hash = sessionStorage.getItem(RETURN) ?? "";
  const nonce = sessionStorage.getItem(NONCE);
  sessionStorage.removeItem(RETURN);
  sessionStorage.removeItem(NONCE);
  history.replaceState(null, "", location.pathname + hash); // the token leaves the address bar and history now
  // A token this tab didn't ask for (e.g. a link someone sent) would sign you into their account: refuse it.
  if (!m || !nonce || m[3] !== nonce) return { error: "That sign-in link wasn't started here, so it was ignored. Use Sign in instead.", hash };
  if (m[1]) return { error: m[2] === "cancelled" ? "Sign-in was cancelled." : "Sign-in failed. Please try again.", hash };
  await setSecret(SESSION, m[2]);
  token = m[2];
  const old = localStorage.getItem(OLD_SYNC);
  if (!old) return { hash };
  const [user, { count } = {}] = await Promise.all([me(), call("/auth/claim", { headers: { "X-Sync-Code": old } }).then((r) => r.json(), () => ({}))]);
  if (!count) localStorage.removeItem(OLD_SYNC); // nothing was ever saved under it
  else if (user && user.provider !== "guest" && confirm(user.name, count)) // a guest account ends, and these must not
    try {
      await call("/auth/claim", { method: "POST", headers: { "X-Sync-Code": old } });
      localStorage.removeItem(OLD_SYNC);
    } catch (e) {
      console.error(e); // kept for the next sign-in
    }
  return { hash };
}

export async function signOut() {
  await call("/auth/logout", { method: "POST" }).catch(console.error);
  await forget();
}

// Deletes the account with every model saved to it.
export async function deleteAccount() {
  await call("/auth/me", { method: "DELETE", seconds: 120 });
  await forget();
}

// --- The free build (worker/free.js) ---
export const freeLeft = async () => hasBackend && (await call("/free").then((r) => r.json(), () => ({}))).available === true;
export const freeServer = async () => (await signedIn()) ? { baseURL: new URL(`${API}/free`, location.href).href, authToken: token } : null;

// --- Models ---
export async function saveModel({ glb, ...meta }) {
  const body = new FormData();
  body.set("meta", JSON.stringify(meta));
  if (glb) body.set("glb", new Blob([glb]));
  return (await (await call("/models", { method: "POST", body, seconds: 180 })).json()).id;
}
export const listModels = async () => (await signedIn()) ? (await call("/models")).json() : [];
export const deleteModel = (id) => call(`/models/${id}`, { method: "DELETE" });
// Anyone with the id can open a model (that's the share link), so no account is needed.
export async function getModel(id) {
  const rec = await (await call(`/models/${id}`, { auth: false })).json();
  if (rec.glb) rec.glb = await (await call(`/models/${id}/glb`, { auth: false, seconds: 180 })).arrayBuffer();
  return rec;
}
