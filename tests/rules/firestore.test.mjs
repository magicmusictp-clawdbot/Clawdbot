// Matrice delle regole Firestore (ID03, ID05). Include le regressioni dei rischi chiusi in F0-2:
// R2 (tombstone non resuscitabili) e R4 (elenco email della band riservato all'admin).
import test, { before, beforeEach, after } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';
import { makeEnv, contexts, MEMBER, EDITOR } from './helpers.mjs';

let env, c;
const fs = name => c[name].firestore();
before(async () => { env = await makeEnv(); c = contexts(env); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'members', MEMBER), { email: MEMBER });
    await setDoc(doc(d, 'editors', EDITOR), { email: EDITOR });
    await setDoc(doc(d, 'songs', 's1'), { title: 'BRANO', body: '[C]uno', deleted: false });
    await setDoc(doc(d, 'songs', 'morto'), { title: 'CANCELLATO', deleted: true });
    await setDoc(doc(d, 'songs', 's1', 'attachments', 'a1'), { name: 'sax.png', nchunks: 1 });
    await setDoc(doc(d, 'songs', 's1', 'attachments', 'a1', 'chunks', '0'), { d: 'AAAA' });
    await setDoc(doc(d, 'setlists', 'sc1'), { name: 'SERATA', songIds: ['s1'], deleted: false });
    await setDoc(doc(d, 'setlists', 'sc-morta'), { name: 'VECCHIA', songIds: [], deleted: true });
    await setDoc(doc(d, 'live', 'now'), { shareId: 's1', title: 'BRANO' });
    await setDoc(doc(d, 'invite_requests', 'r1'), { name: 'X', email: 'x@example.com' });
  });
});

// --- Brani: lettura solo ai membri invitati
for (const who of ['unauth', 'anon', 'stranger']){
  test(`songs: ${who} NON legge`, async () => { await assertFails(getDoc(doc(fs(who), 'songs', 's1'))); });
}
for (const who of ['member', 'editor', 'admin']){
  test(`songs: ${who} legge`, async () => { await assertSucceeds(getDoc(doc(fs(who), 'songs', 's1'))); });
}
test('songs: il membro non crea', async () => {
  await assertFails(setDoc(doc(fs('member'), 'songs', 'n1'), { title: 'X', deleted: false }));
});
test('songs: l\'editor crea', async () => {
  await assertSucceeds(setDoc(doc(fs('editor'), 'songs', 'n1'), { title: 'X', deleted: false }));
});
test('songs: l\'editor non crea un brano già cancellato', async () => {
  await assertFails(setDoc(doc(fs('editor'), 'songs', 'n2'), { title: 'X', deleted: true }));
});
test('songs: l\'editor modifica', async () => {
  await assertSucceeds(updateDoc(doc(fs('editor'), 'songs', 's1'), { body: 'due' }));
});
test('songs: l\'editor non marca come cancellato', async () => {
  await assertFails(updateDoc(doc(fs('editor'), 'songs', 's1'), { deleted: true }));
});
test('songs: l\'admin marca come cancellato', async () => {
  await assertSucceeds(updateDoc(doc(fs('admin'), 'songs', 's1'), { deleted: true }));
});
test('songs: l\'admin ripristina un brano cancellato', async () => {
  await assertSucceeds(updateDoc(doc(fs('admin'), 'songs', 'morto'), { deleted: false }));
});
test('songs: l\'editor non elimina', async () => { await assertFails(deleteDoc(doc(fs('editor'), 'songs', 's1'))); });
test('songs: l\'admin elimina', async () => { await assertSucceeds(deleteDoc(doc(fs('admin'), 'songs', 's1'))); });
test('songs: l\'editor NON resuscita un brano cancellato dall\'admin (R2/ID05)',
  async () => { await assertFails(updateDoc(doc(fs('editor'), 'songs', 'morto'), { deleted: false })); });

