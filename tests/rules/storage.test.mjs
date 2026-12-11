// Regole Storage (ID04). Storage NON è attivo nel progetto reale (bucket 404, audit §2):
// queste prove verificano il file del repo. I "todo" sono il comportamento voluto dal mandato.
import test, { before, after } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, uploadBytes, getMetadata, deleteObject } from 'firebase/storage';
import { doc, setDoc } from 'firebase/firestore';
import { makeEnv, contexts, MEMBER, EDITOR } from './helpers.mjs';

let env, c;
const st = name => c[name].storage();
const bytes = new Uint8Array([1, 2, 3]);
before(async () => {
  env = await makeEnv(); c = contexts(env);
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'editors', EDITOR), { email: EDITOR });
    await setDoc(doc(ctx.firestore(), 'members', MEMBER), { email: MEMBER });
    await uploadBytes(ref(ctx.storage(), 'songs/s1/sax.png'), bytes);
  });
});
after(async () => { await env.cleanup(); });

test('storage: il non autenticato non legge', async () => { await assertFails(getMetadata(ref(st('unauth'), 'songs/s1/sax.png'))); });
test('storage: il membro legge', async () => { await assertSucceeds(getMetadata(ref(st('member'), 'songs/s1/sax.png'))); });
test('storage: l\'editor carica', async () => { await assertSucceeds(uploadBytes(ref(st('editor'), 'songs/s1/basso.png'), bytes)); });
test('storage: il membro non carica', async () => { await assertFails(uploadBytes(ref(st('member'), 'songs/s1/x.png'), bytes)); });
test('storage: fuori da songs/ è tutto chiuso', async () => { await assertFails(uploadBytes(ref(st('admin'), 'altro/x.png'), bytes)); });
test('storage: l\'anonimo NON legge (R5/ID04)', { todo: 'R5 — oggi permesso; si chiude in F0-2' },
  async () => { await assertFails(getMetadata(ref(st('anon'), 'songs/s1/sax.png'))); });
test('storage: l\'estraneo NON legge (R5/ID04)', { todo: 'R5 — oggi permesso; si chiude in F0-2' },
  async () => { await assertFails(getMetadata(ref(st('stranger'), 'songs/s1/sax.png'))); });
test('storage: l\'editor NON elimina (R5/ID04)', { todo: 'R5 — oggi permesso (write include delete); F0-2' },
  async () => { await assertFails(deleteObject(ref(st('editor'), 'songs/s1/basso.png'))); });
test('storage: l\'admin elimina', async () => { await assertSucceeds(deleteObject(ref(st('admin'), 'songs/s1/sax.png'))); });
