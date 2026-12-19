// The user's generated models, kept in this browser (IndexedDB: downloaded models can be tens of MB).
// A record: { id, title, data } for a diagram, plus detail (phase 6 shapes) or { glb, plan, credit } for a library model.
const open = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open("shik", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("models", { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("models", mode);
    const req = fn(tx.objectStore("models"));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  }).finally(() => db.close());
}

export const saveModel = (rec) => run("readwrite", (s) => s.add(rec));
export const getModel = (id) => run("readonly", (s) => s.get(id));
export const deleteModel = (id) => run("readwrite", (s) => s.delete(id));
// Titles only: the cursor reads one record at a time, so all model files are never in memory together.
export async function listModels() {
  const out = [];
  await run("readonly", (s) => {
    const req = s.openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (c) out.push({ id: c.value.id, title: c.value.title }), c.continue();
    };
    return req;
  });
  return out;
}
