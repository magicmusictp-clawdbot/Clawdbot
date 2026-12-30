// Elenco brani leggero e importazione dei BPM (v43): regole di sicurezza.
import test from 'node:test';
import assert from 'node:assert/strict';
import { songListExport, planBpm } from '../../docs/bpm.js';

const lib = [
  { id: 'a', shareId: 's-a', title: 'ENGLISHMAN IN NEW YORK', artist: 'Sting', key: 'Em', bpm: 110, body: 'testo lungo', media: [{ dataUrl: 'data:x' }] },
  { id: 'b', shareId: 's-b', title: 'SUPERSTITION', artist: 'Stevie Wonder', key: 'Ebm', bpm: null },
  { id: 'c', shareId: '', title: 'CARUSO', artist: 'Lucio Dalla', key: 'Dm', bpm: '' },
  { id: 'd', shareId: 's-d', title: 'DOPPIO', artist: 'X' }, { id: 'e', shareId: 's-e', title: 'doppio', artist: 'x ' },
];

test('l\'elenco esportato è leggero: niente testi né spartiti', () => {
  const out = songListExport(lib, new Date('2026-01-01'));
  assert.equal(out.kind, 'song-list');
  assert.deepEqual(Object.keys(out.songs[0]).sort(), ['artist', 'bpm', 'key', 'playKey', 'shareId', 'title']);
  assert.equal(out.songs[1].bpm, null);
  assert.ok(!JSON.stringify(out).includes('testo lungo') && !JSON.stringify(out).includes('data:x'));
});

test('riempie solo i BPM mancanti, abbinando per shareId o titolo+artista', () => {
  const p = planBpm(lib, { songs: [
    { shareId: 's-b', title: 'SUPERSTITION', artist: 'Stevie Wonder', bpm: 100 },
    { title: 'caruso', artist: 'lucio  dalla', bpm: 66.4 },
  ]});
  assert.deepEqual(p.apply, [{ id: 'b', title: 'SUPERSTITION', bpm: 100 }, { id: 'c', title: 'CARUSO', bpm: 66 }]);
});

test('non cambia un BPM già inserito (lo segnala con il valore proposto)', () => {
  const p = planBpm(lib, { songs: [{ shareId: 's-a', title: 'ENGLISHMAN IN NEW YORK', artist: 'Sting', bpm: 104 }] });
  assert.equal(p.apply.length, 0);
  assert.deepEqual(p.kept, [{ id: 'a', title: 'ENGLISHMAN IN NEW YORK', current: 110, proposed: 104 }]);
});

test('non crea brani, salta i titoli doppi e i valori assurdi', () => {
  const p = planBpm(lib, { songs: [
    { title: 'BRANO CHE NON C\'È', artist: 'Nessuno', bpm: 120 },
    { title: 'DOPPIO', artist: 'X', bpm: 90 },
    { shareId: 's-b', bpm: 0 }, { shareId: 's-b', bpm: 999 }, { shareId: 's-b', bpm: 'veloce' },
  ]});
  assert.equal(p.apply.length, 0);
  assert.equal(p.notFound.length, 1); assert.equal(p.ambiguous.length, 1); assert.equal(p.invalid.length, 3);
});

test('lo shareId vince sul titolo (brano rinominato)', () => {
  const p = planBpm(lib, { songs: [{ shareId: 's-b', title: 'TITOLO VECCHIO', artist: '?', bpm: 101 }] });
  assert.deepEqual(p.apply, [{ id: 'b', title: 'SUPERSTITION', bpm: 101 }]);
});

test('file sbagliato: errore chiaro', () => {
  assert.throws(() => planBpm(lib, { brani: [] }), /manca l'elenco/);
});
