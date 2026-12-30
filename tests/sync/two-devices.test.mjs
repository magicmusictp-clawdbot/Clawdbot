// Sync tra due "dispositivi" con il codice REALE (docs/sync.js + docs/db.js) su un Firestore
// finto condiviso e IndexedDB separati (fake-indexeddb). Gli scenari girano in sequenza e
// condividono lo stato, come due iPad nel tempo. Avvio: npm run test:sync
import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';

Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
globalThis.window = globalThis;
if (!globalThis.addEventListener) globalThis.addEventListener = () => {};

const DOCS = new URL('../../docs/', import.meta.url);
async function device(name){
  globalThis.indexedDB = new IDBFactory();              // archivio separato per dispositivo
  const db = await import(new URL('db.js?dev=' + name, DOCS).href);
  const sync = await import(new URL('sync.js?dev=' + name, DOCS).href);
  await db.count();                                      // apre la connessione su QUESTO archivio
  return { name, db, sync };
}
const store = () => globalThis.__fsStore;
async function syncDev(d){                               // un editor: pull, poi push
  await d.sync.syncNow();
  const e = d.sync.syncState().lastError;
  if (e) throw new Error(d.name + ' sync: ' + e);
  return d.sync.pushAll();
}
const bySid = async (d, sid) => (await d.db.allSongs()).find(s => s.shareId === sid);
const cloud = sid => store().get('songs/' + sid);
async function newSong(d, sid, fields){
  const s = { id: d.db.uid(), shareId: sid, title: 'BRANO ' + sid, artist: 'X', key: 'C', bpm: 100,
    capo: 0, transpose: 0, tags: [], body: '[C]uno', media: [], ...fields };
  await d.db.putSong(s); return s;
}
async function edit(d, sid, patch){ const s = await bySid(d, sid); Object.assign(s, patch); await d.db.putSong(s); }

const A = await device('A');
const B = await device('B');

test('1. una modifica su A non viene annullata dal sync di B', async () => {
  await newSong(A, 's1', { body: 'v1' });
  await syncDev(A); await syncDev(B);
  await edit(A, 's1', { body: 'v2' }); await syncDev(A);
  await syncDev(B);
  assert.equal(cloud('s1').body, 'v2');
  assert.equal((await bySid(B, 's1')).body, 'v2');
});

test('2. brano sincronizzato prima della v37 (senza base salvata) si aggiorna', async () => {
  await newSong(A, 's2', { body: 'v1' });
  await syncDev(A); await syncDev(B);
  const sb = await bySid(B, 's2'); delete sb.syncBase; await B.db.putSong(sb);
  await edit(A, 's2', { body: 'v2', title: 'NUOVO TITOLO' }); await syncDev(A);
  await syncDev(B);
  assert.equal(cloud('s2').body, 'v2'); assert.equal(cloud('s2').title, 'NUOVO TITOLO');
  assert.equal((await bySid(B, 's2')).body, 'v2');
});

test('3. campi diversi modificati su A e B si fondono', async () => {
  await newSong(A, 's3', { body: 'v1', key: 'C' });
  await syncDev(A); await syncDev(B);
  await edit(A, 's3', { key: 'G' });
  await edit(B, 's3', { body: 'testo di B' });
  await syncDev(A); await syncDev(B); await syncDev(A);
  assert.equal(cloud('s3').key, 'G'); assert.equal(cloud('s3').body, 'testo di B');
  const a = await bySid(A, 's3');
  assert.equal(a.key, 'G'); assert.equal(a.body, 'testo di B');
  assert.ok(!(await bySid(B, 's3')).conflict);
});

test('4. stesso campo modificato su A e B: conflitto, nessuna versione persa', async () => {
  await newSong(A, 's4', { body: 'v1' });
  await syncDev(A); await syncDev(B);
  await edit(A, 's4', { body: 'versione A' });
  await edit(B, 's4', { body: 'versione B' });
  await syncDev(A); await syncDev(B);
  const b = await bySid(B, 's4');
  assert.equal(cloud('s4').body, 'versione A', 'il cloud non deve essere sovrascritto');
  assert.ok(b.conflict); assert.equal(b.body, 'versione B'); assert.equal(b.conflict.cloud.body, 'versione A');
  await B.sync.resolveConflict(b.id, 'mine'); await B.sync.pushAll();
  assert.equal(cloud('s4').body, 'versione B');
  await syncDev(A);
  assert.equal((await bySid(A, 's4')).body, 'versione B');
});

