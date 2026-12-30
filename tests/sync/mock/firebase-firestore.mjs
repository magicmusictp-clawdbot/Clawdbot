// Firestore finto in memoria, condiviso da tutti i "dispositivi" del test.
let clock = 1000;
export class Timestamp {
  constructor(ms){ this.ms = ms; }
  toMillis(){ return this.ms; }
  static fromMillis(ms){ return new Timestamp(ms); }
}
const SERVER_TS = { __serverTs: true };
export function serverTimestamp(){ return SERVER_TS; }
export const store = new Map();          // path -> data
globalThis.__fsStore = store;
export function getFirestore(){ return {}; }
export function doc(_db, ...seg){ return { path: seg.join('/'), id: seg[seg.length-1] }; }
export function collection(_db, ...seg){ return { path: seg.join('/'), coll: true }; }
export function where(field, op, value){ return { field, op, value }; }
export function query(coll, ...w){ return { ...coll, where: w }; }
function clone(v){
  if (v instanceof Timestamp) return new Timestamp(v.ms);
  if (Array.isArray(v)) return v.map(clone);
  if (v && typeof v === 'object'){ const o = {}; for (const k of Object.keys(v)) o[k] = clone(v[k]); return o; }
  return v;
}
function snap(path, data){ return { id: path.split('/').pop(), exists: () => data !== undefined, data: () => clone(data) }; }
export async function getDoc(ref){ return snap(ref.path, store.get(ref.path)); }
export async function setDoc(ref, data, opts){
  const d = {};
  for (const [k, v] of Object.entries(data)) d[k] = (v === SERVER_TS) ? new Timestamp(++clock) : clone(v);
  const prev = store.get(ref.path);
  // Come le regole F0-2 (ID05): un editor non riscrive una tombstone. Attivo con __fsEnforceTombstones.
  const asAdmin = !!(globalThis.__fsUser && globalThis.__fsUser.admin);   // come le regole: l'admin può
  if (globalThis.__fsEnforceTombstones && !asAdmin && prev && prev.deleted === true && /^(songs|setlists)\/[^/]+$/.test(ref.path)){
    const err = new Error('Missing or insufficient permissions.'); err.code = 'permission-denied'; throw err;
  }
  // merge: Firestore unisce anche DENTRO le mappe; mergeFields: sostituisce interi i campi elencati.
  const deep = (a, b) => { const o = { ...a };
    for (const [k, v] of Object.entries(b)) o[k] = (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Timestamp)
      && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) ? deep(a[k], v) : v;
    return o; };
  if (opts && Array.isArray(opts.mergeFields)){
    const o = { ...(prev || {}) };
    for (const f of opts.mergeFields) if (f in d) o[f] = d[f]; else delete o[f];
    store.set(ref.path, o);
  } else store.set(ref.path, (opts && opts.merge && prev) ? deep(prev, d) : d);
  // Gancio per i test: simula ciò che l'utente fa MENTRE la scrittura è in viaggio.
  if (globalThis.__fsAfterSet) await globalThis.__fsAfterSet(ref.path);
}
export async function getDocs(q){
  const depth = q.path.split('/').length + 1;
  const docs = [];
  for (const [p, data] of store){
    if (!p.startsWith(q.path + '/') || p.split('/').length !== depth) continue;
    let ok = true;
    for (const w of (q.where || [])){
      const v = data[w.field];
      const a = v instanceof Timestamp ? v.ms : v, b = w.value instanceof Timestamp ? w.value.ms : w.value;
      if (w.op === '>' && !(a > b)) ok = false;
      if (w.op === '==' && !(a === b)) ok = false;
    }
    if (ok) docs.push(snap(p, data));
  }
  return { docs };
}
export function onSnapshot(){ return () => {}; }
export function connectFirestoreEmulator(){}
