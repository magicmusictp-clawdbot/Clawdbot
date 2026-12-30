/* keys.js — tonalità di esecuzione da un elenco (v54).
   Funzioni pure (nessun accesso a IndexedDB o al DOM): coperte da tests/sync/keys.test.mjs.

   L'elenco dice in che tonalità la band SUONA un brano («playKey»). L'app non riscrive il
   testo: imposta il «Tono» (transpose) del brano, così gli accordi si vedono già trasposti,
   ed è la stessa trasposizione che si sincronizza a tutti.
   Tono = tonalità di esecuzione − tonalità in cui sono scritti gli accordi.
   La tonalità scritta è quella del brano (campo tonalità o {key:} nel testo); se manca, si
   deduce dagli accordi, ma SOLO se il risultato è netto: nei casi incerti il brano si salta
   e finisce nel riepilogo. Mai creati brani, mai toccato il testo. */
import { parseSong, noteToIndex } from './chordpro.js';

const SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLAT  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
// Nomi abituali delle tonalità: bemolle dove si usano (Bb, Eb, F...; Cm, Fm, Bbm...).
const MAJ_NAMES = ['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const MIN_NAMES = ['Cm','C#m','Dm','Ebm','Em','Fm','F#m','Gm','G#m','Am','Bbm','Bm'];
const IT = { do:'C', re:'D', mi:'E', fa:'F', sol:'G', la:'A', si:'B' };

export function keyLabel(root, minor){ return (minor ? MIN_NAMES : MAJ_NAMES)[((root % 12) + 12) % 12]; }

/* "Lam", "La-", "la minore", "Sib", "Do#", "F#m", "Bb", "A min" -> { root, minor, label }; altrimenti null. */
export function parseKeyName(raw){
  const s = String(raw == null ? '' : raw).trim().replace(/\s+/g, ' ');
  if (!s) return null;
  const m = s.match(/^(do|re|mi|fa|sol|la|si|[a-g])\s?(#|♯|b|♭|diesis|bemolle)?\s?(minore|minor|min|maggiore|major|maj|m|-)?$/i);
  if (!m) return null;
  const r = m[1].toLowerCase();
  const letter = IT[r] || r.toUpperCase();
  const accRaw = (m[2] || '').toLowerCase();
  const acc = (accRaw === '#' || accRaw === '♯' || accRaw === 'diesis') ? '#'
            : (accRaw === 'b' || accRaw === '♭' || accRaw === 'bemolle') ? 'b' : '';
  const root = noteToIndex(letter + acc);
  if (root === null || root === undefined) return null;
  const q = (m[3] || '').toLowerCase();
  const minor = q === 'm' || q === '-' || q === 'min' || q === 'minor' || q === 'minore';
  return { root, minor, label: keyLabel(root, minor) };
}

/* Accordi del brano, in ordine: [{ root, q }] con q = 'maj' | 'min' | 'dim' | 'any'. */
export function chordsOf(body){
  const out = [];
  for (const sec of parseSong(body || '').sections){
    for (const ln of sec.lines){
      if (ln.type !== 'lyric') continue;
      for (const p of ln.parts){
        if (!p.chord) continue;
        const m = String(p.chord).match(/^\(?([A-G](?:#|b)?)(.*)$/);
        if (!m) continue;
        const root = noteToIndex(m[1]);
        if (root === null || root === undefined) continue;
        const rest = m[2].split('/')[0];
        const q = /^(dim|°|m7b5|ø)/.test(rest) ? 'dim'
                : /^m(?!aj)/.test(rest) ? 'min'
                : /^(5|sus)/.test(rest) ? 'any' : 'maj';
        out.push({ root, q });
      }
    }
  }
  return out;
}

// Accordi «di casa» per grado (semitoni dalla tonica).
const MAJOR_DEG = { 0:'maj', 2:'min', 4:'min', 5:'maj', 7:'maj', 9:'min', 11:'dim' };
const MINOR_DEG = { 0:'min', 2:'dim', 3:'maj', 5:'min', 7:['min','maj'], 8:'maj', 10:'maj' };
function fits(deg, q, table){
  const want = table[deg];
  if (want === undefined) return false;
  if (q === 'any') return true;
  return Array.isArray(want) ? want.includes(q) : want === q;
}

/* Deduce la tonalità scritta dagli accordi, nel modo indicato (maggiore o minore: lo dice
   l'elenco). Ritorna { root, minor, label } solo se il risultato è netto, altrimenti null. */
export function detectKey(body, minor){
  const ch = chordsOf(body);
  if (ch.length < 3) return null;
  const table = minor ? MINOR_DEG : MAJOR_DEG;
  const tonicQ = minor ? 'min' : 'maj';
  const scores = [];
  for (let t = 0; t < 12; t++){
    let fit = 0, tonic = 0;
    for (const c of ch){
      const deg = ((c.root - t) % 12 + 12) % 12;
      if (fits(deg, c.q, table)) fit++;
      if (deg === 0 && (c.q === tonicQ || c.q === 'any')) tonic++;
    }
    const first = ch[0], last = ch[ch.length - 1];
    const isTonic = c => c.root === t && (c.q === tonicQ || c.q === 'any');
    const score = fit / ch.length * 10 + tonic / ch.length * 4 + (isTonic(first) ? 2 : 0) + (isTonic(last) ? 2 : 0);
    scores.push({ t, score, fitRatio: fit / ch.length });
  }
  scores.sort((a, b) => b.score - a.score);
  const [best, second] = scores;
  if (best.fitRatio < 0.6 || best.score - second.score < 1.5) return null;
  return { root: best.t, minor: !!minor, label: keyLabel(best.t, minor) };
}

// Confronto dei titoli tollerante (v57): senza accenti, apostrofi e punteggiatura, «&» = «e».
// Così «Bamboléo» = «BAMBOLEO», «Can't Take…» = «CANT TAKE…», «A mano a mano (femminile)» =
// «A MANO A MANO - FEMMINILE».
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/['’`´]/g, '').replace(/&/g, ' e ').replace(/[^a-z0-9]+/g, ' ').trim();
const toneOf = semis => { const d = ((semis % 12) + 12) % 12; return d > 6 ? d - 12 : d; };   // -5..+6

/* Tonalità in cui SUONA il brano (scritta + Tono), per la libreria e l'elenco esportato. */
export function soundingKey(song){
  const k = parseKeyName(song && song.key) || parseKeyName(parseSong((song && song.body) || '').meta.key);
  if (!k) return '';
  return keyLabel(k.root + (Number(song.transpose) || 0), k.minor);
}

/* Piano di importazione delle tonalità di esecuzione. data = { songs: [{ shareId?, title, artist?, playKey }] } */
export function planKeys(songs, data){
  if (!data || !Array.isArray(data.songs)) throw new Error('File non valido: manca l\'elenco "songs".');
  const byShare = new Map(), byKey = new Map(), byTitle = new Map();
  for (const s of songs){
    if (s.shareId) byShare.set(s.shareId, s);
    const k = norm(s.title) + '|' + norm(s.artist); byKey.set(k, byKey.has(k) ? null : s);   // null = ambiguo
    const t = norm(s.title); byTitle.set(t, byTitle.has(t) ? null : s);
  }
  const plan = { apply: [], same: [], notFound: [], invalid: [], ambiguous: [], uncertain: [], mode: [], noChords: [] };
  const seen = new Set();
  for (const r of data.songs){
    if (r.playKey === undefined || r.playKey === null || String(r.playKey).trim() === '') continue;
    const label = (r.title || '?') + (r.artist ? ' — ' + r.artist : '');
    const target = parseKeyName(r.playKey);
    if (!target){ plan.invalid.push(label + ' («' + r.playKey + '»)'); continue; }
    let s = (r.shareId && byShare.get(r.shareId)) || null;
    if (!s){
      // Titolo + artista; se l'artista è scritto in un altro modo («Rettore» / «Donatella
      // Rettore»), basta il titolo, ma solo se nella libreria (o nel repertorio) è unico.
      const k = norm(r.title) + '|' + norm(r.artist);
      if (r.artist && byKey.get(k) === null){ plan.ambiguous.push(label); continue; }
      s = (r.artist && byKey.get(k)) || null;
      if (!s){
        if (byTitle.get(norm(r.title)) === null){ plan.ambiguous.push(label); continue; }
        s = byTitle.get(norm(r.title)) || null;
      }
    }
    if (!s){ plan.notFound.push(label); continue; }
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const title = s.title || label;
    const parsed = parseSong(s.body || '');
    const hasChords = chordsOf(s.body).length > 0;
    const stored = parseKeyName(s.key) || parseKeyName(parsed.meta.key);
    if (!hasChords){
      // Solo spartito: niente da trasporre. Se il brano non ha tonalità, si scrive quella dell'elenco.
      if (!stored) plan.apply.push({ id: s.id, title, setKey: target.label, transpose: null, target: target.label });
      else if (stored.root === target.root && stored.minor === target.minor) plan.same.push(title);
      else plan.noChords.push(title + ' (è in ' + stored.label + ', elenco: ' + target.label + ')');
      continue;
    }
    let written = stored, detected = false;
    if (!written){ written = detectKey(s.body, target.minor); detected = !!written; }
    if (!written){ plan.uncertain.push(title); continue; }
    if (written.minor !== target.minor){ plan.mode.push(title + ' (scritta in ' + written.label + ', elenco: ' + target.label + ')'); continue; }
    const to = toneOf(target.root - written.root);
    const from = Number(s.transpose) || 0;
    if (toneOf(from - to) === 0 && !detected){ plan.same.push(title); continue; }
    plan.apply.push({ id: s.id, title, from, transpose: to, written: written.label, target: target.label,
      detected, setKey: detected ? written.label : null });
  }
  return plan;
}
