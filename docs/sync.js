/* =========================================================================
   sync.js — Sincronizzazione online (Firebase) per OFFsong.
   Local-first: la UI usa sempre il DB locale (IndexedDB), offline inclusa.
   Firebase si carica SOLO quando c'è rete e la sync è attiva.
   Merge SEMPRE additivo: non cancella mai nulla in locale.

   ACCESSO SOLO SU INVITO (per non esporre pubblicamente testi+accordi):
   - I contenuti (brani/scalette) si LEGGONO solo con un account approvato.
     * admin/editor  -> lettura + scrittura (push)
     * viewer        -> sola lettura (in /members)
     * none          -> loggato ma non ancora approvato (non legge nulla)
   - NIENTE lettura anonima: senza account non si vede alcun brano.
   - Il login anonimo resta attivo SOLO per la landing "Richiedi invito"
     (vedi invite.js), che può solo creare una richiesta, non leggere contenuti.
   ========================================================================= */
import * as db from './db.js';
import { firebaseConfig, FIREBASE_VERSION as V, ADMIN_UID } from './firebase-config.js';

let _fb = null;
const S = {
  enabled: false, ready: false, online: navigator.onLine,
  signedIn: false, role: 'none', email: null, uid: null,
  syncing: false, lastSync: null, lastError: null, dataChanged: false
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

/* Determina il ruolo dell'utente loggato leggendo /editors e /members. */
async function resolveRole(uid){
  if (uid === ADMIN_UID) return 'editor';
  try {
    const { fs, dbInst } = await loadSdk();
    const ed = await fs.getDoc(fs.doc(dbInst, 'editors', uid));
    if (ed.exists()) return 'editor';
    const me = await fs.getDoc(fs.doc(dbInst, 'members', uid));
    if (me.exists()) return 'viewer';
  } catch(e){ /* regole: un non-membro può non riuscire a leggere: resta 'none' */ }
  return 'none';
}

/* ---- Attiva/avvia la sync. NON fa login anonimo: senza account non si legge. ---- */
export async function enableSync(){
  S.enabled = true; db.setPref('syncEnabled', true); emit();
  const { auth, authInst } = await loadSdk();
  auth.onAuthStateChanged(authInst, async (u) => {
    if (!u || u.isAnonymous){
      S.signedIn = false; S.ready = false; S.role = 'none'; S.email = null; S.uid = null;
      emit(); return;
    }
    S.signedIn = true; S.ready = true; S.email = u.email || null; S.uid = u.uid;
    emit();
    S.role = await resolveRole(u.uid);
    emit();
    if (S.role === 'viewer' || S.role === 'editor') syncNow();
  });
  // Firebase ricorda la sessione: un utente già approvato rientra da solo.
  window.addEventListener('online',  () => { S.online = true;  emit(); if (S.signedIn) syncNow(); });
  window.addEventListener('offline', () => { S.online = false; emit(); });
}

export async function disableSync(){
  S.enabled = false; db.setPref('syncEnabled', false);
  try { const { auth, authInst } = await loadSdk(); await auth.signOut(authInst); } catch(e){}
  S.signedIn = false; S.ready = false; S.role = 'none'; S.email = null; S.uid = null; emit();
}

/* ---- Login / logout (email + password di un account invitato) ---- */
export async function signIn(email, password){
  const { auth, authInst } = await loadSdk();
  await auth.signInWithEmailAndPassword(authInst, email, password);
  // onAuthStateChanged risolve ruolo e avvia il sync.
}
export async function signOut(){
  const { auth, authInst } = await loadSdk();
  await auth.signOut(authInst);
}
// Alias retro-compatibili (usati dalla vecchia UI).
export const signInEditor = signIn;
export const signOutEditor = signOut;

/* ---- Invia la password di reset (per far impostare la password a un invitato) ---- */
export async function sendPasswordReset(email){
  const { auth, authInst } = await loadSdk();
  await auth.sendPasswordResetEmail(authInst, email);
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
  if (S.role !== 'viewer' && S.role !== 'editor'){
    S.lastError = 'Accesso non autorizzato: serve un invito.'; emit(); return;
  }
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
