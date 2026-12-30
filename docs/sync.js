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
import { songFields, sameFields, mergeSongFields, baseFor, unionAttMeta, mergeSetlist } from './syncmerge.js';
import { firebaseConfig, FIREBASE_VERSION as V, ADMIN_UID, ADMIN_EMAIL, ENV, EMULATOR_HOSTS, ENV_OFF_MESSAGE } from './firebase-config.js';

/* L'admin è riconosciuto per UID oppure per email (magicmusictp). */
function isAdminUser(u){
  if (!u) return false;
  if (ADMIN_UID && u.uid === ADMIN_UID) return true;   // solo se un UID è davvero impostato
  const e = (u.email || '').trim().toLowerCase();
  return !!e && e === (ADMIN_EMAIL || '').toLowerCase();
}

let _fb = null;
const S = {
  enabled: false, ready: false, online: navigator.onLine,
  signedIn: false, role: 'none', isAdmin: false, email: null, uid: null,
  syncing: false, lastSync: null, lastError: null, dataChanged: false,
  env: ENV.name               // production | gig | staging | emulator | off (ID01)
};
const listeners = new Set();
export function onSyncState(cb){ listeners.add(cb); cb(S); return () => listeners.delete(cb); }
function emit(){ for (const cb of listeners){ try { cb(S); } catch(e){} } }

/* ---- Avanzamento della sincronizzazione (barra di caricamento) ----
   Canale separato da onSyncState: si aggiorna a ogni brano/blocco e non deve
   far ridisegnare la libreria. P = null (nessun sync) oppure
   { phase, phases, label, done, total, frac, finished }. frac (0..1) è
   l'avanzamento COMPLESSIVO: ogni passo vale una parte uguale. */
let P = null;
const progressListeners = new Set();
export function onSyncProgress(cb){ progressListeners.add(cb); cb(P); return () => progressListeners.delete(cb); }
function setProgress(p){ P = p; for (const cb of progressListeners){ try { cb(P); } catch(e){} } }
/* Crea il contatore di un passo: total(n) quando si conosce il lavoro, tick() per ogni unità. */
function progressStep(phase, phases, label){
  let done = 0, total = 0;
  const send = () => {
    const part = total > 0 ? Math.min(1, done / total) : 0;
    setProgress({ phase, phases, label, done: Math.min(done, total), total, frac: (phase - 1 + part) / phases, finished: false });
  };
  send();
  return {
    total(n){ total = Math.max(0, n | 0); send(); },
    tick(k){ done += (k == null ? 1 : k); send(); },
    finish(){ done = total; setProgress({ phase, phases, label, done: total, total, frac: phase / phases, finished: false }); }
  };
}
export function syncState(){ return { ...S }; }

async function loadSdk(){
  if (_fb) return _fb;
  const base = `https://www.gstatic.com/firebasejs/${V}`;
  const [app, auth, fs] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
    import(`${base}/firebase-firestore.js`)
  ]);
  if (!firebaseConfig) throw new Error(ENV_OFF_MESSAGE);    // copia di prova senza staging
  const application = app.initializeApp(firebaseConfig);
  const authInst = auth.getAuth(application), dbInst = fs.getFirestore(application);
  if (ENV.name === 'emulator'){                              // database finto sul computer
    auth.connectAuthEmulator(authInst, EMULATOR_HOSTS.auth, { disableWarnings: true });
    fs.connectFirestoreEmulator(dbInst, EMULATOR_HOSTS.firestoreHost, EMULATOR_HOSTS.firestorePort);
  }
  _fb = { app, auth, fs, application, authInst, dbInst };
  return _fb;
}

/* Chiave membro = email normalizzata (minuscolo, senza spazi). */
function emailKey(email){ return (email || '').trim().toLowerCase(); }

/* Esegue una promise con un tetto di tempo: se supera ms, rifiuta (così un
   passaggio di rete che si impianta non blocca l'intera operazione). */
function withTimeout(promise, ms, label){
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error((label||'operazione') + ': tempo scaduto')), ms))
  ]);
}

/* Determina il ruolo dell'utente loggato leggendo /editors e /members PER EMAIL. */
async function resolveRole(email){
  const key = emailKey(email);
  if (!key) return 'none';
  try {
    const { fs, dbInst } = await loadSdk();
    const ed = await fs.getDoc(fs.doc(dbInst, 'editors', key));
    if (ed.exists()) return 'editor';
    const me = await fs.getDoc(fs.doc(dbInst, 'members', key));
    if (me.exists()) return 'viewer';
  } catch(e){ /* regole: un non-membro può non riuscire a leggere: resta 'none' */ }
  return 'none';
}

/* ---- Attiva/avvia la sync. NON fa login anonimo: senza account non si legge. ---- */
export async function enableSync(){
  if (!firebaseConfig){ S.lastError = ENV_OFF_MESSAGE; emit(); return; }
  S.enabled = true; db.setPref('syncEnabled', true); emit();
  const { auth, authInst } = await loadSdk();
  auth.onAuthStateChanged(authInst, async (u) => {
    if (!u || u.isAnonymous){
      S.signedIn = false; S.ready = false; S.role = 'none'; S.isAdmin = false; S.email = null; S.uid = null;
      stopLive(); emit(); return;
    }
    S.signedIn = true; S.ready = true; S.email = u.email || null; S.uid = u.uid;
    S.isAdmin = isAdminUser(u);
    emit();
    S.role = S.isAdmin ? 'editor' : await resolveRole(u.email);
    emit();
    if (S.role === 'viewer' || S.role === 'editor'){ syncNow(); startLive(); }
  });
  // Firebase ricorda la sessione: un utente già approvato rientra da solo.
  window.addEventListener('online',  () => { S.online = true;  emit(); if (S.signedIn){ syncNow(); startLive(); } });
  window.addEventListener('offline', () => { S.online = false; emit(); });
}