test('5. il riordino di una scaletta su B arriva al cloud', async () => {
  const x = await newSong(A, 's5a'), y = await newSong(A, 's5b');
  await A.db.putSetlist({ id: A.db.uid(), shareId: 'sc1', name: 'SERATA', kind: 'scaletta', songIds: [x.id, y.id] });
  await syncDev(A); await syncDev(B);
  const sl = (await B.db.allSetlists()).find(s => s.shareId === 'sc1');
  sl.songIds = [...sl.songIds].reverse(); await B.db.putSetlist(sl);
  await syncDev(B);
  assert.deepEqual(store().get('setlists/sc1').songIds, ['s5b', 's5a']);
});

test('6. un brano tolto da un repertorio su A sparisce anche su B', async () => {
  const x = await newSong(A, 's6a'), y = await newSong(A, 's6b');
  await A.db.putSetlist({ id: A.db.uid(), shareId: 'rp1', name: 'REPERTORIO', songIds: [x.id, y.id] });
  await syncDev(A); await syncDev(B);
  const r = (await A.db.allSetlists()).find(s => s.shareId === 'rp1'); r.songIds = [x.id]; await A.db.putSetlist(r);
  await syncDev(A); await syncDev(B);
  assert.deepEqual(store().get('setlists/rp1').songIds, ['s6a']);
});

test('7. un allegato non scaricato su B non sparisce dal cloud', async () => {
  await newSong(A, 's7', { media: [{ id: 'att7', role: 'Sax', kind: 'image', name: 'sax.png', mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }] });
  await syncDev(A);
  store().delete('songs/s7/attachments/att7/chunks/0');     // il download fallirà su B
  await syncDev(B);
  await edit(B, 's7', { body: 'modifica di B' }); await syncDev(B);
  assert.ok((cloud('s7').att || []).some(a => a.id === 'att7'));
  assert.equal(cloud('s7').body, 'modifica di B');
});

test('8. tutto allineato: un nuovo sync non scrive nulla (quota)', async () => {
  await syncDev(A); await syncDev(B); await syncDev(A);
  assert.equal(await syncDev(A), 0);
  assert.equal(await syncDev(B), 0);
});

test('9. un allegato aggiunto da B arriva ad A', async () => {
  await edit(B, 's1', { media: [{ id: 'att9', role: 'Basso', kind: 'image', name: 'basso.png', mime: 'image/png', dataUrl: 'data:image/png;base64,BBBB' }] });
  await syncDev(B); await syncDev(A);
  assert.ok(((await bySid(A, 's1')).media || []).some(m => m.id === 'att9' && m.dataUrl));
  assert.ok((cloud('s1').att || []).some(x => x.id === 'att9'));
});

test('10. download fallito: al massimo 3 tentativi', async () => {
  for (let i = 0; i < 5; i++) await syncDev(B);
  assert.equal((await bySid(B, 's7')).attTries.att7, 3);
});

test('11. vecchia copia offline di un brano e un repertorio cancellati: nessuna resurrezione', async () => {
  globalThis.__fsEnforceTombstones = true;
  try {
    const x = await newSong(A, 's11', { body: 'v1' }); await newSong(A, 's11b', { body: 'v1' });
    await A.db.putSetlist({ id: A.db.uid(), shareId: 'rp11', name: 'VECCHIO', songIds: [x.id] });
    await syncDev(A); await syncDev(B);
    // l'admin cancella mentre B è offline, e B intanto modifica le sue copie
    store().set('songs/s11', { ...cloud('s11'), deleted: true, updatedAt: { toMillis: () => 9e15 } });
    store().set('setlists/rp11', { ...store().get('setlists/rp11'), deleted: true });
    await edit(B, 's11', { body: 'modifica offline' }); await edit(B, 's11b', { body: 'v2 di B' });
    const sl = (await B.db.allSetlists()).find(s => s.shareId === 'rp11'); sl.name = 'RINOMINATO'; await B.db.putSetlist(sl);
    await B.sync.pushAll();                                 // push senza pull: il caso peggiore
    assert.equal(cloud('s11').deleted, true);
    assert.equal(store().get('setlists/rp11').deleted, true);
    assert.equal(await bySid(B, 's11'), undefined, 'la copia locale si allinea alla cancellazione');
    assert.ok(!(await B.db.allSetlists()).some(s => s.shareId === 'rp11'));
    assert.equal(cloud('s11b').body, 'v2 di B', 'il resto del push non si interrompe');
  } finally { globalThis.__fsEnforceTombstones = false; }
});

