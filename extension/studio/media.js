/*
 * Easy Browser Voice Changer — big files kept in this browser (IndexedDB): songs for the music
 * player and your custom page background. Only the Studio page uses these, so they're stored as
 * plain files (no copies sent to other tabs) and never leave your computer.
 */
(() => {
  'use strict';
  const E = (globalThis.EBVC = globalThis.EBVC || {});
  if (E.media) return;

  let dbPromise = null;
  const db = () => (dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('ebvc-media', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('files');
      req.result.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));

  const run = async (store, mode, fn) => {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      let out;
      const req = fn(t.objectStore(store));
      if (req) req.onsuccess = () => { out = req.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Not enough storage space for this file.'));
    });
  };

  E.media = {
    putFile: (id, blob) => run('files', 'readwrite', (s) => s.put(blob, id)),
    getFile: (id) => run('files', 'readonly', (s) => s.get(id)),
    removeFile: (id) => run('files', 'readwrite', (s) => s.delete(id)),
    get: (key) => run('kv', 'readonly', (s) => s.get(key)),
    set: (key, value) => run('kv', 'readwrite', (s) => s.put(value, key)),
  };
})();
