// Tonalità di esecuzione da un elenco (v54): lettura dei nomi, deduzione dagli accordi, piano.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseKeyName, detectKey, planKeys, soundingKey } from '../../docs/keys.js';

test('legge i nomi delle tonalità, anche all\'italiana', () => {
  const L = x => (parseKeyName(x) || {}).label;
  assert.equal(L('Lam'), 'Am'); assert.equal(L('La-'), 'Am'); assert.equal(L('la minore'), 'Am');
  assert.equal(L('Sol'), 'G'); assert.equal(L('SIb'), 'Bb'); assert.equal(L('Do#'), 'Db');
  assert.equal(L('Fa# m'), 'F#m'); assert.equal(L('Mib'), 'Eb'); assert.equal(L('Re maggiore'), 'D');
  assert.equal(L('Bb'), 'Bb'); assert.equal(L('F#m'), 'F#m'); assert.equal(L('A min'), 'Am'); assert.equal(L('E'), 'E');
  assert.equal(parseKeyName('capo 2'), null); assert.equal(parseKeyName(''), null); assert.equal(parseKeyName('H'), null);
});

test('deduce la tonalità scritta dagli accordi solo quando è netta', () => {
  const g = '[G]uno [Em]due [C]tre [D]quattro\n[G]uno [C]due [D]tre [G]fine';
  assert.equal(detectKey(g, false).label, 'G');
  assert.equal(detectKey(g, true).label, 'Em');          // stessi accordi, modo minore: relativa
  const am = '[Am]uno [Dm]due [E7]tre [Am]quattro\n[F]uno [G]due [E]tre [Am]fine';
  assert.equal(detectKey(am, true).label, 'Am');
  assert.equal(detectKey('[C]uno [D]due', false), null, 'troppo pochi accordi');
  assert.equal(detectKey('[C]a [F#]b [Bb]c [E]d [Ab]e [D]f', false), null, 'accordi sparsi: incerta');
});

const lib = [
  { id: 'a', shareId: 's-a', title: 'BRIVIDI', artist: 'Mahmood', key: 'G', transpose: 0, body: '[G]uno [C]due' },
  { id: 'b', shareId: 's-b', title: 'CARUSO', artist: 'Lucio Dalla', key: '', transpose: 2,
    body: '[Am]uno [Dm]due [E7]tre [Am]quattro\n[F]uno [G]due [E]tre [Am]fine' },
  { id: 'c', shareId: 's-c', title: 'SOLO PDF', artist: 'X', key: '', body: '', media: [{ kind: 'pdf' }] },
  { id: 'd', shareId: 's-d', title: 'GIÀ GIUSTA', artist: 'X', key: 'D', transpose: -2, body: '[D]x' },
  { id: 'e', shareId: 's-e', title: 'MAGGIORE', artist: 'X', key: 'C', body: '[C]x' },
  { id: 'f', shareId: 's-f', title: 'SPARSA', artist: 'X', key: '', body: '[C]a [F#]b [Bb]c [E]d [Ab]e [D]f' },
  { id: 'g', shareId: 's-g', title: 'DOPPIO', artist: 'A' }, { id: 'h', shareId: 's-h', title: 'doppio', artist: 'B' },
  { id: 'i', shareId: 's-i', title: 'PDF IN RE', artist: 'X', key: 'D', body: '' },
];

test('imposta il Tono: tonalità di esecuzione − tonalità scritta, nel verso più corto', () => {
  const p = planKeys(lib, { songs: [
    { shareId: 's-a', title: 'BRIVIDI', playKey: 'Mi' },            // G -> E: -3
    { title: 'caruso', artist: 'lucio  dalla', playKey: 'Dom' },     // Am (dedotta) -> Cm: +3
    { title: 'SOLO PDF', playKey: 'Fa' },                            // nessun accordo: solo etichetta
  ]});
  assert.deepEqual(p.apply.map(a => [a.id, a.transpose, a.setKey]), [['a', -3, null], ['b', 3, 'Am'], ['c', null, 'F']]);
  assert.equal(p.apply[1].detected, true); assert.equal(p.apply[1].from, 2);
});

