// Signing in leaves the page for GitHub, which would lose a model that was built (and paid for) but not saved yet.
// So it waits in IndexedDB, which has room for a whole 3D file, and this tab picks it up when it comes back.
const WAITING = "shik.unsaved"; // set in this tab only, so another tab's model never turns up here

async function store(mode, use) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open("shik-unsaved", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("model");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("model", mode);
      const req = use(tx.objectStore("model"));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function keepUnsaved(model) {
  const id = crypto.randomUUID();
  await store("readwrite", (s) => (s.clear(), s.put(model, id))); // one at a time: an abandoned one doesn't pile up
  sessionStorage.setItem(WAITING, id);
}

// The model this tab left behind, or null. It's handed over once.
export async function takeUnsaved() {
  const id = sessionStorage.getItem(WAITING);
  if (!id) return null;
  sessionStorage.removeItem(WAITING);
  return (await store("readwrite", (s) => { const got = s.get(id); s.delete(id); return got; })) ?? null;
}