// --- Allegati e blocchi
test('allegati: il membro legge', async () => { await assertSucceeds(getDoc(doc(fs('member'), 'songs', 's1', 'attachments', 'a1'))); });
test('allegati: l\'estraneo non legge', async () => { await assertFails(getDoc(doc(fs('stranger'), 'songs', 's1', 'attachments', 'a1'))); });
test('allegati: l\'editor crea', async () => {
  await assertSucceeds(setDoc(doc(fs('editor'), 'songs', 's1', 'attachments', 'a2'), { name: 'basso.png' }));
});
test('allegati: l\'editor non elimina', async () => { await assertFails(deleteDoc(doc(fs('editor'), 'songs', 's1', 'attachments', 'a1'))); });
test('allegati: l\'admin elimina', async () => { await assertSucceeds(deleteDoc(doc(fs('admin'), 'songs', 's1', 'attachments', 'a1'))); });
test('blocchi: il membro legge', async () => {
  await assertSucceeds(getDoc(doc(fs('member'), 'songs', 's1', 'attachments', 'a1', 'chunks', '0')));
});
test('blocchi: l\'anonimo non legge', async () => {
  await assertFails(getDoc(doc(fs('anon'), 'songs', 's1', 'attachments', 'a1', 'chunks', '0')));
});
test('blocchi: il membro non scrive', async () => {
  await assertFails(setDoc(doc(fs('member'), 'songs', 's1', 'attachments', 'a1', 'chunks', '1'), { d: 'B' }));
});
test('blocchi: l\'editor non elimina', async () => {
  await assertFails(deleteDoc(doc(fs('editor'), 'songs', 's1', 'attachments', 'a1', 'chunks', '0')));
});

// --- Scalette / repertori
test('setlists: il membro legge', async () => { await assertSucceeds(getDoc(doc(fs('member'), 'setlists', 'sc1'))); });
test('setlists: l\'anonimo non legge', async () => { await assertFails(getDoc(doc(fs('anon'), 'setlists', 'sc1'))); });
test('setlists: l\'editor riordina', async () => {
  await assertSucceeds(updateDoc(doc(fs('editor'), 'setlists', 'sc1'), { songIds: [] }));
});
test('setlists: l\'editor non marca come cancellata', async () => {
  await assertFails(updateDoc(doc(fs('editor'), 'setlists', 'sc1'), { deleted: true }));
});
test('setlists: l\'editor NON resuscita una scaletta cancellata (R2/ID05)',
  async () => { await assertFails(updateDoc(doc(fs('editor'), 'setlists', 'sc-morta'), { deleted: false })); });

// --- Elenchi di accesso
test('members: il membro legge il PROPRIO documento (serve a riconoscere il ruolo)', async () => {
  await assertSucceeds(getDoc(doc(fs('member'), 'members', MEMBER)));
});
test('members: l\'admin aggiunge un membro', async () => {
  await assertSucceeds(setDoc(doc(fs('admin'), 'members', 'nuovo@example.com'), { email: 'nuovo@example.com' }));
});
test('members: l\'editor non aggiunge membri', async () => {
  await assertFails(setDoc(doc(fs('editor'), 'members', 'nuovo@example.com'), { email: 'nuovo@example.com' }));
});
test('editors: il membro non si promuove editor', async () => {
  await assertFails(setDoc(doc(fs('member'), 'editors', MEMBER), { email: MEMBER }));
});
test('members: un anonimo NON elenca le email della band (R4)',
  async () => { await assertFails(getDocs(collection(fs('anon'), 'members'))); });
test('members: un estraneo NON legge il documento di un altro (R4)',
  async () => { await assertFails(getDoc(doc(fs('stranger'), 'members', MEMBER))); });