test('12. cestino: l\'admin ripristina un brano eliminato e torna a tutti, spartito compreso', async () => {
  const { ADMIN_EMAIL } = await import('../../docs/firebase-config.js');
  globalThis.__fsUser = { uid: 'u-admin', email: ADMIN_EMAIL, admin: true };
  globalThis.__fsEnforceTombstones = true;
  try {
    await newSong(A, 's12', { body: 'da salvare', media: [{ id: 'att12', role: 'Sax', kind: 'image', name: 'sax.png', mime: 'image/png', dataUrl: 'data:image/png;base64,CCCC' }] });
    await syncDev(A); await syncDev(B);
    await A.sync.deleteSongShared('s12');
    await syncDev(A); await syncDev(B);
    assert.equal(await bySid(B, 's12'), undefined, 'eliminato per tutti');
    const trash = await A.sync.listDeletedSongs();
    assert.ok(trash.some(t => t.shareId === 's12' && t.atts === 1));
    await A.sync.restoreSongShared('s12');
    await syncDev(A); await syncDev(B);
    assert.equal(cloud('s12').deleted, false);
    const b = await bySid(B, 's12');
    assert.equal(b.body, 'da salvare');
    assert.ok((b.media || []).some(m => m.id === 'att12' && m.dataUrl), 'spartito riscaricato');
    assert.ok(!(await A.sync.listDeletedSongs()).some(t => t.shareId === 's12'));
  } finally { globalThis.__fsUser = null; globalThis.__fsEnforceTombstones = false; }
});

test('13. ripristino della band da un backup: torna a tutti, senza conflitti', async () => {
  const { ADMIN_EMAIL } = await import('../../docs/firebase-config.js');
  await newSong(A, 's13', { body: 'buono', key: 'C' });
  const x = await bySid(A, 's13');
  await A.db.putSetlist({ id: A.db.uid(), shareId: 'sc13', name: 'SERATA 13', kind: 'scaletta', songIds: [x.id, (await bySid(A, 's1')).id] });
  await syncDev(A); await syncDev(B);
  const backup = await A.db.exportAll();
  await edit(B, 's13', { body: 'rovinato', key: 'D' });
  const sl = (await B.db.allSetlists()).find(s => s.shareId === 'sc13'); sl.songIds = [...sl.songIds].reverse(); await B.db.putSetlist(sl);
  await syncDev(B); await syncDev(A);
  assert.equal(cloud('s13').body, 'rovinato');
  // l'admin entra (editor) e ripristina dal backup
  globalThis.__fsUser = { uid: 'u-admin', email: ADMIN_EMAIL, admin: true };
  try {
    await A.sync.enableSync();
    for (let i = 0; i < 50 && (A.sync.syncState().role !== 'editor' || A.sync.syncState().syncing); i++) await new Promise(r => setTimeout(r, 10));
    const r = await A.sync.restoreLibraryFromBackup(backup);
    assert.ok(r.restored >= 1 && r.setlists >= 1, JSON.stringify(r));
    assert.equal(cloud('s13').body, 'buono'); assert.equal(cloud('s13').key, 'C');
    assert.deepEqual(store().get('setlists/sc13').songIds, ['s13', 's1']);
    await syncDev(B);
    const b = await bySid(B, 's13');
    assert.equal(b.body, 'buono'); assert.equal(b.conflict, undefined);
  } finally { globalThis.__fsUser = null; }
});

