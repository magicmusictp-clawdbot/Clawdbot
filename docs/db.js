/* =========================================================================
   db.js — Archivio locale su dispositivo (IndexedDB)
   Tutto resta sull'iPad: nessuna connessione richiesta.
   ========================================================================= */

const DB_NAME = 'clawdbot-songs';
const DB_VERSION = 1;
let _db = null;

function open(){
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('songs')){
        const s = db.createObjectStore('songs', { keyPath: 'id' });
        s.createIndex('title', 'title', { unique: false });
      }
      if (!db.objectStoreNames.contains('setlists')){
        db.createObjectStore('setlists', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('prefs')){
        db.createObjectStore('prefs', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => { _db = req.result; resolve(_db); };
    req.onerror = () => reject(req.error);
  });
}

function tx(store, mode, fn){
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const os = t.objectStore(store);
    let result;
    Promise.resolve(fn(os)).then(r => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

function reqP(request){
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function uid(){
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// --- Songs ----------------------------------------------------------------
export async function allSongs(){
  const out = await tx('songs', 'readonly', os => reqP(os.getAll()));
  out.sort((a,b) => (a.title||'').localeCompare(b.title||'', 'it', {sensitivity:'base'}));
  return out;
}
export function getSong(id){
  return tx('songs', 'readonly', os => reqP(os.get(id)));
}
export function putSong(song){
  song.modified = Date.now();
  if (!song.created) song.created = song.modified;
  if (!song.id) song.id = uid();
  return tx('songs', 'readwrite', os => reqP(os.put(song))).then(() => song);
}
export function deleteSong(id){
  return tx('songs', 'readwrite', os => reqP(os.delete(id)));
}

// --- Setlists -------------------------------------------------------------
export async function allSetlists(){
  const out = await tx('setlists', 'readonly', os => reqP(os.getAll()));
  out.sort((a,b) => (b.modified||0) - (a.modified||0));
  return out;
}
export function getSetlist(id){
  return tx('setlists', 'readonly', os => reqP(os.get(id)));
}
export function putSetlist(sl){
  sl.modified = Date.now();
  if (!sl.created) sl.created = sl.modified;
  if (!sl.id) sl.id = uid();
  return tx('setlists', 'readwrite', os => reqP(os.put(sl))).then(() => sl);
}
export function deleteSetlist(id){
  return tx('setlists', 'readwrite', os => reqP(os.delete(id)));
}

// --- Preferenze -----------------------------------------------------------
export async function getPref(key, fallback){
  const row = await tx('prefs', 'readonly', os => reqP(os.get(key)));
  return row ? row.value : fallback;
}
export function setPref(key, value){
  return tx('prefs', 'readwrite', os => reqP(os.put({ key, value })));
}

// --- Backup / ripristino --------------------------------------------------
export async function exportAll(){
  const songs = await allSongs();
  const setlists = await allSetlists();
  return {
    app: 'clawdbot',
    format: 1,
    exported: new Date().toISOString(),
    songs,
    setlists
  };
}

export async function importAll(data, { replace = false } = {}){
  if (!data || !Array.isArray(data.songs)) throw new Error('File non valido');
  if (replace){
    await tx('songs', 'readwrite', os => reqP(os.clear()));
    await tx('setlists', 'readwrite', os => reqP(os.clear()));
  }
  let n = 0;
  for (const s of data.songs){ await putSong({ ...s }); n++; }
  for (const sl of (data.setlists || [])){ await putSetlist({ ...sl }); }
  return n;
}

export async function count(){
  const n = await tx('songs', 'readonly', os => reqP(os.count()));
  return n;
}
