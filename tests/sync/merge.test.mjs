// Test unitari delle regole di fusione (docs/syncmerge.js, funzioni pure).
import test from 'node:test';
import assert from 'node:assert/strict';
import { songFields, mergeSongFields, baseFor, unionAttMeta, mergeSetlist } from '../../docs/syncmerge.js';

const base = songFields({ title: 'A', key: 'C', body: 'uno', tags: ['b', 'a'] });

test('campo cambiato solo sul cloud: vince il cloud', () => {
  const m = mergeSongFields(base, { ...base, body: 'due' }, base);
  assert.equal(m.result.body, 'due'); assert.deepEqual(m.conflicts, []);
});
test('campo cambiato solo in locale: resta locale e va caricato', () => {
  const m = mergeSongFields({ ...base, key: 'G' }, base, base);
  assert.equal(m.result.key, 'G'); assert.deepEqual(m.localChanges, ['key']);
});
test('campi diversi cambiati in due posti: si fondono', () => {
  const m = mergeSongFields({ ...base, key: 'G' }, { ...base, body: 'due' }, base);
  assert.equal(m.result.key, 'G'); assert.equal(m.result.body, 'due'); assert.deepEqual(m.conflicts, []);
});
test('stesso campo cambiato in due posti: conflitto, tiene il locale', () => {
  const m = mergeSongFields({ ...base, body: 'L' }, { ...base, body: 'C' }, base);
  assert.equal(m.result.body, 'L'); assert.deepEqual(m.conflicts, ['body']);
});
test('senza base ogni differenza è un conflitto (mai una scelta a caso)', () => {
  const m = mergeSongFields({ ...base, body: 'L' }, { ...base, body: 'C' }, null);
  assert.deepEqual(m.conflicts, ['body']);
});
test('tag confrontati senza badare all\'ordine', () => {
  const m = mergeSongFields(songFields({ tags: ['a', 'b'] }), songFields({ tags: ['b', 'a'] }), null);
  assert.deepEqual(m.conflicts, []);
});
test('base dai brani pre-v37: solo se il brano non è cambiato dall\'ultimo sync', () => {
  assert.ok(baseFor({ title: 'X', syncSig: 'S' }, 'S'));
  assert.equal(baseFor({ title: 'X', syncSig: 'S' }, 'ALTRA'), null);
  assert.equal(baseFor({ title: 'X' }, 'S'), null);
});
test('allegati: l\'unione non toglie mai quelli del cloud', () => {
  const u = unionAttMeta([{ id: 'a' }], [{ id: 'a' }, { id: 'b' }]);
  assert.deepEqual(u.map(x => x.id), ['a', 'b']);
});
test('scalette: modificata solo qui -> keep; solo sul cloud -> cloud; entrambe -> keep (ordine locale)', () => {
  const o = { kind: 'scaletta', isEditor: true, localIds: [], cloudIds: [] };
  assert.equal(mergeSetlist({ ...o, localSig: 'L', cloudSig: 'B', baseSig: 'B' }).action, 'keep');
  assert.equal(mergeSetlist({ ...o, localSig: 'B', cloudSig: 'C', baseSig: 'B' }).action, 'cloud');
  assert.equal(mergeSetlist({ ...o, localSig: 'L', cloudSig: 'C', baseSig: 'B' }).action, 'keep');
});
test('repertori cambiati in due posti: unione', () => {
  const r = mergeSetlist({ kind: '', isEditor: true, localSig: 'L', cloudSig: 'C', baseSig: 'B', localIds: ['1', '2'], cloudIds: ['2', '3'] });
  assert.equal(r.action, 'union'); assert.deepEqual(r.songIds, ['1', '2', '3']);
});
test('viewer senza base: prende il cloud', () => {
  assert.equal(mergeSetlist({ kind: '', isEditor: false, localSig: 'L', cloudSig: 'C', baseSig: '' }).action, 'cloud');
});