export async function disableSync(){
  S.enabled = false; db.setPref('syncEnabled', false);
  try { const { auth, authInst } = await loadSdk(); await auth.signOut(authInst); } catch(e){}
  S.signedIn = false; S.ready = false; S.role = 'none'; S.isAdmin = false; S.email = null; S.uid = null; emit();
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

/* =========================================================================
   LIVE — "Notifica alla band" (segnale realtime tra i dispositivi)
   Durante la serata tutti hanno l'app aperta: un membro apre un brano e lo
   "lancia" alla band; gli altri ricevono un avviso persistente e, toccandolo,
   aprono quel brano NELLA LORO vista predefinita (cantante→accordi, musicista→
   spartito). Trasporto: un singolo documento /live/now su cui tutti ascoltano
   in tempo reale (onSnapshot). Costo minimo: 1 scrittura per lancio.
   ========================================================================= */
let liveCb = null, liveUnsub = null, liveBaseline = null, liveSelfId = null;

/* La UI registra qui il gestore del segnale in arrivo. */
export function onLiveSignal(cb){ liveCb = cb; return () => { if (liveCb === cb) liveCb = null; }; }

/* Attiva l'ascolto realtime del segnale (idempotente). */
async function startLive(){
  if (liveUnsub) return;
  try {
    const { fs, dbInst } = await loadSdk();
    const ref = fs.doc(dbInst, 'live', 'now');
    liveBaseline = null;   // il primo snapshot fissa la linea di base: NON mostra il segnale preesistente
    liveUnsub = fs.onSnapshot(ref, (snap) => {
      if (!snap.exists()) return;
      const x = snap.data() || {};
      const id = x.id || '';
      if (liveBaseline === null){ liveBaseline = id; return; }   // segnale già presente all'avvio: ignora
      if (!id || id === liveBaseline) return;
      liveBaseline = id;
      if (id === liveSelfId) return;                             // l'ho lanciato io: niente avviso a me stesso
      const from = emailKey(x.byEmail || '');
      if (from && from === emailKey(S.email)) return;            // doppia sicurezza sul mittente
      if (liveCb){
        try {
          liveCb({ shareId: x.songShareId || '', title: x.title || '',
                   byEmail: x.byEmail || '', byName: x.byName || '' });
        } catch(e){}
      }
    }, (_err) => { /* permessi/offline: ignora, si riattiva al prossimo login/online */ });
  } catch(e){ /* SDK non caricabile adesso: riprova al prossimo online */ }
}
function stopLive(){
  if (liveUnsub){ try { liveUnsub(); } catch(e){} liveUnsub = null; }
  liveBaseline = null;
}

/* Lancia un brano alla band. Scrive /live/now (sovrascrive il precedente). */
export async function sendLive(song){
  if (!song || !song.shareId) throw new Error('Brano non ancora sincronizzato');
  if (!S.online) throw new Error('Sei offline');
  if (!S.signedIn) throw new Error('Accedi per usare le notifiche');
  const { fs, dbInst } = await loadSdk();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  liveSelfId = id;
  await withTimeout(fs.setDoc(fs.doc(dbInst, 'live', 'now'), {
    id,
    songShareId: song.shareId,
    title: song.title || '',
    byEmail: S.email || '',
    byName: (S.email || '').split('@')[0] || '',
    at: fs.serverTimestamp()
  }), 9000, 'notifica');
  return true;
}

/* Dimensione di un blocco allegato (caratteri base64). Un documento Firestore
   sta sotto 1 MiB: 700k caratteri lasciano margine abbondante. */
const ATT_CHUNK = 700000;

/* Scarica gli allegati del cloud che mancano in locale. Ritorna true se il brano è cambiato.
   Un allegato che non si riesce a scaricare viene ritentato al massimo ATT_MAX_TRIES sync. */
const ATT_MAX_TRIES = 3;
/* Allegati del cloud che mancano in locale e che vanno ancora tentati. */
function missingAtts(local, att){
  const media = local.media || [];
  const tries = local.attTries || {};
  const sig = m => (m.role||'') + '|' + (m.name||'') + '|' + (m.kind||'');
  return (att || []).filter(a => a && a.id
    && !media.some(m => m.id === a.id || sig(m) === sig(a))
    && (tries[a.id] || 0) < ATT_MAX_TRIES);
}
async function fetchMissingAtts(fs, dbInst, local, shareId, att, onChunk){
  let changed = false;
  local.media = local.media || [];
  for (const a of missingAtts(local, att)){
    local.attTries = local.attTries || {};
    let dataUrl = null;
    try { dataUrl = await downloadAttachment(fs, dbInst, shareId, a, onChunk); } catch(e){ dataUrl = null; }
    if (dataUrl){
      local.media.push({ id: a.id, role: a.role||'', kind: a.kind||'image',
        name: a.name||'', mime: a.mime||'', dataUrl, cloud: true, nchunks: a.nchunks||0 });
      delete local.attTries[a.id];
    } else {
      local.attTries[a.id] = (local.attTries[a.id] || 0) + 1;
    }
    changed = true;
  }
  return changed;
}

/* Scarica un allegato dai suoi blocchi e ricompone il dataUrl. */
async function downloadAttachment(fs, dbInst, shareId, a, onChunk){
  let dataUrl = '';
  const n = a.nchunks || 0;
  for (let i = 0; i < n; i++){
    const c = await fs.getDoc(fs.doc(dbInst, 'songs', shareId, 'attachments', a.id, 'chunks', String(i)));
    if (!c.exists()) return null;               // blocco mancante: riprova al prossimo sync
    dataUrl += (c.data().d || '');
    if (onChunk) onChunk();
  }
  return dataUrl || null;
}

/* =========================================================================
   FIRME DI SINCRONIZZAZIONE
   Il piano gratuito di Firestore ha quote giornaliere (letture/scritture).
   Per non sprecarle, leggiamo e scriviamo SOLO ciò che è cambiato davvero:
   - ogni brano ha una "firma" (hash dei campi sincronizzati); se la firma
     locale coincide con l'ultima nota, il brano NON viene riscritto;
   - il PULL usa un segnalibro temporale (updatedAt) e scarica solo i
     documenti modificati dopo l'ultimo sync.
   ========================================================================= */
function hashStr(str){
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++){
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
function normTags(t){ return Array.isArray(t) ? [...t].map(x => String(x)).sort() : []; }
/* Firma del brano LOCALE (deve combaciare con quella del cloud quando il
   contenuto è uguale). Gli allegati contano per id. */
function songSigLocal(s){
  // Allegati presenti qui + quelli che il cloud ha già (anche se il download non è ancora
  // riuscito): un allegato mancante NON è una modifica locale da ricaricare.
  const ids = new Set((s.media || []).filter(m => m && m.dataUrl).map(m => m.id || '').filter(Boolean));
  for (const a of (s.cloudAtt || [])) if (a && a.id) ids.add(a.id);
  const atts = [...ids].sort();
  return hashStr(JSON.stringify([s.title||'', s.artist||'', s.key||'', (s.bpm ?? null),
    s.capo||0, s.transpose||0, normTags(s.tags), s.body||'', atts]));
}
/* Firma del brano sul CLOUD (stessa normalizzazione). */
function songSigCloud(x){
  const atts = (Array.isArray(x.att) ? x.att : []).map(a => (a && a.id) || '').filter(Boolean).sort();
  return hashStr(JSON.stringify([x.title||'', x.artist||'', x.key||'', (x.bpm ?? null),
    x.capo||0, x.transpose||0, normTags(x.tags), x.body||'', atts]));
}
/* Tonalità proprie di un repertorio (v55): ownKeys = attive; tones = { shareId brano: Tono }.
   Entrano nella firma SOLO se usate: per tutti gli altri repertori la firma resta quella di
   prima, così l'aggiornamento non fa ricaricare nulla e non crea falsi «cambiato in entrambi». */
function cleanTones(t){
  const out = {};
  if (t && typeof t === 'object') for (const [k, v] of Object.entries(t)){
    const n = Math.round(Number(v));
    if (k && Number.isFinite(n)) out[k] = n;
  }
  return out;
}
function tonesSig(ownKeys, tones){
  const arr = Object.entries(cleanTones(tones)).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  return (ownKeys || arr.length) ? [ownKeys ? 1 : 0, arr] : null;
}
function setlistSigLocal(sl, idToShare){
  const ids = (sl.songIds || []).map(id => idToShare.get(id) || id);
  const sig = [sl.name||'', sl.kind||'', ids];
  const t = tonesSig(!!sl.ownKeys, sl.tones); if (t) sig.push(...t);
  return hashStr(JSON.stringify(sig));
}
function setlistSigCloud(x){
  const sig = [x.name||'', x.kind||'', (x.songIds || [])];
  const t = tonesSig(!!x.ownKeys, x.tones); if (t) sig.push(...t);
  return hashStr(JSON.stringify(sig));
}
function tsMillis(ts){ return (ts && typeof ts.toMillis === 'function') ? ts.toMillis() : 0; }

/* ---- PULL: porta in locale SOLO i documenti modificati dall'ultimo sync ---- */
async function pullAll(prog){
  // prog = { phases } per la barra: passo 1 brani e repertori, passo 2 spartiti.
  const phases = (prog && prog.phases) || 0;
  const step1 = phases ? progressStep(1, phases, 'Scarico brani e repertori') : null;
  const { fs, dbInst } = await loadSdk();
  // Segnalibro: scarica solo i brani con updatedAt più recente dell'ultimo pull.
  const wm = Number(await db.getPref('pullWatermark', 0)) || 0;
  let maxTs = wm;
  let songsSnap;
  if (wm > 0 && fs.query && fs.where && fs.Timestamp){
    songsSnap = await fs.getDocs(fs.query(
      fs.collection(dbInst, 'songs'),
      fs.where('updatedAt', '>', fs.Timestamp.fromMillis(wm))));
  } else {
    songsSnap = await fs.getDocs(fs.collection(dbInst, 'songs'));   // primo sync: tutto
  }
  let n = 0;
  // Indice locale per shareId (una sola lettura dell'archivio, non una per documento).
  const byShare = new Map();
  for (const s of await db.allSongs()){ if (s.shareId) byShare.set(s.shareId, s); }
  const processed = new Set();
  const attJobs = [];                        // allegati da scaricare dopo (passo 2 della barra)
  if (step1) step1.total(songsSnap.docs.length + 1);   // +1 = i repertori
  for (const d of songsSnap.docs){
    if (step1) step1.tick();
    const x = d.data();
    const ts = tsMillis(x.updatedAt);
    if (ts > maxTs) maxTs = ts;
    if (x.deleted){                          // tombstone admin: rimuovi anche in locale
      const hit = byShare.get(d.id);
      if (hit){ await db.deleteSong(hit.id); byShare.delete(d.id); }
      continue;
    }
    const cloudF = songFields(x);
    const cloudSig = songSigCloud(x);
    let local = byShare.get(d.id);
    let created = false;
    if (!local){
      // Non c'è per shareId: crea, oppure aggancia un brano con lo stesso titolo+artista.
      const res = await db.mergeSong({ shareId: d.id, ...cloudF, media: [] });
      local = res.song;
      created = res.action === 'created';
      if (local.shareId === d.id) byShare.set(d.id, local);
    }
    if (local.shareId === d.id){
      if (created){
        local.syncBase = cloudF;
      } else {
        // Fusione a 3 vie: niente più "vince chi carica per ultimo".
        const base = baseFor(local, songSigLocal(local));
        const m = mergeSongFields(songFields(local), cloudF, base);
        Object.assign(local, m.result);
        if (m.conflicts.length){
          // Cambiato sia qui sia sul cloud: tengo la versione locale, conservo quella del cloud
          // e NON carico questo brano finché l'utente non sceglie (vedi resolveConflict).
          local.conflict = { fields: m.conflicts, cloud: cloudF, cloudSig, at: Date.now() };
        } else {
          delete local.conflict;
          local.syncBase = cloudF;           // la nuova base è lo stato attuale del cloud
        }
      }
      // Firma del cloud: se il locale coincide, il push salta il brano; se il locale ha
      // modifiche proprie (fuse sopra), il push le carica.
      if (!local.conflict) local.syncSig = cloudSig;
    }
    // Elenco allegati del cloud (solo per il brano agganciato a QUESTO documento).
    const att = Array.isArray(x.att) ? x.att : [];
    if (local.shareId === d.id) local.cloudAtt = att.map(a => a && ({ id: a.id, role: a.role||'', kind: a.kind||'image',
      name: a.name||'', mime: a.mime||'', size: a.size||0, nchunks: a.nchunks||0 })).filter(a => a && a.id);
    // Allegati (PDF/immagini): quelli non ancora presenti in locale si scaricano
    // dopo testi e repertori (unione, mai rimozione). cloudAtt è già salvato qui sotto,
    // così se il download si interrompe il prossimo sync li riprova.
    attJobs.push({ local, shareId: d.id, att });
    processed.add(d.id);
    await db.putSong(local);
    n++;
  }
  // Riprova gli allegati non scaricati in precedenza (al massimo ATT_MAX_TRIES volte ciascuno).
  for (const local of byShare.values()){
    if (processed.has(local.shareId) || !(local.cloudAtt || []).length) continue;
    attJobs.push({ local, shareId: local.shareId, att: local.cloudAtt });
  }
  // Avanza il segnalibro (solo se abbiamo visto qualcosa di più recente).
  if (maxTs > wm) await db.setPref('pullWatermark', maxTs);
  // Repertori: identità stabile = shareId (= id del documento sul cloud).
  const songsAll = await db.allSongs();
  const shareToId = new Map(songsAll.filter(s => s.shareId).map(s => [s.shareId, s.id]));
  const mapRefs = arr => (arr || []).map(ref => shareToId.get(ref) || ref);
  const idToShare = new Map(songsAll.map(s => [s.id, s.shareId]));
  const slSnap = await fs.getDocs(fs.collection(dbInst, 'setlists'));
  const delSet = new Set(await db.getPref('deletedSetlists', []));
  let delChanged = false;
  const low = s => (s || '').toLowerCase().trim();
  for (const d of slSnap.docs){
    const x = d.data();
    const sid = d.id;                          // shareId del repertorio
    const locals = await db.allSetlists();
    if (x.deleted){
      if (!delSet.has(sid)){ delSet.add(sid); delChanged = true; }
      // rimuovi la copia locale: per shareId, oppure per nome (documenti vecchi senza shareId)
      for (const s of locals){
        if (s.shareId === sid || (!s.shareId && low(s.name) === low(x.name))) await db.deleteSetlist(s.id);
      }
      continue;
    }
    if (delSet.has(sid)) continue;             // già eliminato localmente: ignora
    const incoming = mapRefs(x.songIds);
    const kind = x.kind || '';
    let ex = locals.find(s => s.shareId === sid) || locals.find(s => !s.shareId && low(s.name) === low(x.name));
    if (ex){
      if (!ex.shareId) ex.shareId = sid;       // aggancia l'id stabile ai vecchi repertori
      const cloudSig = setlistSigCloud(x);
      const r = mergeSetlist({
        kind: kind || ex.kind || '',
        localSig: setlistSigLocal(ex, idToShare), cloudSig, baseSig: ex.syncSig || '',
        isEditor: S.role === 'editor', localIds: ex.songIds || [], cloudIds: incoming
      });
      if (r.action === 'same' || r.action === 'cloud'){
        if (r.action === 'cloud'){
          ex.name = x.name || ex.name; ex.songIds = incoming;
          if (kind) ex.kind = kind;
          ex.ownKeys = !!x.ownKeys; ex.tones = cleanTones(x.tones);
        }
        ex.syncSig = cloudSig;                 // allineata al cloud
      } else if (r.action === 'union'){
        ex.songIds = r.songIds;                // cambiata in entrambi: il push carica l'unione
        if (kind) ex.kind = kind;
        ex.ownKeys = !!(ex.ownKeys || x.ownKeys);                    // toni: valgono quelli di qui
        ex.tones = { ...cleanTones(x.tones), ...cleanTones(ex.tones) };
      }
      // 'keep': modificata solo qui (o scaletta cambiata in entrambi): la carica il push.
      await db.putSetlist(ex);
    } else {
      await db.putSetlist({ shareId: sid, name: x.name || 'Repertorio', songIds: incoming,
        kind: kind || undefined, ownKeys: !!x.ownKeys, tones: cleanTones(x.tones), syncSig: setlistSigCloud(x) });
    }
  }
  if (delChanged) await db.setPref('deletedSetlists', [...delSet]);
  if (step1) step1.finish();
  // Testi e repertori sono già in locale: la libreria li mostra subito, senza
  // aspettare gli spartiti (che su un iPad nuovo possono richiedere minuti).
  if (n > 0){ S.dataChanged = true; emit(); S.dataChanged = false; }
  // Passo 2: spartiti e immagini mancanti, contati a blocchi (i PDF grandi sono la parte lenta).
  const todo = attJobs.filter(j => missingAtts(j.local, j.att).length);
  const step2 = phases ? progressStep(2, phases, 'Scarico spartiti e immagini') : null;
  if (step2) step2.total(todo.reduce((t, j) => t + missingAtts(j.local, j.att)
    .reduce((u, a) => u + Math.max(1, a.nchunks || 0), 0), 0));
  for (const j of todo){
    if (await fetchMissingAtts(fs, dbInst, j.local, j.shareId, j.att, step2 ? () => step2.tick() : null))
      await db.putSong(j.local);
  }
  if (step2) step2.finish();
  return n;
}

/* Le regole (F0-2, ID05) vietano agli editor di riscrivere una tombstone: chi ha una vecchia
   copia offline riceve permission-denied. Se il documento è davvero cancellato sul cloud
   ritorna true (il chiamante allinea il locale e prosegue); qualsiasi altro errore va rilanciato. */
async function deniedByTombstone(fs, ref, e){
  if (!e || e.code !== 'permission-denied') return false;
  try { const snap = await fs.getDoc(ref); return snap.exists() && !!(snap.data() || {}).deleted; }
  catch(_){ return false; }
}

/* ---- PUSH: carica la libreria locale sul cloud (solo editor) ---- */
/* prog.standalone: caricamento lanciato da solo (pulsante «Carica la mia libreria»):
   la barra si chiude qui, a fine lavoro o in caso di errore. */
export async function pushAll(onProgress, prog){
  if (!(prog && prog.standalone)) return pushAllInner(onProgress, prog);
  let ok = false;
  try { const r = await pushAllInner(onProgress, prog); ok = true; return r; }
  finally {
    setProgress(ok ? { phase: 1, phases: 1, label: 'Caricamento completato', done: 1, total: 1, frac: 1, finished: true } : null);
    setProgress(null);
  }
}
async function pushAllInner(onProgress, prog){
  const { fs, dbInst } = await loadSdk();
  const songs = await db.allSongs();
  const idToShare = new Map(songs.map(s => [s.id, s.shareId]));
  let i = 0, pushed = 0;
  // Assegna un id a ogni allegato PRIMA della firma (un allegato nuovo deve
  // cambiare la firma e quindi farsi caricare).
  const newIds = new Set();
  for (const s of songs){
    for (const m of (s.media || [])){ if (m && m.dataUrl && !m.id){ m.id = db.uid(); newIds.add(s.id); } }
  }
  // Barra: conta solo il lavoro vero (brani cambiati + blocchi dei loro allegati nuovi + repertori cambiati).
  const step = (prog && prog.phases) ? progressStep(prog.phase || 1, prog.phases, 'Carico le modifiche') : null;
  if (step){
    let units = 0;
    for (const s of songs){
      if (s.conflict || (s.syncSig === songSigLocal(s) && !newIds.has(s.id))) continue;
      units += 1;
      for (const m of (s.media || [])) if (m && m.dataUrl && !m.cloud) units += Math.ceil(m.dataUrl.length / ATT_CHUNK);
    }
    for (const sl of await db.allSetlists()) if (!sl.shareId || sl.syncSig !== setlistSigLocal(sl, idToShare)) units += 1;
    step.total(units);
  }
  for (const s of songs){
    const localChanged = newIds.has(s.id);

    // In conflitto: non sovrascrivere il cloud finché l'utente non sceglie la versione.
    if (s.conflict){ if (onProgress) onProgress(++i, songs.length); continue; }

    const sig = songSigLocal(s);
    if (s.syncSig === sig && !localChanged){      // INVARIATO: nessuna scrittura
      if (onProgress) onProgress(++i, songs.length);
      continue;
    }

    const ref = fs.doc(dbInst, 'songs', s.shareId);
    try {
      await fs.setDoc(ref, {
        title: s.title || '', artist: s.artist || '', key: s.key || '',
        bpm: (s.bpm ?? null), capo: s.capo || 0, transpose: s.transpose || 0, tags: s.tags || [],
        body: s.body || '', deleted: false, updatedAt: fs.serverTimestamp()
      }, { merge: true });
    } catch(e){
      // Cancellato dall'admin mentre questa copia era offline: si allinea, non si resuscita.
      if (await deniedByTombstone(fs, ref, e)){ await db.deleteSong(s.id); if (onProgress) onProgress(++i, songs.length); continue; }
      throw e;
    }
    pushed++;
    if (step) step.tick();

    // Allegati (PDF/immagini) su Firestore, a blocchi. Carica solo i nuovi.
    const media = s.media || [];
    let attFailed = false;
    if (media.length){
      const attMeta = [];
      for (const m of media){
        if (!m.dataUrl) continue;
        const meta = { id: m.id, role: m.role||'', kind: m.kind||'image',
          name: m.name||'', mime: m.mime||'', size: m.dataUrl.length };
        if (!m.cloud){
          try {
            const parts = [];
            for (let p = 0; p < m.dataUrl.length; p += ATT_CHUNK) parts.push(m.dataUrl.slice(p, p + ATT_CHUNK));
            for (let c = 0; c < parts.length; c++){
              await fs.setDoc(fs.doc(dbInst, 'songs', s.shareId, 'attachments', m.id, 'chunks', String(c)), { d: parts[c] });
              if (step) step.tick();
            }
            await fs.setDoc(fs.doc(dbInst, 'songs', s.shareId, 'attachments', m.id),
              { ...meta, nchunks: parts.length, updatedAt: fs.serverTimestamp() });
            m.cloud = true; m.nchunks = parts.length;
            meta.nchunks = parts.length;
            attMeta.push(meta);
          } catch(e){ attFailed = true; /* riprova al prossimo sync */ }
        } else {
          meta.nchunks = m.nchunks || Math.ceil(m.dataUrl.length / ATT_CHUNK);
          attMeta.push(meta);
        }
      }
      // Elenco allegati sul documento del brano (solo metadati): così gli altri sanno cosa scaricare.
      // Unione con quelli già sul cloud: un allegato non scaricato qui non deve sparire per tutti.
      await fs.setDoc(ref, { att: unionAttMeta(attMeta, s.cloudAtt) }, { merge: true });
    }

    // Salva la firma SOLO se tutto è andato (così un allegato fallito riprova).
    if (!attFailed) s.syncSig = sig;
    s.syncBase = songFields(s);   // il cloud ora ha questi campi: è la base del prossimo merge
    await db.putSong(s);   // salva id/flag allegati (e la firma, se impostata)
    if (onProgress) onProgress(++i, songs.length);
  }
  const sls = await db.allSetlists();
  const delSet = new Set(await db.getPref('deletedSetlists', []));   // shareId eliminati: non resuscitarli
  let delChanged = false;
  for (const sl of sls){
    if (!sl.shareId){ sl.shareId = db.sid(); await db.putSetlist(sl); }
    if (delSet.has(sl.shareId)) continue;                            // repertorio eliminato: non ricaricarlo
    const sig = setlistSigLocal(sl, idToShare);
    if (sl.syncSig === sig) continue;                                // INVARIATO: nessuna scrittura
    const r = fs.doc(dbInst, 'setlists', sl.shareId);
    try {
      await fs.setDoc(r, {
        name: sl.name || '',
        kind: sl.kind || '',
        songIds: (sl.songIds || []).map(id => idToShare.get(id) || id),  // id locale -> shareId
        ownKeys: !!sl.ownKeys, tones: cleanTones(sl.tones),             // tonalità proprie (v55)
        deleted: false, updatedAt: fs.serverTimestamp()
        // mergeFields e non merge: con merge Firestore UNISCE le mappe, e un tono tolto qui
        // resterebbe sul cloud. Così ogni campo elencato si sostituisce intero, gli altri restano.
      }, { mergeFields: ['name', 'kind', 'songIds', 'ownKeys', 'tones', 'deleted', 'updatedAt'] });
    } catch(e){
      if (await deniedByTombstone(fs, r, e)){
        delSet.add(sl.shareId); delChanged = true;
        await db.deleteSetlist(sl.id);
        continue;
      }
      throw e;
    }
    // Il cloud ora ha la versione «sig». Rileggi il record: se nel frattempo (sync automatico
    // mentre l'utente aggiunge brani) è cambiato, NON sovrascriverlo con la copia letta prima;
    // la firma resta quella caricata, così il prossimo push manda la modifica nuova.
    const cur = await db.getSetlist(sl.id);
    if (cur){ cur.syncSig = sig; await db.putSetlist(cur); }
    pushed++;
    if (step) step.tick();
  }
  if (delChanged) await db.setPref('deletedSetlists', [...delSet]);
  if (step) step.finish();
  return pushed;
}

/* Risolve un conflitto di un brano.
   choice = 'cloud' -> prende la versione del cloud;  'mine' -> tiene quella di questo
   dispositivo (per un editor viene caricata al prossimo sync e diventa quella di tutti). */
export async function resolveConflict(songId, choice){
  const s = await db.getSong(songId);
  if (!s || !s.conflict) return false;
  const c = s.conflict;
  if (choice === 'cloud') Object.assign(s, c.cloud);
  s.syncBase = c.cloud;          // base = ciò che c'è ora sul cloud
  s.syncSig = c.cloudSig;        // 'mine': la firma locale differisce -> il push la carica
  delete s.conflict;
  await db.putSong(s);
  if (S.online && S.role === 'editor'){ syncNow(); }
  return true;
}

/* Invia subito al cloud il TONO/CAPO di un brano (per salvarlo per tutti). */
export async function pushSongNow(song){
  try {
    if (!S.online || S.role !== 'editor' || !song || !song.shareId) return;
    const { fs, dbInst } = await loadSdk();
    await fs.setDoc(fs.doc(dbInst, 'songs', song.shareId),
      { capo: song.capo || 0, transpose: song.transpose || 0, updatedAt: fs.serverTimestamp() },
      { merge: true });
  } catch(e){ /* non bloccante: andrà al prossimo sync completo */ }
}

/* ---- Sync: prima scarica (tutti), poi carica le modifiche (se editor) ---- */
let _syncStart = 0;
export async function syncNow(){
  if (!S.online) return;
  // Protezione anti-blocco: se un sync precedente si è impuntato (>90s), riparti.
  if (S.syncing && (Date.now() - _syncStart) < 90000) return;
  S.syncing = true; _syncStart = Date.now(); S.lastError = null; S.dataChanged = false; emit();
  const phases = S.role === 'editor' ? 3 : 2;
  let ok = false;
  try {
    const pulled = await pullAll({ phases });
    // Lo SCARICAMENTO è andato: aggiorna subito l'orario (è ciò che conta per vedere i contenuti).
    S.lastSync = new Date();
    S.dataChanged = pulled > 0;   // segnala alla UI di ridisegnare la libreria
    emit();
    if (S.role === 'editor'){
      try { await pushAll(null, { phase: 3, phases }); S.lastSync = new Date(); ok = true; }
      catch(e){ S.lastError = 'Caricamento non completato: ' + (e.code || e.message); }
    } else ok = true;
  } catch(e){ S.lastError = e.code || e.message; }
  // Fine: la barra mostra «completata» (o sparisce se c'è stato un errore).
  setProgress(ok ? { phase: phases, phases, label: 'Sincronizzazione completata', done: 1, total: 1, frac: 1, finished: true } : null);
  setProgress(null);
  S.syncing = false; emit();
  S.dataChanged = false;          // one-shot: non ridisegnare agli emit successivi
}

/* =========================================================================
   FUNZIONI ADMIN (solo per l'account admin — le regole lo impongono lato server)
   ========================================================================= */

/* È admin la sessione attuale? (per UID o per email) */
export function amAdmin(){
  return S.isAdmin;
}

/* Elimina un BRANO dal cloud (tombstone): sparisce anche sugli altri al sync.
   Solo l'admin (le regole lo impongono). */
export async function deleteSongShared(shareId){
  if (!shareId) return;
  const { fs, dbInst, authInst } = await loadSdk();
  if (!isAdminUser(authInst.currentUser)) throw new Error('Solo l’admin può eliminare dall’archivio condiviso.');
  await fs.setDoc(fs.doc(dbInst, 'songs', shareId), { deleted: true, updatedAt: fs.serverTimestamp() }, { merge: true });
}

/* RIPRISTINO DELLA BAND DA UN BACKUP (editor/admin, online).
   Reimportare un backup con "Importa" NON basta: il file porta con sé la firma di sync del
   giorno del backup, quindi il brano non viene ricaricato e il cloud resta com'è.
   Qui invece: 1) si scarica lo stato attuale del cloud (diventa la base),
   2) testo e dati dei brani del backup si applicano come una modifica normale,
   3) si carica tutto. Brani eliminati nel frattempo: si ripristinano dal cestino.
   Gli allegati non si perdono: le modifiche non li cancellano mai dal cloud. */
export async function restoreLibraryFromBackup(data){
  if (!S.online || S.role !== 'editor') throw new Error('Serve un editor collegato a internet.');
  if (!data || !Array.isArray(data.songs)) throw new Error('File non valido: manca l\'elenco dei brani.');
  await pullAll();                                          // base = cloud di adesso
  const locals = await db.allSongs();
  const byShare = new Map(locals.filter(s => s.shareId).map(s => [s.shareId, s]));
  const backupIdToShare = new Map(data.songs.map(b => [b.id, b.shareId]));
  const r = { restored: 0, same: 0, missing: [], setlists: 0 };
  for (const b of data.songs){
    const l = b.shareId && byShare.get(b.shareId);
    if (!l){ r.missing.push(b.title || '?'); continue; }
    const bf = songFields(b);
    if (l.conflict){ l.syncBase = l.conflict.cloud; l.syncSig = l.conflict.cloudSig; delete l.conflict; }
    if (sameFields(songFields(l), bf)){ await db.putSong(l); r.same++; continue; }
    Object.assign(l, bf);
    await db.putSong(l); r.restored++;
  }
  // Repertori e scalette: ordine dei brani come nel backup (per shareId).
  const localIdOf = new Map([...byShare].map(([sh, s]) => [sh, s.id]));
  const sls = await db.allSetlists();
  for (const bs of (data.setlists || [])){
    const l = bs.shareId && sls.find(x => x.shareId === bs.shareId);
    if (!l) continue;
    const ids = (bs.songIds || []).map(id => localIdOf.get(backupIdToShare.get(id) || id)).filter(Boolean);
    // Tonalità proprie (v55): come nel backup (solo se il backup le ha).
    const hasT = 'ownKeys' in bs || 'tones' in bs;
    const tChanged = hasT && (!!bs.ownKeys !== !!l.ownKeys || JSON.stringify(cleanTones(bs.tones)) !== JSON.stringify(cleanTones(l.tones)));
    if (JSON.stringify(ids) !== JSON.stringify(l.songIds || []) || (bs.name || '') !== (l.name || '') || tChanged){
      l.songIds = ids; if (bs.name) l.name = bs.name;
      if (hasT){ l.ownKeys = !!bs.ownKeys; l.tones = cleanTones(bs.tones); }
      await db.putSetlist(l); r.setlists++;
    }
  }
  await pushAll();
  return r;
}

/* CESTINO (admin): brani eliminati dal cloud. Eliminare lascia il documento con tutti i
   campi e gli allegati e aggiunge solo il segno "deleted": ripristinare vuol dire toglierlo
   (le regole lo permettono solo all'admin). Al sync successivo il brano torna a tutti.
   Reimportare un backup NON basta: il brano tornerebbe solo su questo dispositivo. */
export async function listDeletedSongs(){
  const { fs, dbInst, authInst } = await loadSdk();
  if (!isAdminUser(authInst.currentUser)) throw new Error('Solo l’admin può vedere il cestino.');
  const snap = await fs.getDocs(fs.query(fs.collection(dbInst, 'songs'), fs.where('deleted', '==', true)));
  const out = [];
  for (const d of snap.docs){
    const x = d.data() || {};
    out.push({ shareId: d.id, title: x.title || '(senza titolo)', artist: x.artist || '',
               at: tsMillis(x.updatedAt), atts: (x.att || []).length });
  }
  out.sort((a, b) => b.at - a.at);
  return out;
}
export async function restoreSongShared(shareId){
  if (!shareId) return;
  const { fs, dbInst, authInst } = await loadSdk();
  if (!isAdminUser(authInst.currentUser)) throw new Error('Solo l’admin può ripristinare.');
  await fs.setDoc(fs.doc(dbInst, 'songs', shareId), { deleted: false, updatedAt: fs.serverTimestamp() }, { merge: true });
  await syncNow();                                        // torna subito anche qui
}

/* Elimina un REPERTORIO specifico dal cloud (tombstone sul suo shareId; i vecchi
   documenti senza shareId si eliminano per nome). Durevole: ogni dispositivo lo
   ricorda e non lo ricarica. Solo l'admin. */
export async function deleteSetlistShared(shareId, name){
  const { fs, dbInst, authInst } = await loadSdk();
  if (!isAdminUser(authInst.currentUser)) throw new Error('Solo l’admin può eliminare dall’archivio condiviso.');
  const ids = new Set();
  if (shareId){
    // Precisione: elimina SOLO questo documento, non gli altri con lo stesso nome.
    await fs.setDoc(fs.doc(dbInst, 'setlists', shareId), { deleted: true, name: name || '', updatedAt: fs.serverTimestamp() }, { merge: true });
    ids.add(shareId);
  } else {
    // Fallback per i vecchi documenti senza shareId: match per nome.
    const nm = (name || '').trim().toLowerCase();
    if (nm){
      const snap = await fs.getDocs(fs.collection(dbInst, 'setlists'));
      for (const d of snap.docs){
        if (((d.data().name || '').trim().toLowerCase()) === nm){
          await fs.setDoc(fs.doc(dbInst, 'setlists', d.id), { deleted: true, name: d.data().name || '', updatedAt: fs.serverTimestamp() }, { merge: true });
          ids.add(d.id);
        }
      }
    }
  }
  // Memoria locale: non ricaricarli mai più da questo dispositivo.
  const delSet = new Set(await db.getPref('deletedSetlists', []));
  ids.forEach(id => delSet.add(id));
  await db.setPref('deletedSetlists', [...delSet]);
}

/* Riattiva un repertorio eliminato (quando se ne ricrea uno con lo stesso nome):
   toglie i tombstone e la memoria locale. Solo l'admin. */
export async function clearSetlistTombstones(name){
  const nm = (name || '').trim().toLowerCase(); if (!nm) return;
  try {
    const { fs, dbInst, authInst } = await loadSdk();
    if (!isAdminUser(authInst.currentUser)) return;
    const snap = await fs.getDocs(fs.collection(dbInst, 'setlists'));
    const freed = [];
    for (const d of snap.docs){
      const x = d.data();
      if (x.deleted && ((x.name || '').trim().toLowerCase()) === nm){
        await fs.setDoc(fs.doc(dbInst, 'setlists', d.id), { deleted: false }, { merge: true });
        freed.push(d.id);
      }
    }
    if (freed.length){
      const delSet = new Set(await db.getPref('deletedSetlists', []));
      freed.forEach(id => delSet.delete(id));
      await db.setPref('deletedSetlists', [...delSet]);
    }
  } catch(e){ /* non bloccante */ }
}

/* Elenca i repertori presenti sul cloud (per ripulire gli orfani). Solo l'admin. */
export async function listCloudSetlists(){
  const { fs, dbInst } = await loadSdk();
  const snap = await fs.getDocs(fs.collection(dbInst, 'setlists'));
  const out = [];
  snap.forEach(d => { const x = d.data() || {}; out.push({ id: d.id, name: x.name || '(senza nome)', count: (x.songIds || []).length, deleted: !!x.deleted }); });
  out.sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }));
  return out;
}