test('salta i casi dubbi e li elenca: nessun brano toccato a caso', () => {
  const p = planKeys(lib, { songs: [
    { shareId: 's-d', title: 'GIÀ GIUSTA', playKey: 'C' },           // D con Tono -2 = C: già giusta
    { shareId: 's-e', title: 'MAGGIORE', playKey: 'Am' },            // scritta maggiore, elenco minore
    { shareId: 's-f', title: 'SPARSA', playKey: 'G' },               // non deducibile
    { title: 'DOPPIO', playKey: 'G' },                               // due brani con questo titolo
    { title: 'NON C\'È', playKey: 'G' },
    { shareId: 's-a', title: 'BRIVIDI', playKey: 'capo 2' },
    { shareId: 's-i', title: 'PDF IN RE', playKey: 'E' },            // solo spartito, altra tonalità
    { shareId: 's-a', title: 'BRIVIDI', bpm: 120 },                  // riga senza tonalità: ignorata
  ]});
  assert.equal(p.apply.length, 0);
  assert.deepEqual(p.same, ['GIÀ GIUSTA']);
  assert.equal(p.mode.length, 1); assert.deepEqual(p.uncertain, ['SPARSA']);
  assert.equal(p.ambiguous.length, 1); assert.equal(p.notFound.length, 1); assert.equal(p.invalid.length, 1);
  assert.equal(p.noChords.length, 1);
});

test('tonalità in cui suona il brano (per la libreria e l\'elenco esportato)', () => {
  assert.equal(soundingKey({ key: 'G', transpose: -3 }), 'E');
  assert.equal(soundingKey({ key: 'Am', transpose: 3 }), 'Cm');
  assert.equal(soundingKey({ key: '', body: '{key: D}\n[D]x', transpose: 1 }), 'Eb');
  assert.equal(soundingKey({ key: '' }), '');
});

test('file sbagliato: errore chiaro', () => {
  assert.throws(() => planKeys(lib, { brani: [] }), /manca l'elenco/);
});

test('titoli scritti in modo diverso: accenti, apostrofi, punteggiatura, artista diverso (v57)', () => {
  const lib2 = [
    { id: 'b1', shareId: 'x1', title: 'BAMBOLEO', artist: 'GIPSY KINGS', key: 'Em', body: '[Em]x' },
    { id: 'b2', shareId: 'x2', title: "CANT TAKE MY EYES OFF YOU", artist: 'Gloria Gaynor', key: 'E', body: '[E]x' },
    { id: 'b3', shareId: 'x3', title: 'A MANO A MANO', artist: 'Rino Gaetano', key: 'C', body: '[C]x' },
    { id: 'b4', shareId: 'x4', title: 'A MANO A MANO - FEMMINILE', artist: 'Rino Gaetano', key: 'C', body: '[C]x' },
    { id: 'b5', shareId: 'x5', title: 'KOBRA', artist: 'Donatella Rettore', key: 'Am', body: '[Am]x' },
    { id: 'b6', shareId: 'x6', title: 'QUANDO', artist: 'Pino Daniele', key: 'Em', body: '[Em]x' },
    { id: 'b7', shareId: 'x7', title: 'QUANDO', artist: 'Altro', key: 'C', body: '[C]x' },
  ];
  const p = planKeys(lib2, { songs: [
    { title: 'Bamboléo', artist: 'Gipsy Kings', playKey: 'F♯m' },
    { title: "Can't Take My Eyes Off You", artist: 'Gloria Gaynor', playKey: 'B♭' },
    { title: 'A mano a mano (femminile)', artist: 'Rino Gaetano', playKey: 'E' },
    { title: 'Kobra', artist: 'Rettore', playKey: 'Cm' },
    { title: 'Quando', artist: 'Pino Daniele', playKey: 'Em' },     // titolo doppio, ma l'artista decide
    { title: 'Quando', artist: 'Sconosciuto', playKey: 'G' },       // titolo doppio e artista ignoto: saltato
  ]});
  assert.deepEqual(p.apply.map(a => [a.id, a.transpose]), [['b1', 2], ['b2', 6], ['b4', 4], ['b5', 3]]);
  assert.deepEqual(p.same, ['QUANDO']); assert.equal(p.ambiguous.length, 1);
});

test('enarmonia: la tonalità d\'arrivo ha il nome abituale e gli accordi la seguono (v58)', async () => {
  const { keyLabel } = await import('../../docs/keys.js');
  const { transposeChord } = await import('../../docs/chordpro.js');
  assert.equal(keyLabel(9 + 1, true), 'Bbm'); assert.equal(keyLabel(3, false), 'Eb'); assert.equal(keyLabel(8, false), 'Ab');
  assert.equal(keyLabel(6, false), 'F#'); assert.equal(keyLabel(1, true), 'C#m'); assert.equal(keyLabel(8, true), 'G#m');
  assert.equal(transposeChord('A#m', 0, true), 'A#m', 'senza riscrittura resta com\'è');
  assert.equal(transposeChord('A#m7/G#', 0, true, true), 'Bbm7/Ab');
  assert.equal(transposeChord('Am', 1, true), 'Bbm');
});
