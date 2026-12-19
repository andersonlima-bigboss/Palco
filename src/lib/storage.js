
export const STORAGE_KEY = "palco:library";

/* ---------------------- armazenamento (Claude OU navegador) -------- */
export async function storageGet(key) {
  try {
    if (typeof window !== "undefined" && window.storage && window.storage.get) {
      const r = await window.storage.get(key);
      return r && r.value != null ? r.value : null;
    }
  } catch (e) {}
  try { return window.localStorage.getItem(key); } catch (e) { return null; }
}
export function storageSet(key, val) {
  try {
    if (typeof window !== "undefined" && window.storage && window.storage.set) {
      window.storage.set(key, val).catch(() => {});
      return true;
    }
  } catch (e) {}
  try { window.localStorage.setItem(key, val); return true; } catch (e) { return false; }
}
export function storageWorks() {
  if (typeof window !== "undefined" && window.storage && window.storage.get) return true;
  try {
    const k = "__palco_probe__";
    window.localStorage.setItem(k, "1");
    const ok = window.localStorage.getItem(k) === "1";
    window.localStorage.removeItem(k);
    return ok;
  } catch (e) { return false; }
}

/* ------------------------ mídias (IndexedDB) ---------------------- */
// gravações de áudio/vídeo guardadas no app (blobs grandes não cabem no localStorage)
export const IDB_NAME = "mystage", IDB_STORE = "recordings";
export function idbOpen() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error("sem indexedDB")); return; }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE, { keyPath: "id" }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function idbSaveRec(rec) { const db = await idbOpen(); return new Promise((res, rej) => { const tx = db.transaction(IDB_STORE, "readwrite"); tx.objectStore(IDB_STORE).put(rec); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
export async function idbAllRecs() { const db = await idbOpen(); return new Promise((res, rej) => { const tx = db.transaction(IDB_STORE, "readonly"); const r = tx.objectStore(IDB_STORE).getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error); }); }
export async function idbDeleteRec(id) { const db = await idbOpen(); return new Promise((res, rej) => { const tx = db.transaction(IDB_STORE, "readwrite"); tx.objectStore(IDB_STORE).delete(id); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