/* Elenca le richieste di invito ricevute (più recenti prima). */
export async function listInviteRequests(){
  const { fs, dbInst } = await loadSdk();
  const snap = await fs.getDocs(fs.collection(dbInst, 'invite_requests'));
  const out = [];
  snap.forEach(d => {
    const x = d.data() || {};
    const dt = x.createdAt && x.createdAt.toDate ? x.createdAt.toDate() : null;
    out.push({ id: d.id, name: x.name || '', email: x.email || '', note: x.note || '', createdAt: dt });
  });
  out.sort((a, b) => (b.createdAt ? b.createdAt.getTime() : 0) - (a.createdAt ? a.createdAt.getTime() : 0));
  return out;
}

/* Elimina una richiesta di invito gestita. */
export async function deleteInviteRequest(id){
  const { fs, dbInst } = await loadSdk();
  await fs.deleteDoc(fs.doc(dbInst, 'invite_requests', id));
}

/* Elenca i membri attuali (viewer + editor). Chiave = email. */
export async function listMembers(){
  const { fs, dbInst } = await loadSdk();
  const out = [];
  const m = await fs.getDocs(fs.collection(dbInst, 'members'));
  m.forEach(d => out.push({ key: d.id, role: 'viewer', email: (d.data() || {}).email || d.id }));
  const e = await fs.getDocs(fs.collection(dbInst, 'editors'));
  e.forEach(d => out.push({ key: d.id, role: 'editor', email: (d.data() || {}).email || d.id }));
  return out;
}

