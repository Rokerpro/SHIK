// Secrets (the Anthropic key, the Sketchfab token) are stored encrypted, never as plain text.
// AES-GCM with a device key the browser makes once and keeps in IndexedDB as non-extractable:
// page scripts can use it to decrypt, but nothing can read the key's bytes or copy it out of the browser.
// So a copied localStorage, a disk dump, a sync or backup tool, or someone looking in devtools sees only ciphertext.
// Limit: code running inside this page (an XSS) could still ask for the secret. The page must decrypt it to call the API.
const PREFIX = "v1:";
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function seal(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // fresh for every write
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text)));
  return PREFIX + b64(iv) + "." + b64(ct);
}

export async function unseal(key, stored) {
  const [iv, ct] = stored.slice(PREFIX.length).split(".").map(unb64);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct));
}

// The device key: made on first use, then read back from IndexedDB.
let device = null;
function deviceKey() {
  return (device ??= new Promise((resolve, reject) => {
    const open = indexedDB.open("shik", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const get = db.transaction("keys").objectStore("keys").get("device");
      get.onerror = () => reject(get.error);
      get.onsuccess = async () => {
        if (get.result) return resolve(get.result);
        try {
          const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
          const put = db.transaction("keys", "readwrite").objectStore("keys").put(key, "device");
          put.onsuccess = () => resolve(key);
          put.onerror = () => reject(put.error);
        } catch (e) {
          reject(e);
        }
      };
    };
  }).catch((e) => ((device = null), Promise.reject(e))));
}

export async function setSecret(name, value) {
  if (!value) return localStorage.removeItem(name);
  localStorage.setItem(name, await seal(await deviceKey(), value));
}

export async function getSecret(name) {
  const stored = localStorage.getItem(name);
  if (!stored) return null;
  if (!stored.startsWith(PREFIX)) return await setSecret(name, stored), stored; // a key saved before encryption: encrypt it now
  try {
    return await unseal(await deviceKey(), stored);
  } catch {
    localStorage.removeItem(name); // device key gone (site data partly cleared): the user pastes the key again
    return null;
  }
}
