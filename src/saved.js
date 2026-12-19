// The user's generated models, kept in this browser (IndexedDB: downloaded models can be tens of MB).
// A record: { id, title, data } for a diagram, plus detail (phase 6 shapes) or { glb, plan, credit } for a library model.
const open = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open("shik", 2);
    req.onupgradeneeded = (e) => {
      const s = e.oldVersion < 1 ? req.result.createObjectStore("models", { keyPath: "id", autoIncrement: true }) : req.transaction.objectStore("models");
      if (e.oldVersion < 2) s.createIndex("title", "title"); // indexes records saved under version 1 too
    };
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
// A key cursor on the title index reads titles and ids only, never the model files.
export async function listModels() {
  const out = [];
  await run("readonly", (s) => {
    const req = s.index("title").openKeyCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (c) out.push({ id: c.primaryKey, title: c.key }), c.continue();
    };
    return req;
  });
  return out.sort((a, b) => a.id - b.id); // oldest first, like before
}
