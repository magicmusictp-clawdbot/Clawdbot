/* =========================================================================
   chordpro.js — Motore ChordPro (parsing, trasposizione, auto-formattazione)
   Nessuna dipendenza. Funziona nel browser (import type="module")
   e in Node per i test (import da un .mjs).
   ========================================================================= */

// --- Note e indici --------------------------------------------------------
const SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLAT  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];

const NOTE_INDEX = {
  'C':0,'B#':0,'C#':1,'Db':1,'D':2,'C##':2,'D#':3,'Eb':3,'E':4,'Fb':4,
  'E#':5,'F':5,'F#':6,'Gb':6,'G':7,'G#':8,'Ab':8,'A':9,'A#':10,'Bb':10,
  'B':11,'Cb':11
};

// Tonalità che preferiscono i bemolle
const FLAT_KEYS = new Set(['F','Bb','Eb','Ab','Db','Gb','Dm','Gm','Cm','Fm','Bbm','Ebm']);

export function noteToIndex(note){
  return NOTE_INDEX[note] ?? null;
}

function shiftNote(note, semis, useFlats){
  const i = noteToIndex(note);
  if (i === null) return note;
  const j = (((i + semis) % 12) + 12) % 12;
  return (useFlats ? FLAT : SHARP)[j];
}

/**
 * Traspone un singolo accordo (es. "C#m7/G#") di `semis` semitoni.
 * Mantiene la parte "qualità" (m7, sus4, add9, ...) invariata.
 */