/* Revoca l'accesso a un membro (toglie da members ed editors), per email.
   NB: l'account di login resta (serve l'SDK admin per cancellarlo), ma senza
   questi documenti non può più leggere nulla. */
export async function revokeMember(key){
  const { fs, dbInst } = await loadSdk();
  const k = emailKey(key);
  await fs.deleteDoc(fs.doc(dbInst, 'members', k)).catch(() => {});
  await fs.deleteDoc(fs.doc(dbInst, 'editors', k)).catch(() => {});
}

/* Approva un invitato PER EMAIL. Si assicura che esista un account di login
   (lo crea su un'istanza Firebase secondaria se manca, senza toccare la
   sessione admin), poi scrive il ruolo in /members o /editors usando l'email
   come chiave, e invia l'email per impostare la password. Promuovere un viewer
   a editor (o viceversa) funziona: sposta semplicemente il documento. */
export async function approveMember(email, role){
  email = (email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Email non valida.');
  const { app, auth, fs, authInst, dbInst } = await loadSdk();
  if (!isAdminUser(authInst.currentUser)){
    throw new Error('Solo l’admin può approvare i membri.');
  }
  const key = emailKey(email);
  const want  = (role === 'editor') ? 'editor' : 'viewer';
  const coll  = (want === 'editor') ? 'editors' : 'members';
  const other = (want === 'editor') ? 'members' : 'editors';

  // 1) ESSENZIALE: scrivi subito il ruolo (per email). Se questo fallisce
  //    (permessi/offline) è un errore vero e va mostrato. Un solo ruolo alla
  //    volta: rimuove dall'altra collezione.
  await fs.setDoc(fs.doc(dbInst, coll, key), { email, role: want, addedAt: fs.serverTimestamp() });
  await fs.deleteDoc(fs.doc(dbInst, other, key)).catch(() => {});

  // 2) EXTRA, NON bloccante (con timeout): assicura un account di login e manda
  //    l'email per la password. Se l'account esiste già o l'email non parte,
  //    non è un problema: il ruolo è comunque salvato.
  let created = false, emailed = false, note = '';
  try {
    await withTimeout((async () => {
      const second = app.initializeApp(firebaseConfig, 'offsong-approver-' + Date.now());
      const secondAuth = auth.getAuth(second);
      if (ENV.name === 'emulator') auth.connectAuthEmulator(secondAuth, EMULATOR_HOSTS.auth, { disableWarnings: true });
      try {
        const tmpPw = 'Tmp!' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
        await auth.createUserWithEmailAndPassword(secondAuth, email, tmpPw);
        created = true;
        await auth.signOut(secondAuth).catch(() => {});
      } catch(e){
        if (e.code !== 'auth/email-already-in-use') note = e.code || e.message;
      }
      await app.deleteApp(second).catch(() => {});
    })(), 9000, 'creazione account');
  } catch(e){ if (!note) note = e.message; }

  try { await withTimeout(auth.sendPasswordResetEmail(authInst, email), 9000, 'invio email'); emailed = true; }
  catch(e){ if (!note) note = (e.code || e.message); }

  return { email, role: want, created, emailed, note };
}

/* ---- Avvio automatico se l'utente aveva attivato la sync ---- */
export async function initSyncIfEnabled(){
  const on = await db.getPref('syncEnabled', false);
  if (on) { try { await enableSync(); } catch(e){ S.lastError = e.message; emit(); } }
}
