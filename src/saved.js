// The user's generated models, stored by our backend (worker/) so they follow the user across devices
// and each one has a share link. A record: { title, data } for a diagram, plus detail (phase 6 shapes)
// or { glb, plan, credit } for a library model. Saving needs an account: sign in with Google or GitHub.
import { getSecret, setSecret } from "./vault.js";

const API = import.meta.env.VITE_API ?? ""; // set at build time; empty = saving and accounts are off
export const hasBackend = !!API;
const SESSION = "shik.session"; // encrypted like the API key
const OLD_SYNC = "shik.sync"; // the pre-account sync code: claimed into the account on first sign-in
const RETURN = "shik.return";

let token = null;
const loaded = getSecret(SESSION).then((t) => (token = t), () => null);

async function call(path, { auth = true, headers = {}, ...opts } = {}) {
  await loaded;
  const res = await fetch(API + path, { ...opts, headers: { ...headers, ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (res.status === 401 && auth && token) await forget(); // session expired or signed out elsewhere
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Server error (${res.status}).`);
  return res;
}
const forget = async () => ((token = null), setSecret(SESSION, ""));

// --- Accounts ---
export const signedIn = async () => (await loaded, !!token);
export const providers = async () => (hasBackend ? (await call("/auth/providers", { auth: false })).json() : []);
export const me = async () => (await signedIn()) ? (await call("/auth/me")).json().catch(() => null) : null;

// Off to Google/GitHub; they send the browser back here with #login=<token>.
export function signIn(provider, returnHash = "") {
  sessionStorage.setItem(RETURN, returnHash);
  location.href = `${API}/auth/${provider}?return=${encodeURIComponent(location.origin + location.pathname)}`;
}

// On page load: take the session token out of the address bar, store it encrypted, and claim any
// models saved under this browser's old sync code. Returns { error } or { hash } (where to go next), or null.
export async function finishSignIn() {
  const m = location.hash.match(/^#login(-error)?=([\w-]+)$/);
  if (!m) return null;
  const hash = sessionStorage.getItem(RETURN) ?? "";
  sessionStorage.removeItem(RETURN);
  history.replaceState(null, "", location.pathname + hash); // the token leaves the address bar and history now
  if (m[1]) return { error: m[2] === "cancelled" ? "Sign-in was cancelled." : "Sign-in failed. Please try again.", hash };
  await setSecret(SESSION, m[2]);
  token = m[2];
  const old = localStorage.getItem(OLD_SYNC);
  if (old)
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

// --- Models ---
export async function saveModel({ glb, ...meta }) {
  const body = new FormData();
  body.set("meta", JSON.stringify(meta));
  if (glb) body.set("glb", new Blob([glb]));
  return (await (await call("/models", { method: "POST", body })).json()).id;
}
export const listModels = async () => (await signedIn()) ? (await call("/models")).json() : [];
export const deleteModel = (id) => call(`/models/${id}`, { method: "DELETE" });
// Anyone with the id can open a model (that's the share link), so no account is needed.
export async function getModel(id) {
  const rec = await (await call(`/models/${id}`, { auth: false })).json();
  if (rec.glb) rec.glb = await (await call(`/models/${id}/glb`, { auth: false })).arrayBuffer();
  return rec;
}
