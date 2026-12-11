/* =========================================================================
   OFFsong — Regole di fusione della sincronizzazione (funzioni pure).
   Nessun accesso a Firebase o IndexedDB: si testano in Node.

   Fusione "a 3 vie" per campo, con BASE = com'era il brano sul cloud
   all'ultimo sync riuscito:
     - campo uguale alla base in locale       -> prende il valore del cloud
     - campo uguale alla base sul cloud       -> tiene il valore locale
     - locale e cloud uguali                  -> nessun problema
     - cambiati entrambi, in modo diverso     -> CONFLITTO su quel campo
   Senza base (brano mai sincronizzato su questo dispositivo) ogni campo
   diverso è un conflitto: non si sceglie mai a caso, nessuno perde dati.
   ========================================================================= */

export const SONG_FIELDS = ['title', 'artist', 'key', 'bpm', 'capo', 'transpose', 'tags', 'body'];

function normField(f, v){
  if (f === 'tags') return Array.isArray(v) ? v.map(x => String(x)).sort() : [];
  if (f === 'bpm') return (v === undefined || v === '' ) ? null : v;
  if (f === 'capo' || f === 'transpose') return Number(v) || 0;
  return v == null ? '' : String(v);
}

/* Estrae e normalizza i campi sincronizzati di un brano (locale o cloud). */
export function songFields(obj){
  const out = {};
  for (const f of SONG_FIELDS) out[f] = normField(f, obj ? obj[f] : undefined);
  return out;
}

function same(a, b){ return JSON.stringify(a) === JSON.stringify(b); }

export function sameFields(a, b){
  return SONG_FIELDS.every(f => same(a[f], b[f]));
}

/* Fusione a 3 vie. local/cloud/base: oggetti normalizzati (songFields), base può essere null.
   Ritorna { result, conflicts: [campi], localChanges: [campi da caricare sul cloud] }. */
export function mergeSongFields(local, cloud, base){
  const result = {};
  const conflicts = [];
  const localChanges = [];
  for (const f of SONG_FIELDS){
    const l = local[f], c = cloud[f];
    if (same(l, c)){ result[f] = l; continue; }
    if (!base){ result[f] = l; conflicts.push(f); continue; }
    const b = base[f];
    if (same(l, b)){ result[f] = c; continue; }                    // cambiato solo sul cloud
    if (same(c, b)){ result[f] = l; localChanges.push(f); continue; } // cambiato solo in locale
    result[f] = l; conflicts.push(f);                               // cambiati entrambi
  }
  return { result, conflicts, localChanges };
}

/* Base da usare per un brano locale:
   - syncBase salvata (dalla v37 in poi);
   - per i brani sincronizzati prima della v37: se il brano NON è cambiato dall'ultimo
     sync (firma locale == firma salvata), la base coincide con il brano locale;
   - altrimenti nessuna base (non si può sapere cosa è cambiato). */
export function baseFor(local, localSig){
  if (local && local.syncBase) return songFields(local.syncBase);
  if (local && local.syncSig && localSig === local.syncSig) return songFields(local);
  return null;
}

/* Elenco allegati da scrivere sul documento del brano: quelli locali + quelli che il cloud
   aveva e questo dispositivo non ha (es. download non riuscito). Mai toglierne in silenzio. */
export function unionAttMeta(localMeta, cloudAtt){
  const out = [...(localMeta || [])];
  const ids = new Set(out.map(a => a && a.id));
  for (const a of (cloudAtt || [])){
    if (a && a.id && !ids.has(a.id)){ out.push(a); ids.add(a.id); }
  }
  return out;
}

/* Fusione delle scalette/repertori. sig* = firme già calcolate (locale, cloud, ultima nota).
   Ritorna { action: 'same' | 'cloud' | 'keep' | 'union', songIds? } */
export function mergeSetlist({ kind, localSig, cloudSig, baseSig, isEditor, localIds, cloudIds }){
  if (localSig === cloudSig) return { action: 'same' };
  if (!baseSig){
    // Mai sincronizzata qui: chi non può caricare prende il cloud; l'editor non perde nulla.
    if (!isEditor) return { action: 'cloud' };
    return kind === 'scaletta' ? { action: 'cloud' }
      : { action: 'union', songIds: [...new Set([...(localIds || []), ...(cloudIds || [])])] };
  }
  const localChanged = localSig !== baseSig;
  const cloudChanged = cloudSig !== baseSig;
  if (!localChanged) return { action: 'cloud' };   // cambiata solo sul cloud
  if (!cloudChanged) return { action: 'keep' };    // cambiata solo qui: la caricherà il push
  // Cambiata in entrambi i posti: il repertorio unisce, la scaletta tiene l'ordine locale.
  return kind === 'scaletta' ? { action: 'keep' }
    : { action: 'union', songIds: [...new Set([...(localIds || []), ...(cloudIds || [])])] };
}
