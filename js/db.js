/* Surge storage — IndexedDB (big, fast, survives long chats and images) with a safe fallback. */
(() => {
'use strict';
const NAME = 'surge', STORES = ['chats', 'blobs', 'kv'];
let db = null, ok = false;
const mem = {chats: new Map(), blobs: new Map(), kv: new Map()};
const LS = 'surge3.';

function open() {
  return new Promise(res => {
    try {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => STORES.forEach(s => { if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); });
      r.onsuccess = () => { db = r.result; ok = true; db.onversionchange = () => db.close(); res(true); };
      r.onerror = r.onblocked = () => res(false);
    } catch { res(false); }
  });
}
function run(store, mode, fn) {
  return new Promise((res, rej) => {
    try {
      const t = db.transaction(store, mode), s = t.objectStore(store);
      let out; const r = fn(s);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      t.onerror = t.onabort = () => rej(t.error);
    } catch (e) { rej(e); }
  });
}
const clean = c => { const o = {}; for (const k in c) if (k[0] !== '_') o[k] = c[k]; return o; };

const DB = {
  get ok() { return ok; },
  open,
  async get(store, key) {
    if (ok) { try { return await run(store, 'readonly', s => s.get(key)); } catch {} }
    if (store === 'kv') { try { const v = localStorage.getItem(LS + key); return v ? JSON.parse(v) : undefined; } catch {} }
    return mem[store].get(key);
  },
  async put(store, key, val) {
    if (ok) { try { await run(store, 'readwrite', s => s.put(store === 'chats' ? clean(val) : val, key)); return true; } catch (e) { if (e && e.name === 'QuotaExceededError') return false; } }
    mem[store].set(key, val);
    if (store === 'kv' || store === 'chats') { try { localStorage.setItem(LS + store + '.' + key, JSON.stringify(store === 'chats' ? clean(val) : val)); } catch { return false; } }
    return true;
  },
  async putMany(store, entries) {           // [[key,val],...] in one transaction
    if (ok) {
      try { await run(store, 'readwrite', s => { entries.forEach(([k, v]) => s.put(store === 'chats' ? clean(v) : v, k)); }); return true; }
      catch (e) { if (e && e.name === 'QuotaExceededError') return false; }
    }
    for (const [k, v] of entries) await DB.put(store, k, v);
    return true;
  },
  async del(store, key) {
    if (ok) { try { await run(store, 'readwrite', s => s.delete(key)); } catch {} }
    mem[store].delete(key);
    try { localStorage.removeItem(LS + (store === 'kv' ? '' : store + '.') + key); } catch {}
  },
  async all(store) {                         // -> [[key,val],...]
    if (ok) {
      try {
        const keys = await run(store, 'readonly', s => s.getAllKeys());
        const vals = await run(store, 'readonly', s => s.getAll());
        return keys.map((k, i) => [k, vals[i]]);
      } catch {}
    }
    if (store === 'chats') {
      const out = [];
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(LS + 'chats.')) out.push([k.slice(LS.length + 6), JSON.parse(localStorage.getItem(k))]); } } catch {}
      return out;
    }
    return [...mem[store].entries()];
  },
  async clear(store) {
    if (ok) { try { await run(store, 'readwrite', s => s.clear()); } catch {} }
    mem[store].clear();
  },
  async persist() { try { return !!(await navigator.storage?.persist?.()); } catch { return false; } },
  async estimate() { try { return await navigator.storage?.estimate?.(); } catch { return null; } },
};
window.SurgeDB = DB;
})();
