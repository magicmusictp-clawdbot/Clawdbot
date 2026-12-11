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
