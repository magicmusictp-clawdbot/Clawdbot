/* bpm.js — elenco brani leggero e importazione dei BPM (v43).
   Funzioni pure (nessun accesso a IndexedDB o al DOM): coperte da tests/sync/bpm.test.mjs.

   Esporta elenco: solo titolo, artista, tonalità, BPM e shareId (niente testi né
   spartiti): un file piccolo da mandare a chi cerca i BPM. Dalla v54 c'è anche playKey,
   la tonalità in cui il brano SUONA (scritta + Tono): vedi keys.js.
   Importa BPM: abbina per shareId, poi per titolo+artista (come db.songMatchKey).
   Regole di sicurezza: non crea brani, non tocca un BPM già presente, salta i valori
   fuori misura (30–300) e i titoli ambigui (due brani con lo stesso titolo+artista). */

import { soundingKey } from './keys.js';

const norm = s => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const keyOf = s => norm(s.title) + '|' + norm(s.artist);
const hasBpm = s => s.bpm !== undefined && s.bpm !== null && s.bpm !== '' && Number(s.bpm) > 0;

export function songListExport(songs, now = new Date()){
  return {
    app: 'offsong', kind: 'song-list', format: 1, exported: now.toISOString(),
    songs: songs.map(s => ({
      shareId: s.shareId || '', title: s.title || '', artist: s.artist || '',
      key: s.key || '', playKey: soundingKey(s), bpm: hasBpm(s) ? Number(s.bpm) : null
    }))
  };
}

export function planBpm(songs, data){
  if (!data || !Array.isArray(data.songs)) throw new Error('File non valido: manca l\'elenco "songs".');
  const byShare = new Map(), byKey = new Map();
  for (const s of songs){
    if (s.shareId) byShare.set(s.shareId, s);
    const k = keyOf(s); byKey.set(k, byKey.has(k) ? null : s);    // null = ambiguo
  }
  const plan = { apply: [], kept: [], notFound: [], invalid: [], ambiguous: [] };
  const seen = new Set();
  for (const r of data.songs){
    const label = (r.title || '?') + (r.artist ? ' — ' + r.artist : '');
    if (r.bpm === undefined || r.bpm === null || r.bpm === '') continue;   // riga con la sola tonalità (v54)
    const bpm = Math.round(Number(r.bpm));
    if (!(bpm >= 30 && bpm <= 300)){ plan.invalid.push(label); continue; }
    let s = (r.shareId && byShare.get(r.shareId)) || null;
    if (!s){
      const k = keyOf(r);
      if (byKey.get(k) === null){ plan.ambiguous.push(label); continue; }
      s = byKey.get(k) || null;
    }
    if (!s){ plan.notFound.push(label); continue; }
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    if (hasBpm(s)){ plan.kept.push({ id: s.id, title: s.title, current: Number(s.bpm), proposed: bpm }); continue; }
    plan.apply.push({ id: s.id, title: s.title, bpm });
  }
  return plan;
}
