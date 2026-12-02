/*
 * Easy Browser Voice Changer — storage.
 * Uses extension storage when running as an extension (shared by the popup, Studio and
 * every website tab). Falls back to IndexedDB + BroadcastChannel when the Studio is
 * opened as a normal web page, so it also works with no extension at all.
 *
 * Keys:
 *   settings        – see EBVC.DEFAULT_SETTINGS
 *   customVoices    – array of voice objects
 *   sounds          – array of { id, name, volume, key } (soundboard index)
 *   sound:<id>      – { mime, data } (base64 audio)
 *   customBackgrounds – array of { id, name } (your own background sounds)
 *   bgsound:<id>    – { mime, data } (base64 audio)
 *   cmd             – { type: 'play'|'stop', id?, n } — broadcast to every live voice changer
 */
(() => {
  'use strict';
  const E = (globalThis.EBVC = globalThis.EBVC || {});
  if (E.store) return;

  const ext = globalThis.browser?.storage?.local ? globalThis.browser
    : globalThis.chrome?.storage?.local ? globalThis.chrome : null;
  E.ext = ext;

  function extensionStore() {
    return {
      isExtension: true,
      get: (keys) => ext.storage.local.get(keys),
      set: (obj) => ext.storage.local.set(obj),
      remove: (keys) => ext.storage.local.remove(keys),
      onChanged(fn) {
        ext.storage.onChanged.addListener((changes, area) => {
          if (area === 'local') fn(changes);
        });
      },
    };
  }

  function webStore() {
    const listeners = new Set();
    const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('ebvc-store') : null;
    let dbPromise = null;
    const db = () => (dbPromise ||= new Promise((resolve, reject) => {
      const req = indexedDB.open('ebvc', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
    const tx = async (mode, fn) => {
      const d = await db();
      return new Promise((resolve, reject) => {
        const t = d.transaction('kv', mode);
        const result = fn(t.objectStore('kv'));
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
    };
    const emit = (changes, broadcast) => {
      for (const fn of listeners) fn(changes);
      if (broadcast) channel?.postMessage(changes);
    };
    if (channel) channel.onmessage = (e) => emit(e.data, false);

    return {
      isExtension: false,
      async get(keys) {
        const out = {};
        await tx('readonly', (s) => {
          if (keys == null) {
            const req = s.openCursor();
            req.onsuccess = () => {
              const c = req.result;
              if (c) { out[c.key] = c.value; c.continue(); }
            };
          } else {
            for (const k of [].concat(keys)) {
              const req = s.get(k);
              req.onsuccess = () => { if (req.result !== undefined) out[k] = req.result; };
            }
          }
        });
        return out;
      },
      async set(obj) {
        await tx('readwrite', (s) => { for (const [k, v] of Object.entries(obj)) s.put(v, k); });
        emit(Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, { newValue: v }])), true);
      },
      async remove(keys) {
        const list = [].concat(keys);
        await tx('readwrite', (s) => { for (const k of list) s.delete(k); });
        emit(Object.fromEntries(list.map((k) => [k, { newValue: undefined }])), true);
      },
      onChanged(fn) { listeners.add(fn); },
    };
  }

  const store = ext ? extensionStore() : webStore();
  E.store = store;

  /* ---------- helpers used by every UI ---------- */

  E.loadState = async () => {
    const r = await store.get(['settings', 'customVoices', 'sounds', 'customBackgrounds']);
    return {
      settings: { ...(E.DEFAULT_SETTINGS || {}), ...(r.settings || {}) },
      customVoices: Array.isArray(r.customVoices) ? r.customVoices : [],
      sounds: Array.isArray(r.sounds) ? r.sounds : [],
      customBackgrounds: Array.isArray(r.customBackgrounds) ? r.customBackgrounds : [],
    };
  };

  /** Merge a patch into settings (read-modify-write so other fields survive). */
  E.updateSettings = async (patch) => {
    const r = await store.get('settings');
    const next = { ...E.DEFAULT_SETTINGS, ...(r.settings || {}), ...patch };
    await store.set({ settings: next });
    return next;
  };

  /** Broadcast a command (play a sound, stop sounds) to every live voice changer. */
  E.sendCommand = (cmd) => store.set({ cmd: { ...cmd, n: E.uid('c') } });

  E.bufferToBase64 = (buffer) => {
    const bytes = new Uint8Array(buffer);
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
  };

  E.base64ToBuffer = (b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  };

  /** Your own background sounds have ids like custombg_…; their audio is stored under bgsound:<id>. */
  E.isCustomBackground = (id) => typeof id === 'string' && id.startsWith('custombg_');
  E.loadBackgroundData = async (id) => {
    const key = `bgsound:${id}`;
    const r = await store.get(key);
    return r[key] ? E.base64ToBuffer(r[key].data) : null;
  };

  E.loadSoundData = async (id) => {
    const key = `sound:${id}`;
    const r = await store.get(key);
    return r[key] ? E.base64ToBuffer(r[key].data) : null;
  };
})();
