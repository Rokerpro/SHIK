// The user's generated models, stored by our backend (worker/) so they follow the user across devices
// and each one has a share link. A record: { title, data } for a diagram, plus detail (phase 6 shapes)
// or { glb, plan, credit } for a library model.
const API = import.meta.env.VITE_API ?? ""; // set at build time; empty = saving is off
export const hasBackend = !!API;

// No accounts: a random sync code in this browser is the key to the user's models. Copy it to another device to share them.
const SYNC = "shik.sync";
const CODE = /^[A-Za-z0-9_-]{32,128}$/;
export function syncCode() {
  let code = localStorage.getItem(SYNC);
  if (!code) localStorage.setItem(SYNC, (code = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_" })[c] ?? "")));
  return code;
}
export const setSyncCode = (code) => CODE.test(code) && (localStorage.setItem(SYNC, code), true);

async function call(path, { auth = true, ...opts } = {}) {
  const res = await fetch(API + path, { ...opts, headers: auth ? { Authorization: `Bearer ${syncCode()}` } : {} });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Server error (${res.status}).`);
  return res;
}

export async function saveModel({ glb, ...meta }) {
  const body = new FormData();
  body.set("meta", JSON.stringify(meta));
  if (glb) body.set("glb", new Blob([glb]));
  return (await (await call("/models", { method: "POST", body })).json()).id;
}
export const listModels = async () => (await call("/models")).json();
export const deleteModel = (id) => call(`/models/${id}`, { method: "DELETE" });
// Anyone with the id can open a model (that's the share link), so no sync code is needed.
export async function getModel(id) {
  const rec = await (await call(`/models/${id}`, { auth: false })).json();
  if (rec.glb) rec.glb = await (await call(`/models/${id}/glb`, { auth: false })).arrayBuffer();
  return rec;
}