export function transposeChord(chord, semis, useFlats=false, respell=false){
  if (!chord) return chord;
  // respell (v58): anche senza trasporre, riscrive le note con diesis/bemolle della tonalità.
  if (!respell && ((semis % 12) + 12) % 12 === 0) return chord;
  // supporta "N.C." e simili
  const m = chord.match(/^([A-G](?:#|b)?)(.*)$/);
  if (!m) return chord;
  let root = m[1];
  let rest = m[2];
  let bass = null;
  const slash = rest.indexOf('/');
  if (slash >= 0){
    const after = rest.slice(slash + 1);
    const bm = after.match(/^([A-G](?:#|b)?)(.*)$/);
    if (bm){
      bass = shiftNote(bm[1], semis, useFlats) + bm[2];
      rest = rest.slice(0, slash);
    }
  }
  let out = shiftNote(root, semis, useFlats) + rest;
  if (bass !== null) out += '/' + bass;
  return out;
}

/** True se `useFlats` andrebbe usato per una data tonalità di destinazione. */
export function preferFlats(targetKey){
  if (!targetKey) return false;
  return FLAT_KEYS.has(targetKey.trim());
}

/** Traspone un'etichetta di tonalità (es. "Am" -> "Bm"). */
export function transposeKey(key, semis, useFlats=false){
  return transposeChord(key, semis, useFlats);
}

// --- Riconoscimento accordi (per l'auto-formattazione) --------------------
const CHORD_RE = /^\(?[A-G](?:#|b)?(?:m|min|maj|M|dim|aug|sus|add|°|ø)?[0-9]?(?:[b#]?(?:5|6|7|9|11|13))*(?:sus[0-9]|add[0-9]+)?(?:\/[A-G](?:#|b)?)?\)?$/;

// --- Notazione ITALIANA (Do Re Mi Fa Sol La Si) ----------------------------
// Alcuni usano il sistema latino. Riconosciamo questi accordi e li convertiamo
// in anglosassone (A..G) PRIMA del salvataggio, così il motore di
// trasposizione (che lavora in A..G) funziona sempre.
const IT2EN = { do:'C', re:'D', mi:'E', fa:'F', sol:'G', la:'A', si:'B' };
const IT_ROOT = '(?:do|re|mi|fa|sol|la|si)';
// Stessa struttura di CHORD_RE ma con radici italiane (anche nel basso dopo /).
const CHORD_RE_IT = new RegExp(
  '^' + IT_ROOT + '(?:#|b)?(?:m|min|maj|M|dim|aug|sus|add|°|ø)?[0-9]?' +
  '(?:[b#]?(?:5|6|7|9|11|13))*(?:sus[0-9]|add[0-9]+)?' +
  '(?:\\/' + IT_ROOT + '(?:#|b)?)?$', 'i');

/** Se `tok` è un accordo in notazione italiana, lo converte in A..G; altrimenti null. */
export function italianChordToAnglo(tok){
  if (!tok || !CHORD_RE_IT.test(tok.trim())) return null;
  // Converte la radice (e l'eventuale basso dopo '/'), lasciando la qualità.
  return tok.trim().replace(
    new RegExp('(^|\\/)(' + IT_ROOT + ')(#|b)?', 'gi'),
    (_m, pre, root, acc) => pre + IT2EN[root.toLowerCase()] + (acc || '')
  );
}

/** Converte in anglosassone SOLO gli accordi tra [ ... ] (mai il testo). */
export function toAnglo(text){
  return (text || '').replace(/\[([^\]]*)\]/g, (full, inner) => {
    const a = italianChordToAnglo(inner);
    return a ? '[' + a + ']' : full;
  });
}

export function isChordToken(token){
  if (!token) return false;
  if (token === 'N.C.' || token === 'NC' || token === '%' || token === '|' || token === '-') return true;
  return CHORD_RE.test(token) || CHORD_RE_IT.test(token);
}

export function isChordLine(line){
  const t = line.trim();
  if (!t) return false;
  // una riga con parentesi quadre è già ChordPro: non è una "chord line" testuale
  if (t.includes('[') || t.startsWith('{') || t.startsWith('#')) return false;
  const tokens = t.split(/\s+/);
  const chords = tokens.filter(isChordToken).length;
  return chords >= 1 && chords / tokens.length >= 0.6;
}

// --- Auto-formattazione: testo "accordi sopra parole" -> ChordPro ----------
function mergeChordLine(chordLine, lyricLine){
  const inserts = [];
  const re = /\S+/g; let m;
  while ((m = re.exec(chordLine)) !== null){
    inserts.push({ col: m.index, chord: m[0] });
  }
  if (inserts.length === 0) return lyricLine || '';
  let lyric = lyricLine || '';
  const maxCol = inserts[inserts.length - 1].col;
  if (lyric.length < maxCol) lyric = lyric.padEnd(maxCol, ' ');
  let res = '';
  let prev = 0;
  for (const ins of inserts){
    res += lyric.slice(prev, ins.col);
    res += '[' + ins.chord + ']';
    prev = ins.col;
  }
  res += lyric.slice(prev);
  return res;
}

function chordOnlyLine(chordLine){
  return chordLine.trim().split(/\s+/).map(c => '[' + c + ']').join(' ');
}

/** Rileva se il testo è già in formato ChordPro. */
export function looksLikeChordPro(text){
  const lines = text.split(/\r?\n/);
  let bracket = 0, brace = 0, total = 0;
  for (const l of lines){
    if (!l.trim()) continue;
    total++;
    if (/\[[A-G0-9]/.test(l)) bracket++;
    if (/^\s*\{/.test(l)) brace++;
  }
  if (total === 0) return false;
  return (bracket + brace) / total >= 0.25;
}

/**
 * Converte testo generico (accordi su una riga, testo sotto) in ChordPro.
 * Se il testo è già ChordPro, lo restituisce invariato.
 */
export function autoFormat(text){
  if (!text) return '';
  if (looksLikeChordPro(text)) return text;
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++){
    const line = lines[i];
    if (isChordLine(line)){
      const next = lines[i + 1];
      if (next !== undefined && next.trim() && !isChordLine(next)){
        out.push(mergeChordLine(line, next));
        i++; // consuma la riga del testo
      } else {
        out.push(chordOnlyLine(line));
      }
    } else {
      out.push(line);
    }
  }
  return out.join('\n');
}

// --- Import da OnSong -------------------------------------------------------
// OnSong usa intestazioni di sezione come righe di testo semplice
// (Intro, Verse, Chorus, ...) e a volte accordi "nudi" senza parentesi.
const ONSONG_SECTION = {
  chorus:'start_of_chorus', ritornello:'start_of_chorus', refrain:'start_of_chorus', rit:'start_of_chorus',
  verse:'start_of_verse', verso:'start_of_verse', strofa:'start_of_verse',
  bridge:'start_of_bridge', ponte:'start_of_bridge'
};
const ONSONG_GENERIC = new Set([
  'intro','interlude','interludio','break','stacco','coda','outro','finale','ending',
  'pre-chorus','prechorus','pre chorus','solo','assolo','instrumental','strumentale',
  'hook','vamp','tag','turnaround','riff','inciso','special','breakdown','reprise','ripresa'
]);

function onsongHeaderDirective(line){
  const t = line.trim();
  const m = t.match(/^([A-Za-zàèéìòùÀÈÉÌÒÙ'’.\/ -]+?)\s*(\d+)?\s*:?\s*$/);
  if (!m) return null;
  const key = m[1].trim().toLowerCase().replace(/[’']/g, "'");
  const raw = t.replace(/\s*:\s*$/, '');
  if (ONSONG_SECTION[key]) return `{${ONSONG_SECTION[key]}: ${raw}}`;
  if (ONSONG_GENERIC.has(key)) return `{start_of_section: ${raw}}`;
  return null;
}
function wrapBareChordLine(line){
  return line.trim().split(/\s+/)
    .map(tok => (isChordToken(tok) && !/^x\d+$/i.test(tok) && tok !== '%') ? `[${tok}]` : tok)
    .join('  ');
}

/** Normalizza un file ChordPro esportato da OnSong nel nostro formato. */
export function importOnSong(text){
  const lines = (text || '').split(/\r?\n/);
  const out = [];
  for (const raw of lines){
    const line = raw.replace(/\s+$/, '');
    if (/^\s*\{/.test(line)){ out.push(line); continue; }     // direttiva: invariata
    const hd = onsongHeaderDirective(line);
    if (hd){ out.push(hd); continue; }                         // intestazione sezione
    if (line.trim() && !line.includes('[') && isChordLine(line)){
      out.push(wrapBareChordLine(line)); continue;             // accordi nudi -> [accordi]
    }
    out.push(line);
  }
  return out.join('\n');
}

/**
 * Importatore "intelligente": gestisce testo incollato da siti di accordi
 * (es. Ultimate Guitar con sezioni tra [ ] e accordi sopra il testo),
 * export OnSong e generico "accordi sopra parole". Restituisce ChordPro.
 */
export function importText(text){
  const lines = (text || '').split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++){
    const line = lines[i].replace(/\s+$/, '');
    // Sezione tra parentesi quadre, stile Ultimate Guitar: [Intro], [Verse 1]...
    const sec = line.match(/^\s*\[([^\]]+)\]\s*$/);
    if (sec && !isChordToken(sec[1].trim())){
      out.push(onsongHeaderDirective(sec[1].trim()) || `{start_of_section: ${sec[1].trim()}}`);
      continue;
    }
    if (/^\s*\{/.test(line)){ out.push(line); continue; }     // direttiva
    const hd = onsongHeaderDirective(line);                    // intestazione testuale
    if (hd){ out.push(hd); continue; }
    if (line.includes('[')){ out.push(line); continue; }       // già accordi inline
    if (line.trim() && isChordLine(line)){
      const next = lines[i + 1];
      if (next !== undefined && next.trim() && !isChordLine(next) &&
          !/^\s*\[/.test(next) && !onsongHeaderDirective(next)){
        out.push(mergeChordLine(line, next)); i++;             // accordi + testo -> inline
      } else {
        out.push(wrapBareChordLine(line));                     // riga di soli accordi
      }
      continue;
    }
    out.push(line);
  }
  return toAnglo(out.join('\n'));   // Do Re Mi -> C D E (solo negli accordi [ ])
}

// --- Parsing ChordPro -> struttura ----------------------------------------
const META_ALIASES = {
  t: 'title', title: 'title',
  st: 'subtitle', subtitle: 'subtitle',
  artist: 'artist', composer: 'composer', album: 'album', year: 'year',
  key: 'key', capo: 'capo', tempo: 'tempo', time: 'time', duration: 'duration'
};

const SECTION_STARTS = {
  soc: 'chorus', start_of_chorus: 'chorus',
  sov: 'verse', start_of_verse: 'verse',
  sob: 'bridge', start_of_bridge: 'bridge',
  sot: 'tab', start_of_tab: 'tab',
  sog: 'grid', start_of_grid: 'grid',
  sos: 'section', start_of_section: 'section', sop: 'section', start_of_part: 'section'
};
const SECTION_ENDS = new Set(['eoc','end_of_chorus','eov','end_of_verse','eob','end_of_bridge','eot','end_of_tab','eog','end_of_grid','eos','end_of_section','eop','end_of_part']);

function parseLyricLine(line){
  if (line.indexOf('[') === -1) return [{ chord: null, text: line }];
  const parts = [];
  const first = line.indexOf('[');
  if (first > 0) parts.push({ chord: null, text: line.slice(0, first) });
  const rx = /\[([^\]]*)\]([^\[]*)/g;
  let m;
  while ((m = rx.exec(line)) !== null){
    parts.push({ chord: m[1], text: m[2] });
  }
  return parts;
}

export function parseSong(text){
  const meta = {};
  const sections = [];
  let current = null;

  const ensureSection = (type) => {
    if (!current || current.type !== type){
      current = { type, label: null, lines: [] };
      sections.push(current);
    }
    return current;
  };
  const freeSection = () => ensureSection('none');

  const lines = (text || '').split(/\r?\n/);
  for (let raw of lines){
    const line = raw.replace(/\s+$/,'');
    const dir = line.match(/^\s*\{\s*([^:}]+?)\s*(?::\s*([\s\S]*?))?\s*\}\s*$/);
    if (dir){
      const name = dir[1].toLowerCase().replace(/[\s-]+/g,'_');
      const value = (dir[2] || '').trim();
      if (META_ALIASES[name]){
        meta[META_ALIASES[name]] = value;
      } else if (SECTION_STARTS[name]){
        current = { type: SECTION_STARTS[name], label: value || null, lines: [] };
        sections.push(current);
      } else if (SECTION_ENDS.has(name)){
        current = null;
      } else if (name === 'comment' || name === 'c' || name === 'ci' || name === 'comment_italic'){
        ensureSection(current ? current.type : 'none');
        current.lines.push({ type: 'comment', text: value });
      } else {
        // direttiva ignota: la conserviamo come meta grezza
        if (value) meta[name] = value;
      }
      continue;
    }
    if (/^\s*#/.test(line)) continue; // commento ChordPro
    if (!line.trim()){
      if (current && current.lines.length){
        current.lines.push({ type: 'empty' });
      }
      continue;
    }
    if (current && current.type === 'tab'){
      current.lines.push({ type: 'tab', text: raw });
      continue;
    }
    const sec = current || freeSection();
    sec.lines.push({ type: 'lyric', parts: parseLyricLine(line) });
  }

  // pulizia: togli empty finali
  for (const s of sections){
    while (s.lines.length && s.lines[s.lines.length-1].type === 'empty') s.lines.pop();
  }
  return { meta, sections: sections.filter(s => s.lines.length) };
}

/** Calcola la tonalità mostrata dato transpose e capo. */
export function displayedKey(meta, transpose, capo){
  if (!meta || !meta.key) return null;
  const useFlats = preferFlats(transposeKey(meta.key, transpose, false));
  return transposeKey(meta.key, transpose - capo, useFlats);
}
