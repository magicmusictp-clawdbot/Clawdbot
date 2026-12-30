/* =========================================================================
   db.js — Archivio locale su dispositivo (IndexedDB)
   Tutto resta sull'iPad: nessuna connessione richiesta.
   ========================================================================= */

const DB_NAME = 'offsong-songs';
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
// ID condiviso stabile: resta uguale tra dispositivi, serve per il merge.
export function sid(){
  return 's-' + Date.now().toString(36) + '-' +
         Math.random().toString(36).slice(2, 8) +
         Math.random().toString(36).slice(2, 6);
}
function normKey(s){ return (s||'').toLowerCase().replace(/\s+/g,' ').trim(); }
export function songMatchKey(song){
  // Chiave per riconoscere "lo stesso brano" quando manca lo shareId.
  return normKey(song.title) + '|' + normKey(song.artist);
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
  if (!song.shareId) song.shareId = sid();   // ID condiviso stabile
  return tx('songs', 'readwrite', os => reqP(os.put(song))).then(() => song);
}

// Trova un brano già in libreria che corrisponda a `incoming`
// (prima per shareId, poi per titolo+artista).
export async function findMatch(incoming){
  const all = await allSongs();
  if (incoming.shareId){
    const byId = all.find(s => s.shareId && s.shareId === incoming.shareId);
    if (byId) return byId;
  }
  const key = songMatchKey(incoming);
  return all.find(s => songMatchKey(s) === key) || null;
}

// Fonde `incoming` nella libreria senza creare doppioni.
// Arricchisce il brano esistente con spartiti/parti nuovi (libreria collaborativa).
// Ritorna { song, action: 'created' | 'merged' | 'enriched' }.
export async function mergeSong(incoming){
  const inc = { ...incoming };
  const existing = await findMatch(inc);
  if (!existing){
    const s = { ...inc };
    s.id = uid();                       // id locale nuovo
    if (!s.shareId) s.shareId = sid();  // mantiene lo shareId se presente
    await putSong(s);
    return { song: s, action: 'created' };
  }
  // Fonde sul brano esistente (non tocco il suo id locale).
  let enriched = false;
  const merged = { ...existing };
  if (!merged.shareId && inc.shareId){ merged.shareId = inc.shareId; }
  // Campi testuali: riempio solo se vuoti.
  for (const f of ['artist','key','bpm','capo']){
    if ((merged[f] === undefined || merged[f] === '' || merged[f] === null) &&
        inc[f] !== undefined && inc[f] !== '' && inc[f] !== null){
      merged[f] = inc[f]; enriched = true;
    }
  }
  // Corpo: se l'esistente è vuoto e l'altro ha testo, lo prendo.
  if (!((merged.body||'').trim()) && (inc.body||'').trim()){
    merged.body = inc.body; enriched = true;
  }
  // Tag: unione.
  const tagSet = new Set([...(merged.tags||[]), ...(inc.tags||[])]);
  if (tagSet.size !== (merged.tags||[]).length){ enriched = true; }
  merged.tags = [...tagSet];
  // Media/spartiti: unione, deduplica per ruolo+nome.
  const media = [...(merged.media||[])];
  const seen = new Set(media.map(m => (m.role||'')+'|'+(m.name||'')+'|'+(m.kind||'')));
  for (const m of (inc.media||[])){
    const k = (m.role||'')+'|'+(m.name||'')+'|'+(m.kind||'');
    if (!seen.has(k)){ media.push({ ...m }); seen.add(k); enriched = true; }
  }
  merged.media = media;
  await putSong(merged);
  return { song: merged, action: enriched ? 'enriched' : 'merged' };
}

// Fonde un pacchetto condiviso (brani + setlist) nella libreria.
// Ritorna un riepilogo { created, enriched, duplicates, setlists }.
export async function mergeBundle(data){
  if (!data || !Array.isArray(data.songs)) throw new Error('File non valido');
  const r = { created:0, enriched:0, duplicates:0, setlists:0 };
  const idMap = {};  // shareId/vecchio-id -> nuovo id locale (per le setlist)
  for (const s of data.songs){
    const oldRef = s.shareId || s.id;
    const res = await mergeSong(s);
    if (oldRef) idMap[oldRef] = res.song.id;
    if (s.id) idMap[s.id] = res.song.id;
    if (res.action === 'created') r.created++;
    else if (res.action === 'enriched') r.enriched++;
    else r.duplicates++;
  }
  // Setlist: rimappo i riferimenti ai brani sui nuovi id locali.
  for (const sl of (data.setlists || [])){
    const items = (sl.songIds || sl.items || []).map(x => idMap[x] || x).filter(Boolean);
    const existing = (await allSetlists()).find(x =>
      (x.name||'').toLowerCase().trim() === (sl.name||'').toLowerCase().trim());
    if (existing){
      const set = new Set([...(existing.songIds||[]), ...items]);
      existing.songIds = [...set];
      // Tonalità proprie (v55): si aggiungono quelle del file, senza toccare quelle già qui.
      if (sl.ownKeys) existing.ownKeys = true;
      if (sl.tones && typeof sl.tones === 'object') existing.tones = { ...sl.tones, ...(existing.tones || {}) };
      await putSetlist(existing);
    } else {
      const fresh = { name: sl.name || 'Scaletta', songIds: items };
      if (sl.ownKeys) fresh.ownKeys = true;
      if (sl.tones && typeof sl.tones === 'object') fresh.tones = { ...sl.tones };
      await putSetlist(fresh);
    }
    r.setlists++;
  }
  return r;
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
  if (!sl.shareId) sl.shareId = sid();   // ID condiviso stabile tra dispositivi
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
    app: 'offsong',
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