// --- R2/ID05: niente allegati sotto un brano cancellato (vecchie copie offline)
test('allegati: l\'editor NON aggiunge allegati a un brano cancellato', async () => {
  await assertFails(setDoc(doc(fs('editor'), 'songs', 'morto', 'attachments', 'a9'), { name: 'x.png' }));
});
test('blocchi: l\'editor NON scrive blocchi sotto un brano cancellato', async () => {
  await assertFails(setDoc(doc(fs('editor'), 'songs', 'morto', 'attachments', 'a9', 'chunks', '0'), { d: 'A' }));
});
test('allegati: l\'admin può scrivere sotto un brano cancellato (ripristino)', async () => {
  await assertSucceeds(setDoc(doc(fs('admin'), 'songs', 'morto', 'attachments', 'a9'), { name: 'x.png' }));
});
test('allegati: l\'editor carica allegati di un brano non ancora sul cloud', async () => {
  await assertSucceeds(setDoc(doc(fs('editor'), 'songs', 'nuovo', 'attachments', 'a1'), { name: 'x.png' }));
});
test('songs: l\'editor non modifica i campi di una tombstone', async () => {
  await assertFails(updateDoc(doc(fs('editor'), 'songs', 'morto'), { title: 'ALTRO' }));
});

// --- R4: ognuno legge solo il proprio documento di accesso, l'elenco è dell'admin
test('editors: il membro legge il PROPRIO documento editors (anche se non esiste)', async () => {
  await assertSucceeds(getDoc(doc(fs('member'), 'editors', MEMBER)));
});
test('editors: l\'editor legge il proprio documento', async () => {
  await assertSucceeds(getDoc(doc(fs('editor'), 'editors', EDITOR)));
});
test('members: il membro NON elenca gli altri membri', async () => {
  await assertFails(getDocs(collection(fs('member'), 'members')));
});
test('editors: l\'editor NON elenca gli editor', async () => {
  await assertFails(getDocs(collection(fs('editor'), 'editors')));
});
test('editors: l\'anonimo NON legge un documento di accesso', async () => {
  await assertFails(getDoc(doc(fs('anon'), 'editors', EDITOR)));
});
test('members: l\'admin elenca membri ed editor (pannello admin)', async () => {
  await assertSucceeds(getDocs(collection(fs('admin'), 'members')));
  await assertSucceeds(getDocs(collection(fs('admin'), 'editors')));
});

// --- Richieste di invito
test('invite_requests: l\'anonimo invia una richiesta valida', async () => {
  await assertSucceeds(setDoc(doc(fs('anon'), 'invite_requests', 'r2'),
    { name: 'Y', email: 'y@example.com', note: '', createdAt: 1, ua: 'test' }));
});
test('invite_requests: campi non previsti rifiutati', async () => {
  await assertFails(setDoc(doc(fs('anon'), 'invite_requests', 'r3'), { email: 'y@example.com', role: 'admin' }));
});
test('invite_requests: email troppo corta rifiutata', async () => {
  await assertFails(setDoc(doc(fs('anon'), 'invite_requests', 'r4'), { email: 'a@b' }));
});
test('invite_requests: l\'anonimo non legge le richieste', async () => {
  await assertFails(getDoc(doc(fs('anon'), 'invite_requests', 'r1')));
});
test('invite_requests: l\'admin legge', async () => { await assertSucceeds(getDoc(doc(fs('admin'), 'invite_requests', 'r1'))); });

// --- Notifica alla band
test('live: il membro legge e scrive', async () => {
  await assertSucceeds(getDoc(doc(fs('member'), 'live', 'now')));
  await assertSucceeds(setDoc(doc(fs('member'), 'live', 'now'), { shareId: 's1', title: 'BRANO' }));
});
for (const who of ['anon', 'stranger']){
  test(`live: ${who} non scrive`, async () => {
    await assertFails(setDoc(doc(fs(who), 'live', 'now'), { shareId: 'x' }));
  });
}

// --- Tutto il resto è chiuso, anche per l'admin
test('collezione non prevista: chiusa anche all\'admin', async () => {
  await assertFails(getDoc(doc(fs('admin'), 'altro', 'x')));
});
