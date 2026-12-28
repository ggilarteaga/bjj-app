// Saves everything on the phone (IndexedDB) and keeps a copy in memory for speed.
export const STORES = ['cards', 'steps', 'details', 'videos', 'variations', 'classes', 'entries', 'answers', 'schedule', 'meta'];
// What a backup holds: everything except settings that belong to this phone.
export const BACKUP_STORES = STORES.filter((s) => s !== 'meta');

let db;
export const mem = Object.fromEntries(STORES.map((s) => [s, new Map()]));

export function open() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open('bjj-app', 1);
    r.onupgradeneeded = () => STORES.forEach((s) => {
      if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' });
    });
    r.onerror = () => fail(r.error);
    r.onsuccess = async () => {
      db = r.result;
      db.onversionchange = () => db.close();
      try { await load(); ok(); } catch (e) { fail(e); }
    };
  });
}

function load() {
  return new Promise((ok, fail) => {
    const t = db.transaction(STORES);
    STORES.forEach((s) => {
      t.objectStore(s).getAll().onsuccess = (e) => { mem[s] = new Map(e.target.result.map((x) => [x.id, x])); };
    });
    t.oncomplete = ok;
    t.onerror = () => fail(t.error);
  });
}

// A batch is saved completely or not at all, so a crash can't leave half a technique.
export function batch() {
  const changes = new Map(STORES.map((s) => [s, new Map()]));
  return {
    get: (s, id) => changes.get(s).get(id) || mem[s].get(id),
    all: (s) => [...new Map([...mem[s], ...changes.get(s)]).values()],
    put(s, rec) { changes.get(s).set(rec.id, rec); return rec; },
    commit() {
      const used = STORES.filter((s) => changes.get(s).size);
      if (!used.length) return Promise.resolve();
      return new Promise((ok, fail) => {
        const t = db.transaction(used, 'readwrite');
        used.forEach((s) => changes.get(s).forEach((rec) => t.objectStore(s).put(rec)));
        t.oncomplete = () => { used.forEach((s) => changes.get(s).forEach((rec, id) => mem[s].set(id, rec))); ok(); };
        t.onerror = t.onabort = () => fail(t.error || new Error('Not saved'));
      });
    },
  };
}

export const getMeta = (id) => mem.meta.get(id)?.value;
export function setMeta(id, value) {
  const b = batch();
  b.put('meta', { id, value });
  return b.commit();
}

// Used by restore and erase: swaps all content in one go.
export function replaceAll(data) {
  return new Promise((ok, fail) => {
    const t = db.transaction(BACKUP_STORES, 'readwrite');
    BACKUP_STORES.forEach((s) => {
      const os = t.objectStore(s);
      os.clear();
      (data[s] || []).forEach((rec) => os.put(rec));
    });
    t.oncomplete = () => { BACKUP_STORES.forEach((s) => { mem[s] = new Map((data[s] || []).map((x) => [x.id, x])); }); ok(); };
    t.onerror = t.onabort = () => fail(t.error || new Error('Not saved'));
  });
}

export const snapshot = () => Object.fromEntries(BACKUP_STORES.map((s) => [s, [...mem[s].values()]]));
