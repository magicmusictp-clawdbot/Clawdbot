/* =========================================================================
   sync.js — Sincronizzazione online (Firebase) per OFFsong.
   Local-first: la UI usa sempre il DB locale (IndexedDB), offline inclusa.
   Firebase si carica SOLO quando c'è rete e la sync è attiva.
   Merge SEMPRE additivo: non cancella mai nulla in locale.
   - viewer  : accesso anonimo, sola lettura (pull dal cloud)
   - editor  : login email/password, può caricare (push) sul cloud
   - delete  : solo l'admin (regole lato server), non gestito qui
   ========================================================================= */
import * as db from './db.js';
import { firebaseConfig, FIREBASE_VERSION as V } from './firebase-config.js';

let _fb = null;
const S = {
  enabled: false, ready: false, online: navigator.onLine,
  role: 'viewer', email: null, syncing: false, lastSync: null, lastError: null
};
const listeners = new Set();
export function onSyncState(cb){ listeners.add(cb); cb(S); return () => listeners.delete(cb); }
function emit(){ for (const cb of listeners){ try { cb(S); } catch(e){} } }
export function syncState(){ return { ...S }; }

async function loadSdk(){
  if (_fb) return _fb;
  const base = `https://www.gstatic.com/firebasejs/${V}`;
  const [app, auth, fs] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
    import(`${base}/firebase-firestore.js`)
  ]);
  const application = app.initializeApp(firebaseConfig);
  _fb = { auth, fs, authInst: auth.getAuth(application), dbInst: fs.getFirestore(application) };
  return _fb;
}

/* ---- Attiva/avvia la sync (login anonimo = viewer) ---- */
export async function enableSync(){
  S.enabled = true; db.setPref('syncEnabled', true); emit();
  const { auth, authInst } = await loadSdk();
  auth.onAuthStateChanged(authInst, (u) => {
    S.ready = !!u;
    S.email = u && !u.isAnonymous ? (u.email || null) : null;
    S.role  = u && !u.isAnonymous ? 'editor' : 'viewer';
    emit();
    if (u) syncNow();
  });
  if (!authInst.currentUser){
    try { await auth.signInAnonymously(authInst); }
    catch(e){ S.lastError = 'Auth anonima non abilitata? ' + e.code; emit(); }
  }
  window.addEventListener('online',  () => { S.online = true;  emit(); syncNow(); });
  window.addEventListener('offline', () => { S.online = false; emit(); });
}

export async function disableSync(){
  S.enabled = false; db.setPref('syncEnabled', false);
  try { const { auth, authInst } = await loadSdk(); await auth.signOut(authInst); } catch(e){}
  S.ready = false; S.role = 'viewer'; S.email = null; emit();
}

/* ---- Login editor (email/password) / logout editor ---- */
export async function signInEditor(email, password){
  const { auth, authInst } = await loadSdk();
  await auth.signInWithEmailAndPassword(authInst, email, password);
  await syncNow();
}
export async function signOutEditor(){
  const { auth, authInst } = await loadSdk();
  await auth.signOut(authInst);
  try { await auth.signInAnonymously(authInst); } catch(e){}
}

/* ---- PULL: porta in locale le aggiunte del cloud (additivo) ---- */
async function pullAll(){
  const { fs, dbInst } = await loadSdk();
  const songsSnap = await fs.getDocs(fs.collection(dbInst, 'songs'));
  let n = 0;
  for (const d of songsSnap.docs){
    const x = d.data();
    if (x.deleted) continue;                 // tombstone admin: non cancelliamo in locale in v1
    await db.mergeSong({
      shareId: d.id,
      title: x.title || '', artist: x.artist || '', key: x.key || '',
      bpm: (x.bpm ?? null), capo: x.capo || 0, transpose: 0,
      tags: x.tags || [], media: [], body: x.body || ''
    });
    n++;
  }
  const slSnap = await fs.getDocs(fs.collection(dbInst, 'setlists'));
  const locals = await db.allSetlists();
  for (const d of slSnap.docs){
    const x = d.data(); if (x.deleted) continue;
    const name = (x.name || '').toLowerCase().trim();
    const ex = locals.find(s => (s.name || '').toLowerCase().trim() === name);
    if (ex){
      const set = new Set([...(ex.songIds || []), ...(x.songIds || [])]);
      ex.songIds = [...set]; await db.putSetlist(ex);
    } else {
      await db.putSetlist({ name: x.name || 'Scaletta', songIds: x.songIds || [] });
    }
  }
  return n;
}

/* ---- PUSH: carica la libreria locale sul cloud (solo editor) ---- */
export async function pushAll(onProgress){
  const { fs, dbInst } = await loadSdk();
  const songs = await db.allSongs();
  let i = 0;
  for (const s of songs){
    const ref = fs.doc(dbInst, 'songs', s.shareId);
    await fs.setDoc(ref, {
      title: s.title || '', artist: s.artist || '', key: s.key || '',
      bpm: (s.bpm ?? null), capo: s.capo || 0, tags: s.tags || [],
      body: s.body || '', deleted: false, updatedAt: fs.serverTimestamp()
      // NB: i PDF/allegati NON vanno sul cloud in v1 (piano Spark) — restano in locale.
    }, { merge: true });
    if (onProgress) onProgress(++i, songs.length);
  }
  const sls = await db.allSetlists();
  for (const sl of sls){
    const ref = fs.doc(dbInst, 'setlists', sl.id);
    await fs.setDoc(ref, {
      name: sl.name || '', songIds: sl.songIds || [],
      deleted: false, updatedAt: fs.serverTimestamp()
    }, { merge: true });
  }
  return songs.length;
}

/* ---- Sync: prima scarica (tutti), poi carica (se editor) ---- */
export async function syncNow(){
  if (!S.online || S.syncing) return;
  S.syncing = true; S.lastError = null; S.dataChanged = false; emit();
  try {
    const pulled = await pullAll();
    if (S.role === 'editor'){
      try { await pushAll(); } catch(e){ /* un viewer non può pushare: regole */ }
    }
    S.lastSync = new Date();
    S.dataChanged = pulled > 0;   // segnala alla UI di ridisegnare la libreria
  } catch(e){ S.lastError = e.code || e.message; }
  S.syncing = false; emit();
  S.dataChanged = false;          // one-shot: non ridisegnare agli emit successivi
}

/* ---- Avvio automatico se l'utente aveva attivato la sync ---- */
export async function initSyncIfEnabled(){
  const on = await db.getPref('syncEnabled', false);
  if (on) { try { await enableSync(); } catch(e){ S.lastError = e.message; emit(); } }
}