test('14. barra di caricamento: avanza sempre, conta i blocchi degli spartiti e finisce al 100%', async () => {
  const { ADMIN_EMAIL } = await import('../../docs/firebase-config.js');
  const big = 'data:application/pdf;base64,' + 'A'.repeat(2 * 700000 + 10);   // 3 blocchi
  const watch = d => { const ev = []; const off = d.sync.onSyncProgress(p => ev.push(p && { ...p })); return { ev, off }; };
  const check = (ev, phases) => {
    const real = ev.filter(Boolean);
    assert.ok(real.length > 0, 'nessun avanzamento');
    for (let i = 1; i < real.length; i++) assert.ok(real[i].frac >= real[i-1].frac - 1e-9, 'la barra torna indietro: ' + JSON.stringify(real.slice(i-1, i+1)));
    for (const p of real){ assert.equal(p.phases, phases); assert.ok(p.done <= p.total || p.finished); }
    const last = real[real.length - 1];
    assert.equal(last.finished, true); assert.equal(last.frac, 1);
    assert.equal(ev[ev.length - 1], null, 'alla fine la barra si chiude');
  };
  // Editor (A): carica un brano nuovo con un PDF di 3 blocchi -> passo 3 = 1 brano + 3 blocchi
  globalThis.__fsUser = { uid: 'u-admin', email: ADMIN_EMAIL, admin: true };
  try {
    await A.sync.enableSync();
    for (let i = 0; i < 50 && (A.sync.syncState().role !== 'editor' || A.sync.syncState().syncing); i++) await new Promise(r => setTimeout(r, 10));
    await newSong(A, 's14', { media: [{ id: 'att14', role: 'Sax', kind: 'pdf', name: 'sax.pdf', mime: 'application/pdf', dataUrl: big }] });
    const w = watch(A); await A.sync.syncNow(); w.off();
    assert.equal(A.sync.syncState().lastError, null);
    check(w.ev, 3);
    const up = w.ev.filter(p => p && p.phase === 3 && !p.finished);
    assert.equal(up[up.length - 1].total, 4); assert.equal(up[up.length - 1].done, 4);
  } finally { globalThis.__fsUser = null; }
  // iPad nuovo (C, non editor): 2 passi; il passo 2 conta anche i 3 blocchi del PDF
  const C = await device('C');
  const w = watch(C); await C.sync.syncNow(); w.off();
  check(w.ev, 2);
  const dl = w.ev.filter(p => p && p.phase === 2 && !p.finished);
  assert.ok(dl[dl.length - 1].total >= 3, JSON.stringify(dl[dl.length - 1]));
  assert.equal(dl[dl.length - 1].done, dl[dl.length - 1].total);
  const c = await bySid(C, 's14');
  assert.ok((c.media || []).some(m => m.id === 'att14' && m.dataUrl === big), 'spartito scaricato su C');
});

test('15. repertorio modificato mentre il sync lo sta caricando: la modifica non si perde (v53)', async () => {
  const x = await newSong(A, 's15a'), y = await newSong(A, 's15b');
  await syncDev(A);
  const sl = await A.db.putSetlist({ id: A.db.uid(), shareId: 'rp15', name: 'NUOVO REP', songIds: [x.id] });
  let tapped = false;
  globalThis.__fsAfterSet = async (path) => {
    if (path !== 'setlists/rp15' || tapped) return;
    tapped = true;                                   // l'utente tocca «+ aggiungi» durante l'upload
    const cur = await A.db.getSetlist(sl.id); cur.songIds = [...cur.songIds, y.id]; await A.db.putSetlist(cur);
  };
  try { await A.sync.pushAll(); } finally { globalThis.__fsAfterSet = null; }
  assert.ok(tapped, 'il gancio deve essere scattato');
  assert.deepEqual((await A.db.getSetlist(sl.id)).songIds, [x.id, y.id], 'la modifica fatta durante il caricamento è rimasta');
  await syncDev(A);                                  // il sync successivo la porta sul cloud
  assert.deepEqual(store().get('setlists/rp15').songIds, ['s15a', 's15b']);
  await syncDev(B);
  const b = (await B.db.allSetlists()).find(s => s.shareId === 'rp15');
  assert.equal(b.songIds.length, 2, 'arriva anche all\'altro dispositivo');
});

test('16. tonalità proprie di un repertorio: viaggiano tra i dispositivi, anche quando si tolgono (v55)', async () => {
  const x = await newSong(A, 's16a', { key: 'G' }), y = await newSong(A, 's16b', { key: 'C' });
  const sl = await A.db.putSetlist({ id: A.db.uid(), shareId: 'rp16', name: 'MARY & CO', songIds: [x.id, y.id] });
  await syncDev(A); await syncDev(B);
  const sig0 = (await A.db.getSetlist(sl.id)).syncSig;
  await syncDev(A);
  assert.equal((await A.db.getSetlist(sl.id)).syncSig, sig0, 'un repertorio senza toni non si ricarica');
  assert.equal(store().get('setlists/rp16').ownKeys, false);
  // A attiva le tonalità proprie e imposta due toni
  const a1 = await A.db.getSetlist(sl.id); a1.ownKeys = true; a1.tones = { s16a: -3, s16b: 2 }; await A.db.putSetlist(a1);
  await syncDev(A); await syncDev(B);
  let b = (await B.db.allSetlists()).find(s => s.shareId === 'rp16');
  assert.equal(b.ownKeys, true); assert.deepEqual(b.tones, { s16a: -3, s16b: 2 });
  // B toglie un tono e ne cambia un altro: A deve vedere esattamente questo (niente unione delle mappe)
  b.tones = { s16a: 1 }; await B.db.putSetlist(b);
  await syncDev(B); await syncDev(A);
  assert.deepEqual(store().get('setlists/rp16').tones, { s16a: 1 });
  assert.deepEqual((await A.db.getSetlist(sl.id)).tones, { s16a: 1 });
  // il Tono dei brani nell'elenco principale non è stato toccato
  assert.equal((await bySid(A, 's16a')).transpose, 0); assert.equal((await bySid(B, 's16a')).transpose, 0);
});

test('17. backup: le tonalità proprie del repertorio si ripristinano per tutti e con «Importa backup» (v55)', async () => {
  const { ADMIN_EMAIL } = await import('../../docs/firebase-config.js');
  const sl = (await A.db.allSetlists()).find(s => s.shareId === 'rp16');
  sl.ownKeys = true; sl.tones = { s16a: -3, s16b: 2 }; await A.db.putSetlist(sl);
  await syncDev(A);
  const backup = await A.db.exportAll();
  const cur = await A.db.getSetlist(sl.id); cur.tones = {}; await A.db.putSetlist(cur);
  await syncDev(A);
  assert.deepEqual(store().get('setlists/rp16').tones, {});
  globalThis.__fsUser = { uid: 'u-admin', email: ADMIN_EMAIL, admin: true };
  try {
    await A.sync.enableSync();
    for (let i = 0; i < 50 && (A.sync.syncState().role !== 'editor' || A.sync.syncState().syncing); i++) await new Promise(r => setTimeout(r, 10));
    await A.sync.restoreLibraryFromBackup(backup);
    assert.deepEqual(store().get('setlists/rp16').tones, { s16a: -3, s16b: 2 });
  } finally { globalThis.__fsUser = null; }
  // «Importa backup» (importAll) e «Unisci file» (mergeBundle) su un iPad nuovo: tonalità comprese
  const D = await device('D');
  await D.db.importAll(backup, { replace: true });
  let d = (await D.db.allSetlists()).find(s => s.name === 'MARY & CO');
  assert.equal(d.ownKeys, true); assert.deepEqual(d.tones, { s16a: -3, s16b: 2 });
  const E = await device('E');
  await E.db.mergeBundle(backup);
  d = (await E.db.allSetlists()).find(s => s.name === 'MARY & CO');
  assert.equal(d.ownKeys, true); assert.deepEqual(d.tones, { s16a: -3, s16b: 2 });
});
