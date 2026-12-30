/* =========================================================================
   app.js — OFFsong: libreria accordi, repertori, modalità palco. Offline.
   ========================================================================= */
import { parseSong, transposeChord, transposeKey, preferFlats, noteToIndex, autoFormat, importOnSong, importText, toAnglo, italianChordToAnglo } from './chordpro.js';
import * as db from './db.js';
import qrcode from './vendor/qrcode.js';
import * as sync from './sync.js';
import { ENV, ENV_OFF_MESSAGE } from './firebase-config.js';
import { songListExport, planBpm } from './bpm.js';
import { planKeys, soundingKey, parseKeyName, keyLabel } from './keys.js';

const $app = document.getElementById('app');

/* Versione della build (deve combaciare con CACHE in sw.js). Mostrata nelle
   Impostazioni per essere sicuri di lavorare con la build corretta. */
const APP_VERSION = 'v58';

/* MODALITÀ PALCO (offline): l'app è servita dal "cervello" (telefono Android)
   via http://indirizzo-locale. In questo caso le notifiche viaggiano in locale
   (SSE), NON via Firebase, e la libreria si carica dal cervello. Sul sito
   normale (https) resta tutto come prima (notifiche via internet). */
const GIG = location.protocol === 'http:' &&
  !['localhost', '127.0.0.1', ''].includes(location.hostname);
const CLIENT_ID = Math.random().toString(36).slice(2, 10);

const state = {
  view: 'library',
  songs: [],
  setlists: [],
  query: '',
  slQuery: '',         // ricerca nell'elenco dei repertori
  inSlQuery: '',       // ricerca dentro un repertorio
  inSlId: null,        // repertorio a cui si riferisce inSlQuery
  sort: 'title',       // title | artist | recent
  tagFilter: null,     // tag attivo nel filtro libreria
  songId: null,
  songViewKey: 'chords',
  setlistId: null,
  perform: null,
  prefs: { theme: 'dark', fontSize: 20, chordColor: '', chordsVisible: true, role: null }
};

/* --------------------------- utilità -------------------------------- */
function esc(s){
  return (s == null ? '' : String(s)).replace(/[&<>"']/g, c => (
    { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}
function toast(msg){
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

/* Avviso persistente "Notifica alla band": un membro ha lanciato un brano.
   Resta finché non lo chiudi con ✕ o apri il brano (nella TUA vista di ruolo). */
let _liveOverlay = null;
function showLiveSignal(sig){
  if (!sig || !sig.shareId) return;
  if (_liveOverlay){ _liveOverlay.remove(); _liveOverlay = null; }
  const who = esc(sig.byName || sig.byEmail || 'La band');
  const title = esc(sig.title || 'Brano');
  const ov = document.createElement('div');
  ov.className = 'livepop';
  ov.innerHTML = `
    <div class="livecard" role="dialog" aria-live="assertive">
      <button class="liveclose" id="live-x" aria-label="Annulla">✕</button>
      <div class="livefrom">🔔 ${who} vuole fare:</div>
      <div class="livetitle">${title}</div>
      <button class="btn primary livego" id="live-go">Apri «${title}»</button>
    </div>`;
  document.body.appendChild(ov);
  _liveOverlay = ov;
  const close = () => { if (_liveOverlay === ov) _liveOverlay = null; ov.remove(); };
  ov.querySelector('#live-x').onclick = close;
  ov.querySelector('#live-go').onclick = async () => {
    let local = state.songs.find(s => s.shareId === sig.shareId);
    if (!local){ try { await refreshData(); } catch(e){} local = state.songs.find(s => s.shareId === sig.shareId); }
    if (!local){ toast('Brano non ancora in libreria: sincronizza'); return; }
    close();
    // Si apre nella parte ricordata, o in quella del ruolo (cantante → accordi, musicista → spartito).
    const musician = state.prefs.role === 'musicista';
    openSong(local.id, null, { landMedia: musician });
  };
}

/* ---- Trasporto notifiche: locale (SSE dal cervello) o internet (Firebase) ---- */
function gigName(){
  let n = (state.prefs.displayName || '').trim();
  if (!n){
    n = (prompt('Il tuo nome (come ti vede la band):', '') || '').trim();
    if (n){ state.prefs.displayName = n; db.setPref('prefs', state.prefs); }
  }
  return n || 'qualcuno';
}
async function liveSend(song){
  if (!song || !song.shareId) throw new Error('Brano non ancora sincronizzato');
  if (GIG){
    const r = await fetch('./live/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shareId: song.shareId, title: song.title || '', byName: gigName(), from: CLIENT_ID })
    });
    if (!r.ok) throw new Error('Cervello non raggiungibile');
  } else {
    await sync.sendLive(song);
  }
}
let _gigES = null;
function startGigLive(){
  try {
    _gigES = new EventSource('./live/stream');
    _gigES.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch(_){ return; }
      if (!m || m.from === CLIENT_ID) return;                 // ignora il proprio invio
      if (m.kind === 'image' && m.id){ showLiveImage(m.id, m.byName); return; }
      if (!m.shareId) return;
      showLiveSignal({ shareId: m.shareId, title: m.title, byName: m.byName });
    };
    // EventSource si riconnette da solo in caso di caduta: nessuna azione su errore.
  } catch(e){ /* niente cervello: pazienza */ }
}

/* ---- Immagine/screenshot alla band (solo modalità palco: serve il cervello) ---- */
// Riduce la foto prima di inviarla: lato palco conta la velocità, non i megapixel.
function downscaleImage(file, maxDim, quality){
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      w = Math.max(1, Math.round(w * scale)); h = Math.max(1, Math.round(h * scale));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      try { resolve(c.toDataURL('image/jpeg', quality)); }
      catch(e){ reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('immagine non valida')); };
    img.src = url;
  });
}
async function sendLiveImage(file){
  const dataUrl = await downscaleImage(file, 1600, 0.82);
  const r = await fetch('./live/image', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl, byName: gigName(), from: CLIENT_ID })
  });
  if (!r.ok) throw new Error('Cervello non raggiungibile');
}
// Pulsante 📷 fisso in modalità palco: scatta/scegli un'immagine e la manda a tutti.
function setupGigImage(){
  if (document.querySelector('.gigfab')) return;
  const fab = document.createElement('button');
  fab.className = 'gigfab'; fab.type = 'button';
  fab.title = 'Manda un\'immagine alla band'; fab.setAttribute('aria-label', 'Manda un\'immagine alla band');
  fab.textContent = '📷';
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
  document.body.appendChild(fab); document.body.appendChild(inp);
  fab.onclick = () => inp.click();
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; inp.value = '';
    if (!f) return;
    fab.disabled = true; fab.textContent = '…';
    try { await sendLiveImage(f); toast('📷 Immagine inviata alla band'); }
    catch(e){ toast('Non inviata: ' + (e.message || e)); }
    finally { fab.disabled = false; fab.textContent = '📷'; }
  };
}
// Ricevitore: mostra l'immagine a tutto schermo, finché non la si chiude con ✕.
function showLiveImage(id, byName){
  if (_liveOverlay){ _liveOverlay.remove(); _liveOverlay = null; }
  const who = esc(byName || 'La band');
  const ov = document.createElement('div');
  ov.className = 'livepop imgpop';
  ov.innerHTML = `
    <div class="imgwrap">
      <button class="liveclose" id="live-x" aria-label="Chiudi">✕</button>
      <div class="livefrom imgfrom">📷 ${who}</div>
      <img class="liveimg" alt="" src="./live/image/${encodeURIComponent(id)}">
    </div>`;
  document.body.appendChild(ov);
  _liveOverlay = ov;
  const close = () => { if (_liveOverlay === ov) _liveOverlay = null; ov.remove(); };
  ov.querySelector('#live-x').onclick = close;
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
}
/* In modalità palco la libreria la fornisce il cervello (library.json). */
async function loadGigLibrary(){
  try {
    const res = await fetch('./library.json', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (!data || !Array.isArray(data.songs)) return;
    const stamp = String(data.exported || data.updated || '');
    const last = await db.getPref('gigLibStamp', '');
    if (stamp && stamp === last) return;        // questa versione è già caricata
    await db.importAll(data, { replace: true }); // il cervello è la verità per la serata
    await db.setPref('gigLibStamp', stamp || String(Date.now()));
  } catch(e){ /* nessuna libreria sul cervello: si usa quella locale */ }
}
function applyPrefs(){
  document.documentElement.dataset.theme = state.prefs.theme;
  const fs = state.prefs.fontSize || 20;
  document.documentElement.style.setProperty('--lyric-size', fs + 'px');
  document.documentElement.style.setProperty('--chord-size', Math.round(fs * 0.8) + 'px');
  if (state.prefs.chordColor)
    document.documentElement.style.setProperty('--chord', state.prefs.chordColor);
  else
    document.documentElement.style.removeProperty('--chord');
}
function savePrefs(){ db.setPref('prefs', state.prefs); }

/* ---- Pinch-to-zoom: due dita ingrandiscono/rimpiccioliscono il testo ---- */
const FONT_MIN = 12, FONT_MAX = 80;
let _pinch = null;
function touchDist(t){
  const dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
  return Math.hypot(dx, dy) || 1;
}
function enablePinchZoom(el){
  if (!el) return;
  const end = () => { if (_pinch){ _pinch = null; savePrefs(); } };

  if ('ongesturestart' in window){
    // iOS Safari: usa SOLO gli eventi gesture nativi (se usassimo anche i touch
    // a due dita i due meccanismi si scontrerebbero e il font schizzerebbe al max).
    el.addEventListener('gesturestart', (e) => {
      e.preventDefault(); _pinch = { fs0: state.prefs.fontSize || 20 };
    });
    el.addEventListener('gesturechange', (e) => {
      if (!_pinch) return;
      e.preventDefault();
      const fs = Math.max(FONT_MIN, Math.min(FONT_MAX, Math.round(_pinch.fs0 * e.scale)));
      if (fs !== state.prefs.fontSize){ state.prefs.fontSize = fs; applyPrefs(); }
    });
    el.addEventListener('gestureend', (e) => { e.preventDefault(); end(); });
    return;
  }

  // Android e altri browser senza eventi gesture: pinch con due dita.
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2){
      _pinch = { d0: touchDist(e.touches), fs0: state.prefs.fontSize || 20 };
    }
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (_pinch && e.touches.length === 2){
      e.preventDefault();                         // niente scroll/zoom nativo durante il pinch
      const ratio = touchDist(e.touches) / _pinch.d0;
      const fs = Math.max(FONT_MIN, Math.min(FONT_MAX, Math.round(_pinch.fs0 * ratio)));
      if (fs !== state.prefs.fontSize){ state.prefs.fontSize = fs; applyPrefs(); }
    }
  }, { passive: false });
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}

async function refreshData(){
  state.songs = await db.allSongs();
  state.setlists = await db.allSetlists();
}

/* ---------------- multi-parte: viste di un brano ---------------- */
// Un brano = accordi (ChordPro, in song.body) + eventuali allegati in song.media:
//   { id, role, kind:'image'|'pdf', name, mime, dataUrl }
// Il corpo ha davvero testo/accordi (ignora le sole direttive {..})?
function hasChordContent(song){
  return (song.body || '').replace(/\{[^}]*\}/g, '').trim().length > 0;
}
function songViews(song){
  const views = [];
  if (hasChordContent(song)) views.push({ key:'chords', label:'Accordi', kind:'chordpro' });
  for (const m of (song.media || [])){
    views.push({
      key: m.id,
      label: m.role || m.name || (m.kind === 'pdf' ? 'Spartito PDF' : 'Spartito'),
      kind: m.kind, media: m
    });
  }
  if (!views.length) views.push({ key:'chords', label:'Accordi', kind:'chordpro' }); // brano vuoto: resta modificabile
  return views;
}
/* Parte ricordata: l'ultima linguetta scelta su questo dispositivo ('chords' = testo & accordi,
   altrimenti il nome della parte in minuscolo, es. "sax"). Vale per tutti i brani che hanno
   quella parte; gli altri usano il ruolo (cantante → accordi, musicista → primo spartito). */
function partOf(v){ return v.kind === 'chordpro' ? 'chords' : (v.label || '').trim().toLowerCase(); }
function rememberPart(v){
  if (!v) return;
  const k = partOf(v);
  if (state.prefs.part !== k){ state.prefs.part = k; savePrefs(); }
}
function defaultViewKey(song){
  const part = state.prefs.part;
  if (part){
    const hit = songViews(song).find(v => partOf(v) === part);
    if (hit) return hit.key;
  }
  const firstScore = (song.media || []).find(m => m.kind === 'image' || m.kind === 'pdf');
  // Musicista → spartito; oppure brano senza accordi ma con spartito → spartito
  if (firstScore && (state.prefs.role === 'musicista' || !hasChordContent(song))) return firstScore.id;
  return 'chords';
}
/* Vista successiva (testo&accordi -> spartito 1 -> spartito 2 -> ...): per i pulsanti che
   richiamano lo spartito anche in modalità cantante, in FULLpage e in scaletta. */
function nextView(song, key){
  const views = songViews(song);
  const i = views.findIndex(v => v.key === key);
  return views.length > 1 ? views[(i + 1) % views.length] : null;
}
function viewBtnLabel(v){
  return v.kind === 'chordpro' ? '♪ txt &amp; chrds' : '📄 ' + esc(v.label);
}
/* Pulsante del palco: con 2 viste passa direttamente all'altra; con 3 o più apre l'elenco. */
function pickerLabel(song, key){
  const views = songViews(song);
  if (views.length < 2) return '';
  if (views.length === 2) return viewBtnLabel(nextView(song, key));
  const cur = views.find(v => v.key === key) || views[0];
  return viewBtnLabel(cur) + ' ▾';
}
function closeViewMenu(){ const m = document.querySelector('.viewmenu'); if (m) m.remove(); }
function pickView(anchor, song, currentKey, onPick){
  const views = songViews(song);
  if (views.length < 2) return;
  if (views.length === 2){ onPick(nextView(song, currentKey)); return; }
  if (document.querySelector('.viewmenu')){ closeViewMenu(); return; }
  const m = document.createElement('div');
  m.className = 'viewmenu'; m.setAttribute('role', 'menu');
  m.innerHTML = views.map(v =>
    `<button class="btn small ${v.key === currentKey ? 'primary' : 'ghost'}" role="menuitem" data-k="${esc(v.key)}">${viewBtnLabel(v)}</button>`).join('');
  const r = anchor.getBoundingClientRect();
  m.style.top = Math.round(r.bottom + 6) + 'px';
  m.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + 'px';
  document.body.appendChild(m);
  m.addEventListener('click', ev => {
    const b = ev.target.closest('[data-k]'); if (!b) return;
    closeViewMenu(); onPick(views.find(v => v.key === b.dataset.k));
  });
  setTimeout(() => document.addEventListener('click', function off(ev){
    if (!m.contains(ev.target)){ closeViewMenu(); document.removeEventListener('click', off, true); }
  }, true), 0);
}
function currentView(song){
  const views = songViews(song);
  return views.find(v => v.key === state.songViewKey) || views[0];
}
function readFileAsDataURL(file){
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}
function parseTags(str){
  return (str || '').split(',').map(t => t.trim()).filter(Boolean);
}
function allTags(){
  const set = new Set();
  for (const s of state.songs) for (const t of (s.tags || [])) set.add(t);
  return [...set].sort((a,b) => a.localeCompare(b,'it',{sensitivity:'base'}));
}

/* v55/v56: tonalità proprie di un repertorio/scaletta (dalla v56 SEMPRE, senza spunta). Il brano aperto da
   lì usa il Tono di quel repertorio (sl.tones[shareId del brano]); se per quel brano non è
   ancora impostato, vale il Tono normale. L'elenco principale non cambia. */
function ownKeysList(slId){
  const sl = slId ? state.setlists.find(x => x.id === slId) : null;
  return sl || null;
}
function listTone(song, sl){
  const t = (sl && sl.tones && song && song.shareId) ? sl.tones[song.shareId] : undefined;
  return (t === undefined || t === null) ? null : (Number(t) || 0);
}
function effTranspose(song, slId){
  const t = listTone(song, ownKeysList(slId));
  return t === null ? (song.transpose || 0) : t;
}

/* --------------------- rendering foglio accordi --------------------- */
function renderSheet(song, slId){
  const parsed = parseSong(song.body || '');
  const meta = parsed.meta;
  const transpose = effTranspose(song, slId);
  const capo = song.capo || 0;
  const total = transpose - capo;
  const recordKey = song.key || meta.key || '';
  // v58: la tonalità d'arrivo ha sempre il suo nome abituale (Bbm, Eb, Ab, Db… e F#, C#m, G#m),
  // mai l'enarmonico (A#m, D#, G#…), e gli accordi seguono quel nome: diesis o bemolle.
  const rk = parseKeyName(recordKey);
  let targetKey = rk ? keyLabel(rk.root + total, rk.minor) : (recordKey ? transposeKey(recordKey, total, false) : '');
  const useFlats = targetKey ? preferFlats(targetKey) : false;
  // Senza trasposizione gli accordi restano come scritti, TRANNE se il testo è scritto
  // nell'enarmonico (es. A#m in un brano di Bbm): allora si riscrivono come la tonalità.
  let respell = false;
  if (rk && ((total % 12) + 12) % 12 === 0){
    const tonicName = targetKey.replace(/m$/, '');
    const rr = recordKey.trim().match(/^([A-G])(#|b)?/);           // tonica come è scritta nel brano
    respell = !!rr && (rr[1] + (rr[2] || '')) !== tonicName;
    if (!respell) for (const sec of parsed.sections){
      for (const ln of sec.lines){
        if (ln.type !== 'lyric') continue;
        for (const p of ln.parts){
          const m = p.chord && String(p.chord).match(/^\(?([A-G](?:#|b)?)/);
          if (m && m[1] !== tonicName && noteToIndex(m[1]) === rk.root){ respell = true; break; }
        }
        if (respell) break;
      }
      if (respell) break;
    }
  }

  const secLabel = { chorus:'Ritornello', bridge:'Bridge', tab:'Tab', grid:'Griglia', verse:'' };
  let html = '';
  for (const sec of parsed.sections){
    const lbl = sec.label || secLabel[sec.type] || '';
    html += `<div class="section ${esc(sec.type)}">`;
    if (lbl) html += `<div class="sec-label">${esc(lbl)}</div>`;
    for (const ln of sec.lines){
      if (ln.type === 'empty'){ html += `<div class="brk"></div>`; continue; }
      if (ln.type === 'comment'){ html += `<div class="comment">${esc(ln.text)}</div>`; continue; }
      if (ln.type === 'tab'){ html += `<div class="tabline">${esc(ln.text)}</div>`; continue; }
      // lyric
      if (ln.parts.length === 1 && ln.parts[0].chord == null){
        html += `<div class="line"><span class="lyric" style="white-space:pre-wrap">${esc(ln.parts[0].text)}</span></div>`;
        continue;
      }
      // Riga di SOLI accordi (es. intro): nessun testo sotto gli accordi.
      // La rendiamo in monospace preservando gli spazi, così le colonne
      // corrispondono a quelle scritte (gli accordi non si attaccano).
      if (ln.parts.some(p => p.chord) && ln.parts.every(p => !p.text || !p.text.trim())){
        let row = '';
        for (const p of ln.parts){
          row += (p.chord ? transposeChord(p.chord, total, useFlats, respell) : '') + (p.text || '');
        }
        html += `<div class="line chordrow"><span class="chordonly">${esc(row)}</span></div>`;
        continue;
      }
      let line = '<div class="line">';
      for (const p of ln.parts){
        const ch = p.chord ? esc(transposeChord(p.chord, total, useFlats, respell)) : '';
        // Se la sillaba è vuota (accordo a fine riga o due accordi di fila),
        // uso uno spazio insecabile: così l'accordo resta SOPRA la riga, mai in linea.
        const lyr = (p.text == null || p.text === '') ? ' ' : p.text;
        line += `<span class="pair"><span class="chord">${ch}</span><span class="lyric">${esc(lyr)}</span></span>`;
      }
      line += '</div>';
      html += line;
    }
    html += `</div>`;
  }
  return { html, targetKey, meta };
}

/* ------------------------------ viste ------------------------------- */
function render(){
  applyPrefs();
  stopPulse();
  if (state.view !== 'library' && state.view !== 'setlist') state.returnTo = null;
  if (state.view === 'library') return renderLibrary();
  if (state.view === 'song') return renderSong();
  if (state.view === 'editor') return renderEditor();
  if (state.view === 'setlists') return renderSetlists();
  if (state.view === 'scalettas') return renderScalettas();
  if (state.view === 'setlist') return renderSetlist();
  if (state.view === 'settings') return renderSettings();
}

// Copia di prova (ID01): fascia arancione e scritta TEST su ogni schermata.
const ENV_BADGE = ENV.test ? `<span class="envbadge" title="Non è il sito della band">${ENV.label}</span>` : '';
function topbar(title, right = ''){
  return `<div class="topbar${ENV.test ? ' topbar-test' : ''}">
    <h1>${title}</h1>${ENV_BADGE}<div class="spacer"></div>${right}</div>`;
}

/* ---- Libreria ---- */
/* Toglie l'articolo iniziale italiano dal titolo (il, lo, la, i, gli, le, un,
   uno, una, l', un'). Serve per l'iniziale e per l'ordinamento. */
const IT_ARTICLES = ['il','lo','la','i','gli','le','un','uno','una'];
function stripArticle(title){
  const t = (title || '').trim();
  const low = t.toLowerCase();
  let m = low.match(/^(l'|un'|l’|un’)\s*/);        // articolo con apostrofo (dritto o tipografico)
  if (m) return t.slice(m[0].length).trim();
  m = low.match(/^([a-zà-ÿ]+)\s+/);                // articolo + spazio
  if (m && IT_ARTICLES.includes(m[1])) return t.slice(m[0].length).trim();
  return t;
}
/* Prima lettera "utile" del titolo (senza articolo e senza accenti). */
function titleInitial(title){
  const t = stripArticle(title).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return t.replace(/[^a-z0-9]/g, '').charAt(0) || '';
}
/* Ricerca brani (libreria, repertori, «+ Brani»): stessa regola ovunque.
   UNA sola lettera = INIZIALE: tutti i brani che iniziano con quella
   lettera (saltando l'articolo). Da due caratteri in poi cerca nel titolo,
   poi nell'artista, poi nei tag; dentro ogni gruppo in ordine alfabetico. */
function searchSongs(songs, query){
  const q = (query || '').trim().toLowerCase();
  if (!q) return songs;
  const byTitle = (a,b) => (a.title||'').localeCompare(b.title||'','it',{sensitivity:'base'});
  if (q.length === 1){
    const want = q.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return songs.filter(s => titleInitial(s.title) === want)
      .sort((a,b) => stripArticle(a.title||'').localeCompare(stripArticle(b.title||''),'it',{sensitivity:'base'}));
  }
  // Rango di corrispondenza: 0 = titolo, 1 = artista, 2 = tag. Esclude il resto.
  const rankOf = s => {
    if ((s.title || '').toLowerCase().includes(q))  return 0;
    if ((s.artist || '').toLowerCase().includes(q)) return 1;
    if ((s.tags || []).some(t => (t||'').toLowerCase().includes(q))) return 2;
    return 9;
  };
  return songs
    .map(s => ({ s, r: rankOf(s) }))
    .filter(x => x.r < 9)
    .sort((a,b) => a.r - b.r || byTitle(a.s, b.s))
    .map(x => x.s);
}
/* Casella di ricerca con ✕ (stesso aspetto della libreria). */
function searchBoxHtml(id, value, placeholder){
  return `<div class="searchbar">
         <div class="qwrap">
           <input class="input" id="${id}" type="search" enterkeyhint="search" autocomplete="off"
             placeholder="${esc(placeholder)}" value="${esc(value||'')}">
           <button class="qclear" id="${id}-x" title="Cancella" aria-label="Cancella ricerca" style="${value?'':'display:none'}">✕</button>
         </div></div>`;
}
/* Collega la casella: onChange(testo) a ogni tasto; la ✕ svuota e rimette il fuoco. */
function bindSearchBox(root, id, onChange){
  const qi = root.querySelector('#' + id), qx = root.querySelector('#' + id + '-x');
  if (!qi) return;
  qi.oninput = () => { qx.style.display = qi.value ? '' : 'none'; onChange(qi.value); };
  qx.onclick = () => { qi.value = ''; qx.style.display = 'none'; onChange(''); qi.focus(); };
}
function librarySongs(){
  const q = state.query.trim().toLowerCase();
  const byTitle = (a,b) => (a.title||'').localeCompare(b.title||'','it',{sensitivity:'base'});

  // Filtro per tag selezionato (chip)
  let base = state.songs.filter(s => !(state.tagFilter && !(s.tags || []).includes(state.tagFilter)));

  if (q) return searchSongs(base, q);

  const cmp = {
    title:  byTitle,
    artist: (a,b) => (a.artist||'').localeCompare(b.artist||'','it',{sensitivity:'base'}) || byTitle(a,b),
    recent: (a,b) => (b.modified||0) - (a.modified||0)
  }[state.sort] || null;
  return cmp ? [...base].sort(cmp) : base;
}
function songCardHtml(s){
  const badges = [];
  if ((s.media||[]).some(m => m.kind==='pdf' || m.kind==='image')) badges.push('<span class="pill">📄 spartito</span>');
  // Tonalità in cui SUONA il brano (scritta + Tono), v54; senza Tono resta quella scritta.
  const kShow = (s.transpose ? soundingKey(s) : '') || s.key;
  if (kShow) badges.push(`<span class="pill">${esc(kShow)}</span>`);
  if (s.conflict) badges.unshift('<span class="pill pill-warn" title="Modificato sia qui sia sul cloud">⚠️ conflitto</span>');
  return `<div class="card" data-open="${esc(s.id)}">
      <div class="grow"><div class="title">${esc(s.title||'Senza titolo')}</div>
      <div class="sub">${esc(s.artist||'—')}${(s.tags&&s.tags.length)?' · '+s.tags.map(esc).join(', '):''}</div></div>
      ${badges.join('')}</div>`;
}
function renderLibrary(){
  const songs = librarySongs();
  const tags = allTags();
  const tagRow = tags.length ? `<div class="chips" id="tagrow">
      <button class="chip ${state.tagFilter?'':'on'}" data-tag="">Tutti</button>
      ${tags.map(t => `<button class="chip ${state.tagFilter===t?'on':''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}
    </div>` : '';
  const items = songs.length ? songs.map(songCardHtml).join('')
    : `<div class="empty"><div class="big">🎵</div>
       ${(state.query||state.tagFilter) ? 'Nessun risultato.' : 'Libreria vuota. Tocca <b>+ Nuovo</b> per aggiungere un brano,<br>oppure importa un backup dalle Impostazioni.'}</div>`;
  $app.innerHTML = topbar(`<span class="brand"><img class="brand-logo" src="logos/logo-emblem-sm.png" alt=""><span class="brand-name">OFFsong</span></span>`,
    `<button class="btn ghost sq" data-go="setlists" title="Repertori">📋</button>
     <button class="btn ghost sq" data-go="scalettas" title="Scalette"><span class="ico-neg">🎼</span></button>
     <button class="btn ghost sq" data-go="settings" title="Impostazioni">⚙️</button>
     <button class="btn primary small" data-new="1">+ Nuovo</button>`) +
    `<div class="content">
       <div class="searchbar">
         <div class="qwrap">
           <input class="input" id="q" placeholder="Cerca… (1 lettera = iniziale)" value="${esc(state.query)}">
           <button class="qclear" id="qclear" title="Cancella" aria-label="Cancella ricerca" style="${state.query?'':'display:none'}">✕</button>
         </div>
         <select class="input" id="sort" style="max-width:140px">
           <option value="title" ${state.sort==='title'?'selected':''}>A → Z</option>
           <option value="artist" ${state.sort==='artist'?'selected':''}>Artista</option>
           <option value="recent" ${state.sort==='recent'?'selected':''}>Recenti</option>
         </select>
       </div>
       ${tagRow}
       <div class="list">${items}</div>
     </div>`;

  const qi = document.getElementById('q');
  const qclear = document.getElementById('qclear');
  qi.oninput = () => {
    state.query = qi.value;
    qclear.style.display = qi.value ? '' : 'none';
    renderLibraryList($app.querySelector('.list'));
  };
  qclear.onclick = () => {
    state.query = ''; qi.value = ''; qclear.style.display = 'none';
    renderLibraryList($app.querySelector('.list')); qi.focus();
  };
  document.getElementById('sort').onchange = e => { state.sort = e.target.value; renderLibraryList($app.querySelector('.list')); };
  $app.querySelectorAll('[data-tag]').forEach(b => b.onclick = () => { state.tagFilter = b.dataset.tag || null; render(); });
  bindNav();
  $app.querySelectorAll('[data-open]').forEach(c => c.onclick = () => openSong(c.dataset.open));
  $app.querySelector('[data-new]').onclick = () => openEditor(null);
  if (state.returnTo) scrollToReturned($app.querySelector('.list'));
}
/* Uscendo da un brano si torna alla sua lista con il brano come TERZA voce
   visibile sotto la barra in alto (prima o seconda se è in cima all'elenco),
   evidenziato per un attimo. */
function scrollToReturned(list){
  const id = state.returnTo; state.returnTo = null;
  if (!id || !list) return;
  const cards = [...list.querySelectorAll('.card')];
  const i = cards.findIndex(c => c.matches(`[data-open="${CSS.escape(id)}"]`) || c.querySelector(`[data-open="${CSS.escape(id)}"]`));
  if (i < 0) return;
  const anchor = cards[Math.max(0, i - 2)];
  const bar = document.querySelector('.topbar');
  const barH = bar ? bar.getBoundingClientRect().height : 0;
  const y = i < 2 ? 0 : anchor.getBoundingClientRect().top + window.scrollY - barH - 8;
  window.scrollTo(0, Math.max(0, y));
  cards[i].classList.add('justleft');
  setTimeout(() => cards[i].classList.remove('justleft'), 1600);
}
function renderLibraryList(list){
  const songs = librarySongs();
  list.innerHTML = songs.length ? songs.map(songCardHtml).join('')
    : `<div class="empty">Nessun risultato.</div>`;
  list.querySelectorAll('[data-open]').forEach(c => c.onclick = () => openSong(c.dataset.open));
}

/* ---- Visualizza brano ---- */
async function openSong(id, fromSetlistId, opts){
  opts = opts || {};
  state.songId = id; state.view = 'song';
  state.songFrom = fromSetlistId || null;   // se aperto da un repertorio, il "indietro" ci torna
  state.currentSong = await db.getSong(id);
  state.songViewKey = defaultViewKey(state.currentSong);
  state._scrollSongTop = true;   // all'apertura parti sempre dalla prima riga
  render();
}
/* Registro temporaneo dei PDF da disegnare (il dataUrl è troppo grande per un attributo). */
const _pdfReg = {}; let _pdfSeq = 0;

function mediaHtml(media){
  if (media.kind === 'image')
    return `<div class="media"><img src="${media.dataUrl}" alt="${esc(media.role||'spartito')}"></div>`;
  // PDF: disegnato a tutta larghezza su canvas (niente barra del visualizzatore, grande anche su tablet).
  const pid = 'pdf' + (++_pdfSeq);
  _pdfReg[pid] = media.dataUrl;
  return `<div class="media pdfwrap">
    <div class="pdfdoc" data-pdf="${pid}"><p class="hint" style="text-align:center">Carico lo spartito…</p></div>
    <a class="btn small ghost" href="${media.dataUrl}" download="${esc(media.name||'spartito.pdf')}" style="margin-top:8px">⤓ Apri / scarica PDF</a>
  </div>`;
}

/* Carica PDF.js (dal vendor, offline) una sola volta. */
let _pdfLib = null;
function loadPdfLib(){
  if (_pdfLib) return _pdfLib;
  _pdfLib = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/pdf.js';
    s.onload = () => {
      const lib = window.pdfjsLib;
      if (!lib) return reject(new Error('pdfjsLib non disponibile'));
      try { lib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.js'; } catch(e){}
      resolve(lib);
    };
    s.onerror = () => reject(new Error('Caricamento PDF.js fallito'));
    document.head.appendChild(s);
  });
  return _pdfLib;
}

function dataUrlToUint8(dataUrl){
  const b64 = (dataUrl.split(',')[1]) || '';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

/* Disegna tutte le pagine del PDF dentro `el`, adattandole alla larghezza. */
async function renderPdfDoc(el, dataUrl){
  if (!el || !dataUrl) return;
  try {
    const lib = await loadPdfLib();
    const pdf = await lib.getDocument({ data: dataUrlToUint8(dataUrl) }).promise;
    el.innerHTML = '';
    const width = Math.max(el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || 0, 320);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (let p = 1; p <= pdf.numPages; p++){
      const page = await pdf.getPage(p);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: (width / base.width) * dpr });
      const canvas = document.createElement('canvas');
      canvas.className = 'pdfpage';
      canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      el.appendChild(canvas);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    }
  } catch(e){
    el.innerHTML = '<p class="hint" style="text-align:center">Non riesco a mostrare il PDF qui. Usa «⤓ Apri / scarica PDF».</p>';
  }
}

/* Avvia il disegno dei PDF presenti nella parte di pagina appena renderizzata. */
function hydratePdfs(root){
  (root || document).querySelectorAll('.pdfdoc[data-pdf]').forEach(el => {
    if (el.dataset.done) return;
    const src = _pdfReg[el.dataset.pdf];
    if (src){ el.dataset.done = '1'; renderPdfDoc(el, src); }
  });
}
/* Riquadro "conflitto di sincronizzazione": il brano è cambiato sia qui sia sul cloud. */
const CONFLICT_LABELS = { title:'Titolo', artist:'Artista', key:'Tonalità', bpm:'BPM',
  capo:'Capo', transpose:'Tono', tags:'Tag', body:'Testo e accordi' };
function conflictHtml(song){
  const c = song.conflict || {};
  const fields = (c.fields || []);
  const cloud = c.cloud || {};
  const show = v => Array.isArray(v) ? v.join(', ') : (v === null || v === '' ? '—' : String(v));
  const rows = fields.filter(f => f !== 'body').map(f =>
    `<div><b>${esc(CONFLICT_LABELS[f] || f)}</b> — qui: ${esc(show(song[f]))} · cloud: ${esc(show(cloud[f]))}</div>`).join('');
  const bodyDiff = fields.includes('body')
    ? `<details><summary>Testo e accordi sul cloud</summary><pre class="conflictpre">${esc(cloud.body || '')}</pre></details>` : '';
  return `<div class="conflictbox" role="alert">
      <div class="conflicttitle">⚠️ Modificato sia su questo dispositivo sia sul cloud</div>
      <p class="hint">Campi diversi: ${esc(fields.map(f => CONFLICT_LABELS[f] || f).join(', '))}.
        Finché non scegli, questo brano non viene caricato: nessuna delle due versioni va persa.</p>
      ${rows}${bodyDiff}
      <div class="row">
        <button class="btn small" data-cf="cloud">☁️ Usa la versione del cloud</button>
        <button class="btn small" data-cf="mine">📱 Tieni la mia</button>
      </div>
    </div>`;
}

function renderSong(){
  const song = state.currentSong;
  if (!song){ state.view='library'; return render(); }
  const ownSl = ownKeysList(state.songFrom);          // aperto da un repertorio/scaletta: Tono solo lì
  const slTone = ownSl ? listTone(song, ownSl) : null;
  const canCopyTone = slTone !== null && slTone !== (song.transpose || 0);
  const t = effTranspose(song, state.songFrom);
  // Una vista alla volta (testo & accordi, oppure uno spartito), scelta con le linguette.
  // Si disegna solo la vista aperta: un PDF si carica quando apri la sua linguetta.
  const views = songViews(song);
  if (!views.some(v => v.key === state.songViewKey)) state.songViewKey = views[0].key;
  const active = state.songViewKey;
  const hasChords = views.some(v => v.kind === 'chordpro');
  const S = sync.syncState();
  const canLive = GIG || (S.online && S.signedIn && (S.role === 'editor' || S.role === 'viewer'));
  const bandHtml = canLive
    ? `<button class="btn small bandbtn" data-band="1" title="Notifica questo brano alla band">🔔 band</button>`
    : '';
  const bandInBar = views.length > 1 || !hasChords;   // altrimenti resta nella riga Tono/Reset
  const tabs = views.length > 1
    ? `<div class="viewtabs" role="tablist">` + views.map(v =>
        `<button class="chip ${v.key === active ? 'on' : ''}" role="tab" aria-selected="${v.key === active}" data-view="${esc(v.key)}">${viewBtnLabel(v)}</button>`
      ).join('') + `</div>`
    : '';
  const bar = (tabs || (bandInBar && bandHtml)) ? `<div class="viewbar">${tabs}${bandInBar ? bandHtml : ''}</div>` : '';
  const paneHtml = v => {
    if (v.kind !== 'chordpro') return mediaHtml(v.media);
    const { html, targetKey } = renderSheet(song, state.songFrom);
    return `
     <div class="controls">
       <span class="seclabel">txt &amp; chrds</span>
       <div class="ctl"><span class="lbl">Tono${ownSl ? ` <span class="ownkey" title="Vale solo in questo repertorio">· ${esc(ownSl.name)}</span>` : ''}</span>
         <button class="btn sq small" data-tr="-1">–</button>
         <span class="val keytag">${targetKey || (t>0?'+'+t:t)}</span>
         <button class="btn sq small" data-tr="1">+</button>
       </div>
       <button class="btn small" data-reset="1">Reset</button>
       ${canCopyTone ? `<button class="btn small ghost" data-tone2main="1" title="Porta questa tonalità anche nell'elenco principale">↦ anche nell'elenco</button>` : ''}
       ${bandInBar ? '' : bandHtml}
     </div>
     <div class="sheet">${html}</div>`;
  };
  let body = bar;
  for (const v of views){
    const on = v.key === active;
    body += `<div class="viewpane" data-pane="${esc(v.key)}" ${on ? 'data-filled="1"' : 'hidden'}>${on ? paneHtml(v) : ''}</div>`;
  }
  const backSvg = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11 3.5 L2.5 12 L11 20.5 V15.2 H21 V8.8 H11 Z"/></svg>`;
  $app.innerHTML = topbar(
    state.songFrom
      ? `<button class="btn ghost backbtn" data-backset="1" title="Indietro" aria-label="Indietro">${backSvg}<span class="blab">back</span></button>`
      : `<button class="btn ghost backbtn" data-backlib="1" title="Indietro" aria-label="Indietro">${backSvg}<span class="blab">back</span></button>`,
    `<button class="btn ghost editbtn" data-edit="1" title="Modifica">✏️ <span>edit</span></button>
     <button class="btn primary small" data-perform="1">▶ FULLpage</button>
     <button class="btn ghost sq listbtn" data-drawer="1" title="Lista brani" aria-label="Lista brani">☰</button>`) +
   `<div class="content">
     <div class="songhead">
       <div class="t">${esc(song.title || 'Senza titolo')}</div>
       ${song.artist ? `<div class="a">${esc(song.artist)}</div>` : ''}
       ${song.bpm ? `<div class="tempo" id="tempoDot" title="Tocca per ripetere il conteggio"><span class="dot"></span><span class="bpmlbl">♩ = ${song.bpm}</span></div>` : ''}
     </div>
     ${song.conflict ? conflictHtml(song) : ''}
     <div class="row songacts">
       <button class="btn small ghost" data-share="1">⤴ Condividi</button>
       <button class="btn small ghost" data-addscore="1">＋ Aggiungi il mio spartito</button>
     </div>
     ${body}
   </div>`;
  // Alla PRIMA apertura parti dalla prima riga (non dall'ultima posizione di
  // scroll); nei ri-disegni (cambio Tono/accordi) lascia lo scroll dov'è.
  // Il titolo cresce col testo: si può pizzicare anche sopra il titolo.
  enablePinchZoom($app.querySelector('.songhead'));
  if (state._scrollSongTop){
    state._scrollSongTop = false;
    window.scrollTo(0, 0);
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }
  bindNav();
  $app.querySelectorAll('[data-cf]').forEach(b => b.onclick = async () => {
    const choice = b.dataset.cf;
    const msg = choice === 'cloud'
      ? 'Usare la versione del cloud? Le modifiche fatte su questo dispositivo a questo brano andranno perse.'
      : 'Tenere la tua versione? ' + (sync.syncState().role === 'editor'
          ? 'Verrà caricata e sostituirà quella del cloud per tutti.'
          : 'Resterà solo su questo dispositivo (non puoi caricare sul cloud).');
    if (!confirm(msg)) return;
    await sync.resolveConflict(song.id, choice);
    state.currentSong = await db.getSong(song.id);
    await refreshData();
    toast(choice === 'cloud' ? 'Versione del cloud ripristinata' : 'Tenuta la tua versione');
    render();
  });
  const bandBtn = $app.querySelector('[data-band]');
  if (bandBtn) bandBtn.onclick = async () => {
    bandBtn.disabled = true;
    try { await liveSend(song); toast('🔔 Lanciato alla band: ' + (song.title || '')); }
    catch(e){ toast('Non inviato: ' + (e.message || e.code || e)); }
    finally { bandBtn.disabled = false; }
  };
  const bk = $app.querySelector('[data-backset]');
  if (bk) bk.onclick = () => { state.returnTo = song.id; state.setlistId = state.songFrom; state.songFrom = null; state.view = 'setlist'; render(); };
  const bl = $app.querySelector('[data-backlib]');
  if (bl) bl.onclick = () => { state.returnTo = song.id; state.view = 'library'; render(); };
  $app.querySelector('[data-edit]').onclick = () => openEditor(song.id);
  $app.querySelector('[data-perform]').onclick = () => startPerform([song], 0);
  $app.querySelector('[data-drawer]').onclick = () => openSongDrawer();
  $app.querySelector('[data-share]').onclick = () => shareSongMenu(song);
  $app.querySelector('[data-addscore]').onclick = () => { _pendingScoreSong = song; document.getElementById('scoreFile').click(); };
  const bindPane = pane => {
    const sheetEl = pane.querySelector('.sheet');
    if (sheetEl) enablePinchZoom(sheetEl);          // pinch-to-zoom sul testo
    hydratePdfs(pane);                              // disegna lo spartito PDF di QUESTA vista
    const tm = pane.querySelector('[data-tr="-1"]');
    if (tm){
      tm.onclick = () => adjust('transpose', -1);
      pane.querySelector('[data-tr="1"]').onclick = () => adjust('transpose', 1);
      const t2m = pane.querySelector('[data-tone2main]');
      if (t2m) t2m.onclick = async () => {   // v56: a richiesta, la tonalità del repertorio va anche nell'elenco
        if (!confirm(`Usare questa tonalità anche nell'elenco principale (e negli altri repertori che non ne hanno una loro)?`)) return;
        song.transpose = slTone; await db.putSong(song); render();
        try { sync.pushSongNow(song); } catch(e){}
        toast('Tonalità applicata anche all\'elenco principale');
      };
      pane.querySelector('[data-reset]').onclick = async () => {
        if (ownSl){   // nel repertorio/scaletta: torna al Tono dell'elenco principale
          await editSetlist(ownSl.id, x => { x.tones = { ...(x.tones || {}) }; delete x.tones[song.shareId]; });
          await refreshData(); render(); return;
        }
        song.transpose = 0; await db.putSong(song); render();
        try { sync.pushSongNow(song); } catch(e){}
      };
    }
  };
  const paneEl = key => [...$app.querySelectorAll('.viewpane')].find(x => x.dataset.pane === key);
  bindPane(paneEl(active));
  $app.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
    const key = b.dataset.view, v = views.find(x => x.key === key);
    if (!v || key === state.songViewKey) return;
    state.songViewKey = key; rememberPart(v);
    $app.querySelectorAll('[data-view]').forEach(x => {
      const on = x.dataset.view === key; x.classList.toggle('on', on); x.setAttribute('aria-selected', on);
    });
    $app.querySelectorAll('.viewpane').forEach(x => { x.hidden = x.dataset.pane !== key; });
    const pane = paneEl(key);
    if (!pane.dataset.filled){ pane.dataset.filled = '1'; pane.innerHTML = paneHtml(v); bindPane(pane); }
    const barEl = $app.querySelector('.viewbar');
    if (barEl && barEl.getBoundingClientRect().top < 0) barEl.scrollIntoView({ block: 'start' });
  });
  if (song.bpm){
    const tEl = $app.querySelector('#tempoDot');
    startPulse(tEl.querySelector('.dot'), song.bpm);
    tEl.onclick = () => startPulse(tEl.querySelector('.dot'), song.bpm);
  }
}
async function adjust(field, delta){
  const song = state.currentSong;
  const ownSl = field === 'transpose' ? ownKeysList(state.songFrom) : null;
  if (ownSl && song.shareId){          // v55: cambia il Tono SOLO in questo repertorio
    const now = effTranspose(song, ownSl.id) + delta;
    await editSetlist(ownSl.id, x => { x.tones = { ...(x.tones || {}), [song.shareId]: now }; });
    await refreshData(); render();
    return;
  }
  song[field] = (song[field] || 0) + delta;
  if (field === 'capo') song.capo = Math.max(0, Math.min(11, song.capo));
  await db.putSong(song);
  render();
  try { sync.pushSongNow(song); } catch(e){}   // salva il tono/capo per tutti
}

/* ---- Pulsazione del tempo (tondino che batte il BPM per ~15s) ---- */
let pulseInterval = null, pulseTimeout = null;
function stopPulse(){
  if (pulseInterval){ clearInterval(pulseInterval); pulseInterval = null; }
  if (pulseTimeout){ clearTimeout(pulseTimeout); pulseTimeout = null; }
}
function startPulse(dot, bpm, durationMs = 15000){
  stopPulse();
  if (!dot || !bpm) return;
  const beat = Math.max(200, Math.round(60000 / bpm));
  dot.style.setProperty('--beatdur', Math.min(Math.round(beat * 0.85), 420) + 'ms');
  const fire = () => { dot.classList.remove('beat'); void dot.offsetWidth; dot.classList.add('beat'); };
  fire();
  pulseInterval = setInterval(fire, beat);
  pulseTimeout = setTimeout(() => { stopPulse(); dot.classList.remove('beat'); }, durationMs);
}

/* ---- Editor ---- */
async function openEditor(id){
  state.view = 'editor';
  state.editing = id ? await db.getSong(id) : { title:'', artist:'', key:'', body:'', capo:0, transpose:0, tags:[], media:[] };
  if (!state.editing.media) state.editing.media = [];
  if (!state.editing.tags) state.editing.tags = [];
  render();
}
function mediaRowsHtml(){
  const m = state.editing.media || [];
  if (!m.length) return '<p class="hint">Nessuno spartito allegato.</p>';
  return `<div class="list">` + m.map(x => `
    <div class="card" style="cursor:default">
      <span class="pill">${x.kind==='pdf'?'PDF':'IMG'}</span>
      <div class="grow">
        <input class="input small-input" data-mrole="${esc(x.id)}" value="${esc(x.role||'')}" placeholder="Ruolo (es. Sax, Basso)">
        <div class="sub">${esc(x.name||'')}</div>
      </div>
      <button class="btn ghost sq small danger" data-mdel="${esc(x.id)}">✕</button>
    </div>`).join('') + `</div>`;
}
function renderEditor(){
  const s = state.editing;
  const isNew = !s.id;
  $app.innerHTML = topbar(
    `<button class="btn ghost sq" data-cancel="1">‹</button>`,
    `${isNew?'':'<button class="btn ghost danger small" data-del="1">Elimina</button>'}
     <button class="btn primary small" data-save="1">Salva</button>`) +
   `<div class="content">
     <h1 style="margin:4px 0 14px;font-size:22px">${isNew?'Nuovo brano':'Modifica brano'}</h1>
     <div class="row">
       <label class="field" style="flex:2;min-width:180px"><span>Titolo</span>
         <input class="input" id="e-title" value="${esc(s.title)}"></label>
       <label class="field" style="flex:1;min-width:90px"><span>Tonalità</span>
         <input class="input" id="e-key" placeholder="es. G, Am" value="${esc(s.key)}"></label>
       <label class="field" style="flex:1;min-width:90px"><span>BPM (tempo)</span>
         <input class="input" id="e-bpm" type="number" inputmode="numeric" placeholder="es. 120" value="${s.bpm || ''}"></label>
     </div>
     <div class="row">
       <label class="field" style="flex:2;min-width:180px"><span>Artista</span>
         <input class="input" id="e-artist" value="${esc(s.artist||'')}"></label>
       <label class="field" style="flex:2;min-width:180px"><span>Tag (separati da virgola)</span>
         <input class="input" id="e-tags" placeholder="es. matrimonio, pop, italiano" value="${esc((s.tags||[]).join(', '))}"></label>
     </div>
     <label class="field"><span>Testo con accordi (formato ChordPro: <code>[C]</code> davanti alla sillaba)</span>
       <textarea class="input" id="e-body" placeholder="Incolla qui testo e accordi e tocca «Auto-formatta».">${esc(s.body||'')}</textarea>
     </label>
     <div class="row">
       <button class="btn" data-paste="1">📋 Incolla da appunti</button>
       <button class="btn" data-auto="1">✨ Auto-formatta accordi</button>
       <span class="hint" style="flex:1;min-width:150px">Copia accordi+testo da un sito (es. Ultimate Guitar), poi incolla qui: li pulisce in automatico.</span>
     </div>
     <div class="sep"></div>
     <h2 style="font-size:17px">Spartiti / allegati (PDF o immagini)</h2>
     <p class="hint">Aggiungi la versione per gli altri strumenti (es. il PDF del sax). Chi ha ruolo «Musicista» la vedrà di default.</p>
     <div id="mediarows">${mediaRowsHtml()}</div>
     <div class="row"><button class="btn" data-addmedia="1">＋ Aggiungi spartito</button></div>
   </div>`;
  $app.querySelector('[data-cancel]').onclick = () => { state.view = s.id?'song':'library'; if(s.id){ openSong(s.id, state.songFrom);} else render(); };
  $app.querySelector('[data-save]').onclick = saveEditor;
  // Titolo: SEMPRE in maiuscolo (anche nel dato), forzato mentre si digita.
  const titleInp = document.getElementById('e-title');
  titleInp.value = (titleInp.value || '').toUpperCase();
  titleInp.oninput = () => {
    const pos = titleInp.selectionStart;
    titleInp.value = titleInp.value.toUpperCase();
    try { titleInp.setSelectionRange(pos, pos); } catch(_){}
  };
  $app.querySelector('[data-auto]').onclick = () => {
    const ta = document.getElementById('e-body');
    ta.value = importText(ta.value);
    toast('Accordi formattati');
  };
  $app.querySelector('[data-paste]').onclick = async () => {
    const ta = document.getElementById('e-body');
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt || !txt.trim()){ toast('Appunti vuoti'); return; }
      ta.value = importText(txt);
      if (!document.getElementById('e-title').value.trim() && !document.getElementById('e-artist').value.trim()){
        const meta = parseSong(ta.value).meta;
        if (meta.title) document.getElementById('e-title').value = meta.title;
        if (meta.artist || meta.subtitle) document.getElementById('e-artist').value = meta.artist || meta.subtitle;
        if (meta.key) document.getElementById('e-key').value = meta.key;
      }
      toast('Incollato e formattato');
    } catch(e){
      toast('Incolla manualmente (iOS: chiedi permesso appunti)');
    }
  };
  $app.querySelector('[data-addmedia]').onclick = () => document.getElementById('mediaFile').click();
  const mf = document.getElementById('mediaFile');
  mf.onchange = async () => {
    const files = [...mf.files]; mf.value = '';
    if (!files.length) return;
    syncEditorFields();
    for (const f of files){
      try {
        const dataUrl = await readFileAsDataURL(f);
        state.editing.media.push({
          id: db.uid(),
          role: '',
          kind: f.type === 'application/pdf' ? 'pdf' : 'image',
          name: f.name, mime: f.type, dataUrl
        });
      } catch(e){ alert('File non leggibile: ' + f.name); }
    }
    render();
    toast(files.length === 1 ? 'Spartito aggiunto' : files.length + ' spartiti aggiunti');
  };
  bindMediaRows();
  const del = $app.querySelector('[data-del]');
  if (del) del.onclick = async () => {
    if (!confirm('Eliminare questo brano?')) return;
    await db.deleteSong(s.id); await refreshData();
    state.view = 'library'; render(); toast('Brano eliminato');
  };
}
// Legge i campi del form nello stato (serve prima di un re-render dell'editor)
function syncEditorFields(){
  const s = state.editing;
  const g = id => document.getElementById(id);
  if (g('e-title')) s.title = g('e-title').value;
  if (g('e-artist')) s.artist = g('e-artist').value;
  if (g('e-key')) s.key = g('e-key').value;
  if (g('e-tags')) s.tags = parseTags(g('e-tags').value);
  if (g('e-body')) s.body = g('e-body').value;
  if (g('e-bpm')){ const v = parseInt(g('e-bpm').value,10); s.bpm = (Number.isFinite(v)&&v>0)?v:s.bpm; }
}
function bindMediaRows(){
  $app.querySelectorAll('[data-mrole]').forEach(inp => inp.oninput = () => {
    const m = state.editing.media.find(x => x.id === inp.dataset.mrole);
    if (m) m.role = inp.value;
  });
  $app.querySelectorAll('[data-mdel]').forEach(b => b.onclick = () => {
    syncEditorFields();
    state.editing.media = state.editing.media.filter(x => x.id !== b.dataset.mdel);
    render();
  });
}
// Se la sincronizzazione è attiva, sei online e sei editor, carica subito le modifiche.
function maybeSync(){
  try { const st = sync.syncState(); if (st.enabled && st.online && st.role === 'editor') sync.syncNow(); }
  catch(e){ /* non bloccante */ }
}
// v53: dopo una modifica a repertori/scalette la sincronizzazione parte da sola, con un breve
// ritardo: chi aggiunge brani a raffica fa partire un solo sync, a fine raffica. Se un sync è
// già in corso aspetta che finisca (altrimenti l'ultima modifica resterebbe fuori).
let syncSoonTimer = null;
function syncSoon(delay = 2500){
  clearTimeout(syncSoonTimer);
  syncSoonTimer = setTimeout(() => {
    try {
      const st = sync.syncState();
      if (!(st.enabled && st.online && st.role === 'editor')) return;
      if (st.syncing){ syncSoon(3000); return; }
      sync.syncNow();
    } catch(e){ /* non bloccante */ }
  }, delay);
}
// Modifica un repertorio/scaletta partendo dalla copia SALVATA (la sync può averla aggiornata
// mentre era aperta a video), poi salva e programma il sync. Ritorna il record salvato.
async function editSetlist(id, mutate){
  const cur = await db.getSetlist(id);
  if (!cur) return null;
  mutate(cur);
  await db.putSetlist(cur);
  syncSoon();
  return cur;
}

async function saveEditor(){
  const s = state.editing;
  const body = toAnglo(document.getElementById('e-body').value);   // Do Re Mi -> C D E (solo accordi)
  const parsed = parseSong(body);
  s.body = body;
  s.title = (document.getElementById('e-title').value.trim() || parsed.meta.title || 'Senza titolo').toUpperCase();
  s.artist = document.getElementById('e-artist').value.trim() || parsed.meta.artist || '';
  const rawKey = document.getElementById('e-key').value.trim() || parsed.meta.key || '';
  s.key = italianChordToAnglo(rawKey) || rawKey;   // anche la tonalità: Lam -> Am
  s.tags = parseTags(document.getElementById('e-tags').value);
  const bpmv = parseInt(document.getElementById('e-bpm').value, 10);
  s.bpm = (Number.isFinite(bpmv) && bpmv > 0) ? bpmv : (parseInt(parsed.meta.tempo, 10) || null);
  if (s.capo == null) s.capo = parsed.meta.capo ? parseInt(parsed.meta.capo,10)||0 : 0;
  await db.putSong(s);
  await refreshData();
  openSong(s.id, state.songFrom);   // resta nel repertorio/scaletta da cui l'avevi aperto
  maybeSync();
  toast('Salvato');
}

/* ---- Repertori ---- */
function renderSetlists(){
  const list = state.setlists.filter(sl => sl.kind !== 'scaletta');
  $app.innerHTML = topbar(
    `<button class="btn ghost sq" data-go="library">‹</button> Repertori`,
    `<button class="btn ghost small" data-impsl="1">📋 Da elenco</button>
     <button class="btn primary small" data-newsl="1">+ Nuovo</button>`) +
    `<div class="content">
       <p class="hint" style="margin:0 2px 10px">Raccolta di brani in ordine alfabetico. Per l'ordine di esecuzione usa le <span class="ico-neg">🎼</span> <b>Scalette</b>.</p>
       ${list.length ? searchBoxHtml('slq', state.slQuery, 'Cerca repertorio o brano…') : ''}
       <div class="list"></div></div>`;
  const listEl = $app.querySelector('.list');
  const draw = () => {
    if (!list.length){
      listEl.innerHTML = `<div class="empty"><div class="big">📋</div>Nessun repertorio. Creane uno per la serata.</div>`;
      return;
    }
    const shown = setlistsMatching(list, state.slQuery);
    listEl.innerHTML = shown.length ? shown.map(({ sl, hits }) => `
    <div class="card" data-sl="${esc(sl.id)}">
      <div class="grow"><div class="title">${esc(sl.name)}</div>
      <div class="sub">${(sl.songIds||[]).length} brani${hits.length
        ? ' · contiene ' + hits.slice(0,3).map(h => '«' + esc(h.title||'Senza titolo') + '»').join(', ') + (hits.length > 3 ? ' e altri ' + (hits.length-3) : '')
        : ''}</div></div>
      <span class="pill">▶</span></div>`).join('')
      : `<div class="empty">Nessun repertorio trovato.</div>`;
    listEl.querySelectorAll('[data-sl]').forEach(c => c.onclick = () => openSetlist(c.dataset.sl, state.slQuery));
  };
  draw();
  bindSearchBox($app, 'slq', v => { state.slQuery = v; draw(); });
  bindNav();
  $app.querySelector('[data-newsl]').onclick = async () => {
    const name = prompt('Nome del repertorio:', 'Repertorio ' + new Date().toLocaleDateString('it-IT'));
    if (!name) return;
    const sl = await db.putSetlist({ name, songIds: [] });
    syncSoon();
    await refreshData(); openSetlist(sl.id);
  };
  $app.querySelector('[data-impsl]').onclick = () => importSetlistSheet();
}
/* Repertori che corrispondono alla ricerca: per nome, oppure perché contengono
   brani che corrispondono (con 2+ caratteri, come nella libreria). */
function setlistsMatching(list, query){
  const q = (query || '').trim().toLowerCase();
  if (!q) return list.map(sl => ({ sl, hits: [] }));
  const out = [];
  for (const sl of list){
    if ((sl.name || '').toLowerCase().includes(q)){ out.push({ sl, hits: [] }); continue; }
    if (q.length < 2) continue;
    const songs = (sl.songIds||[]).map(id => state.songs.find(s => s.id === id)).filter(Boolean);
    const hits = searchSongs(songs, q);
    if (hits.length) out.push({ sl, hits });
  }
  return out;
}
/* Apre un repertorio; se arrivo da una ricerca per brano, la porto dentro. */
function openSetlist(id, carryQuery){
  const sl = state.setlists.find(x => x.id === id);
  const q = (carryQuery || '').trim();
  const nameHit = sl && q && (sl.name || '').toLowerCase().includes(q.toLowerCase());
  state.inSlId = id;
  state.inSlQuery = (q.length >= 2 && !nameHit) ? q : '';
  state.setlistId = id; state.view = 'setlist'; render();
}
function renderScalettas(){
  const list = state.setlists.filter(sl => sl.kind === 'scaletta');
  const items = list.length ? list.map(sl => `
    <div class="card" data-sl="${esc(sl.id)}">
      <div class="grow"><div class="title">${esc(sl.name)}</div>
      <div class="sub">${(sl.songIds||[]).length} brani · ordine di esecuzione</div></div>
      <span class="pill">▶</span></div>`).join('')
    : `<div class="empty"><div class="big"><span class="ico-neg">🎼</span></div>Nessuna scaletta. Creane una per la serata: scegli i brani, mettili nell'ordine di esecuzione e scorri senza uscire da un brano all'altro.</div>`;
  $app.innerHTML = topbar(
    `<button class="btn ghost sq" data-go="library">‹</button> Scalette`,
    `<button class="btn primary small" data-newsl="1">+ Nuova</button>`) +
    `<div class="content">
       <p class="hint" style="margin:0 2px 10px">La scaletta è in <b>ordine di esecuzione</b> (riordina con ▲▼). In esecuzione scorri un brano dietro l'altro senza uscire ed entrare.</p>
       <div class="list">${items}</div></div>`;
  bindNav();
  $app.querySelector('[data-newsl]').onclick = async () => {
    const name = prompt('Nome della scaletta:', 'Scaletta ' + new Date().toLocaleDateString('it-IT'));
    if (!name) return;
    const sl = await db.putSetlist({ name, songIds: [], kind: 'scaletta' });
    syncSoon();
    await refreshData(); state.setlistId = sl.id; state.view = 'setlist'; render();
  };
  $app.querySelectorAll('[data-sl]').forEach(c => c.onclick = () => { state.setlistId = c.dataset.sl; state.view='setlist'; render(); });
}

/* Normalizza un titolo per l'abbinamento: minuscolo, senza accenti/punteggiatura. */
function normTitle(s){
  return (s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9]+/g,' ').trim();
}

/* Abbina un elenco di titoli ai brani già in libreria e crea un repertorio. */
async function importSetlistFromTitles(name, titles){
  const all = await db.allSongs();
  const idx = new Map();
  for (const s of all){ const k = normTitle(s.title); if (k && !idx.has(k)) idx.set(k, s); }
  const keys = [...idx.keys()];
  const ids = []; const seen = new Set(); const unmatched = [];
  for (const raw of titles){
    const t = (raw||'').trim(); if (!t) continue;
    const k = normTitle(t);
    let s = idx.get(k);
    if (!s && k.length >= 5){                      // ripiego: titolo con suffisso tonalità ecc.
      const hit = keys.find(kk => kk === k || kk.startsWith(k) || (k.startsWith(kk) && kk.length >= 5));
      if (hit) s = idx.get(hit);
    }
    if (s){ if (!seen.has(s.id)){ seen.add(s.id); ids.push(s.id); } }
    else unmatched.push(t);
  }
  const sl = await db.putSetlist({ name: name || 'Repertorio', songIds: ids });
  return { setlist: sl, matched: ids.length, unmatched };
}

/* Foglio "Importa repertorio da elenco": nome + titoli (uno per riga) o file .txt. */
function importSetlistSheet(){
  const ov = openSheet('Importa repertorio da elenco',
    'Incolla i titoli (uno per riga) o carica un file .txt. I brani già in libreria vengono abbinati automaticamente.', `
     <label class="field"><span>Nome del repertorio</span>
       <input class="input" id="isl-name" type="text" placeholder="Es. FIGLI DI UN REMINORE"></label>
     <label class="field"><span>Titoli (uno per riga)</span>
       <textarea class="input" id="isl-titles" rows="9" placeholder="A Testa In Giu&#10;Andamento Lento&#10;..." style="font-family:ui-monospace,monospace"></textarea></label>
     <div class="row">
       <input type="file" id="isl-file" accept=".txt,text/plain" style="display:none">
       <button class="btn ghost small" id="isl-load">📂 Carica file .txt</button>
     </div>
     <p class="hint" id="isl-msg"></p>
     <div class="row" style="justify-content:flex-end">
       <button class="btn primary" id="isl-go">Crea repertorio</button>
     </div>`);
  const fileInp = ov.querySelector('#isl-file');
  ov.querySelector('#isl-load').onclick = () => fileInp.click();
  fileInp.onchange = async () => {
    const f = fileInp.files[0]; fileInp.value = '';
    if (!f) return;
    const text = await f.text();
    const lines = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    // Se la prima riga inizia con "#" o "nome:", usala come nome repertorio.
    let nm = null;
    if (lines.length && /^(#|nome\s*:)/i.test(lines[0])){
      nm = lines.shift().replace(/^#\s*/,'').replace(/^nome\s*:\s*/i,'').trim();
    }
    if (nm) ov.querySelector('#isl-name').value = nm;
    ov.querySelector('#isl-titles').value = lines.join('\n');
    ov.querySelector('#isl-msg').textContent = lines.length + ' titoli caricati dal file.';
  };
  ov.querySelector('#isl-go').onclick = async () => {
    const name = ov.querySelector('#isl-name').value.trim();
    const titles = ov.querySelector('#isl-titles').value.split(/\r?\n/);
    const msg = ov.querySelector('#isl-msg');
    if (!name){ msg.style.color = 'var(--danger)'; msg.textContent = 'Dai un nome al repertorio.'; return; }
    if (!titles.some(t => t.trim())){ msg.style.color = 'var(--danger)'; msg.textContent = 'Inserisci almeno un titolo.'; return; }
    msg.style.color = 'var(--muted)'; msg.textContent = 'Abbino i brani…';
    try {
      const r = await importSetlistFromTitles(name, titles);
      await refreshData();
      ov.remove();
      let txt = `Repertorio «${name}» creato: ${r.matched} brani abbinati.`;
      if (r.unmatched.length) txt += `\n\nNON trovati in libreria (${r.unmatched.length}):\n• ` + r.unmatched.join('\n• ');
      alert(txt);
      state.setlistId = r.setlist.id; state.view = 'setlist'; render();
      try { if (sync.syncState().role === 'editor') sync.syncNow(); } catch(e){}
    } catch(e){
      msg.style.color = 'var(--danger)'; msg.textContent = 'Errore: ' + (e.message || e);
    }
  };
}

function renderSetlist(){
  const sl = state.setlists.find(x => x.id === state.setlistId);
  if (!sl){ state.view='setlists'; return render(); }
  const isScaletta = sl.kind === 'scaletta';
  const backTo = isScaletta ? 'scalettas' : 'setlists';
  const kindWord = isScaletta ? 'scaletta' : 'repertorio';
  const thisWord = isScaletta ? 'questa scaletta' : 'questo repertorio';
  // Repertorio: ordine alfabetico, nessun riordino (come la lista brani normale, con i tag).
  // Scaletta: ordine di esecuzione (songIds) con riordino ▲▼.
  let songs = (sl.songIds||[]).map(id => state.songs.find(s => s.id === id)).filter(Boolean);
  if (!isScaletta) songs = songs.slice().sort((a,b) =>
    (a.title||'').localeCompare(b.title||'', 'it', { sensitivity: 'base' }));
  // Ricerca dentro il repertorio (non nelle scalette: lì conta l'ordine ▲▼).
  if (state.inSlId !== sl.id){ state.inSlId = sl.id; state.inSlQuery = ''; }
  const canSearch = !isScaletta && songs.length > 0;
  const rowsHtml = list => list.length ? list.map((s,i) => {
    const tags = (s.tags && s.tags.length) ? ' · ' + s.tags.map(esc).join(', ') : '';
    const sub = esc(s.artist||'—') + tags;
    const idx = isScaletta ? (sl.songIds.indexOf(s.id)) : i;
    const kp = soundingKey({ ...s, transpose: effTranspose(s, sl.id) }) || s.key || '';
    return `
    <div class="card">
      ${isScaletta ? `<span class="posbadge">${i+1}</span>` : ''}
      <div class="grow" data-open="${esc(s.id)}" style="cursor:pointer"><div class="title">${esc(s.title||'Senza titolo')}</div>
      <div class="sub">${sub}</div></div>
      ${kp ? `<span class="pill${listTone(s, sl) !== null ? ' ownkey' : ''}">${esc(kp)}</span>` : ''}
      ${isScaletta ? `<button class="btn ghost sq small" data-up="${idx}">▲</button>
      <button class="btn ghost sq small" data-down="${idx}">▼</button>` : ''}
      <button class="btn ghost sq small danger" data-rm="${esc(s.id)}">✕</button>
    </div>`;
  }).join('')
    : songs.length ? `<div class="empty">Nessun brano trovato in questo ${kindWord}.</div>`
    : `<div class="empty">${isScaletta?'Scaletta vuota. Aggiungi i brani e mettili in ordine.':'Repertorio vuoto. Aggiungi dei brani.'}</div>`;
  const shownSongs = () => canSearch ? searchSongs(songs, state.inSlQuery) : songs;
  const runBtn = isScaletta
    ? `<button class="btn primary small" data-scal="1" ${songs.length?'':'disabled'}>▶ Esegui scaletta</button>`
    : `<button class="btn primary small" data-run="1" ${songs.length?'':'disabled'}>▶ Esegui</button>`;
  $app.innerHTML = topbar(
    `<button class="btn ghost sq" data-go="${backTo}">‹</button> ${esc(sl.name)}`,
    `<button class="btn small" data-add="1">+ Brani</button>${runBtn}`) +
    `<div class="content">
       ${isScaletta?'<p class="hint" style="margin:0 2px 8px">Ordine di esecuzione · riordina con ▲▼. «Esegui scaletta» scorre un brano dietro l\'altro, senza uscire ed entrare.</p>':''}
       ${canSearch ? searchBoxHtml('inslq', state.inSlQuery, 'Cerca in questo repertorio… (1 lettera = iniziale)') : ''}
       <div class="list" id="sl-list">${rowsHtml(shownSongs())}</div>
       <div class="sep"></div>
       <p class="hint" style="margin:4px 2px 8px"><b>Tonalità di ${thisWord}:</b> aprendo un brano da qui, «Tono» cambia la tonalità
         <b>solo in ${thisWord}</b>; l'elenco principale resta com'è (lo cambi aprendo il brano dalla libreria, oppure con
         «↦ anche nell'elenco»). Reset torna alla tonalità dell'elenco. Le pillole rosse sono le tonalità impostate qui.</p>
       ${songs.length ? `<div class="row" style="margin-bottom:8px">
         <button class="btn small" data-slkeysexp="1">⬆︎ Esporta elenco</button>
         <button class="btn small" data-slkeysimp="1">⬇︎ Importa tonalità</button></div>` : ''}
       <div class="row"><button class="btn ghost danger small" data-delsl="1">Elimina ${kindWord}</button>
       <button class="btn ghost small" data-rensl="1">Rinomina</button>
       <button class="btn ghost small" data-sharesl="1" ${songs.length?'':'disabled'}>⤴ Condividi</button></div>
     </div>`;
  bindNav();
  if (isScaletta) $app.querySelector('[data-scal]').onclick = () =>
    startScaletta(songs, sl.name, sl.id);
  else $app.querySelector('[data-run]').onclick = () => startPerform(songs, 0, sl.name, sl.id);
  if (songs.length) $app.querySelector('[data-sharesl]').onclick = () =>
    shareSongsFile(songs, [{ name: sl.name, songIds: sl.songIds, kind: sl.kind }], kindWord + '-' + sl.name);
  $app.querySelector('[data-add]').onclick = () => showAddPicker(sl);
  const listEl = $app.querySelector('#sl-list');
  const bindRows = () => {
    listEl.querySelectorAll('[data-open]').forEach(el => el.onclick = () => openSong(el.dataset.open, sl.id));
    listEl.querySelectorAll('[data-up]').forEach(b => b.onclick = () => moveInSetlist(sl, +b.dataset.up, -1));
    listEl.querySelectorAll('[data-down]').forEach(b => b.onclick = () => moveInSetlist(sl, +b.dataset.down, +1));
    listEl.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => {
      const rm = b.dataset.rm;
      await editSetlist(sl.id, x => { x.songIds = (x.songIds || []).filter(id => id !== rm); });
      await refreshData(); render();
    });
  };
  bindRows();
  if (state.returnTo) scrollToReturned(listEl);
  bindSearchBox($app, 'inslq', v => { state.inSlQuery = v; listEl.innerHTML = rowsHtml(shownSongs()); bindRows(); });
  $app.querySelector('[data-delsl]').onclick = async () => {
    const st = sync.syncState();
    const shared = st.isAdmin && st.online;
    const msg = shared
      ? 'Eliminare «' + sl.name + '» per TUTTI (anche sugli altri dispositivi)?'
      : 'Eliminare «' + sl.name + '» (solo su questo dispositivo)?';
    if (!confirm(msg)) return;
    await db.deleteSetlist(sl.id);
    if (shared){ try { await sync.deleteSetlistShared(sl.shareId, sl.name); } catch(e){ alert('Eliminato in locale, ma non sul cloud: ' + (e.message||e.code)); } }
    await refreshData(); state.view=backTo; render();
  };
  const ske = $app.querySelector('[data-slkeysexp]');
  if (ske) ske.onclick = () => {
    downloadJson(songListExport(songs.map(s => ({ ...s, transpose: effTranspose(s, sl.id) }))),
      `offsong-elenco-${safeName(sl.name)}-${new Date().toISOString().slice(0,10)}.json`);
    toast('Elenco ' + (isScaletta ? 'della scaletta' : 'del repertorio') + ' esportato');
  };
  const ski = $app.querySelector('[data-slkeysimp]');
  if (ski) ski.onclick = () => importSetlistKeys(sl, songs);
  $app.querySelector('[data-rensl]').onclick = async () => {
    const n = prompt('Nuovo nome:', sl.name); if (!n) return;
    await editSetlist(sl.id, x => { x.name = n; });
    await refreshData(); render();
  };
}
async function moveInSetlist(sl, i, dir){
  const j = i + dir;
  if (j < 0 || j >= sl.songIds.length) return;
  await editSetlist(sl.id, x => {
    const ids = x.songIds || [];
    if (i < ids.length && j < ids.length) [ids[i], ids[j]] = [ids[j], ids[i]];
  });
  await refreshData(); render();
}
function showAddPicker(sl){
  const avail = state.songs;
  let q = '';
  const overlay = document.createElement('div');
  overlay.className = 'perform';
  overlay.innerHTML = `<div class="pbar"><div class="pt">Aggiungi brani</div>
    <button class="btn ghost small" id="pk-done">Fatto</button></div>
    <div class="scroll" style="padding:14px">
      ${avail.length ? searchBoxHtml('pkq', '', 'Cerca brano da aggiungere… (1 lettera = iniziale)') : ''}
      <div class="list" id="pk-list"></div></div>`;
  document.body.appendChild(overlay);
  const listEl = overlay.querySelector('#pk-list');
  const draw = () => {
    const shown = searchSongs(avail, q);
    listEl.innerHTML = shown.map(s => {
      const inSet = sl.songIds.includes(s.id);
      return `<div class="card" data-pick="${esc(s.id)}">
          <div class="grow"><div class="title">${esc(s.title||'Senza titolo')}</div>
          <div class="sub">${esc(s.artist||'—')}</div></div>
          <span class="pill pick${inSet?' added':''}">${inSet?'✓ aggiunto':'+ aggiungi'}</span></div>`;
    }).join('') || (avail.length ? '<div class="empty">Nessun brano trovato.</div>' : '<div class="empty">Nessun brano in libreria.</div>');
    listEl.querySelectorAll('[data-pick]').forEach(c => c.onclick = async () => {
      const id = c.dataset.pick;
      const saved = await editSetlist(sl.id, x => {
        const ids = x.songIds || [];
        x.songIds = ids.includes(id) ? ids.filter(y => y !== id) : ids.concat(id);
      });
      if (saved) sl = saved;
      await refreshData();
      const now = sl.songIds.includes(id);
      const pill = c.querySelector('.pill');
      pill.textContent = now ? '✓ aggiunto' : '+ aggiungi';
      pill.classList.toggle('added', now);
    });
  };
  draw();
  bindSearchBox(overlay, 'pkq', v => { q = v; draw(); });
  overlay.querySelector('#pk-done').onclick = () => { overlay.remove(); render(); };
}

/* ---- Modalità esecuzione (palco) ---- */
let performEl = null, autoscrollTimer = null;
function startPerform(list, index, name, fromSetlist){
  // Copia della lista: dal pannello ☰ si possono aggiungere brani fuori elenco
  // senza toccare il repertorio salvato.
  // fromSetlist: repertorio/scaletta di provenienza (per la lista ☰); se manca, quello del brano aperto.
  state.perform = { list: list.slice(), index, name: name || '', fromSetlist: fromSetlist || state.songFrom || null,
    autoscroll: false, speed: 40, viewKeys: {} };
  buildPerform();
  document.addEventListener('keydown', performKey, true);
}
/* ---- Scaletta: scroll continuo di tutti i brani in un'unica pagina ---- */
function scalettaBlockFor(song, pos, total, viewKey){
  const views = songViews(song);
  const view = views.find(v => v.key === (viewKey || defaultViewKey(song))) || views[0];
  const nv = nextView(song, view.key);
  let inner = '<div class="empty">—</div>', targetKey = '';
  if (view && view.kind === 'chordpro'){
    const r = renderSheet(song, state.perform && state.perform.fromSetlist); inner = `<div class="sheet">${r.html}</div>`; targetKey = r.targetKey;
  } else if (view){
    inner = mediaHtml(view.media);
  }
  return `<section class="scaletta-song${pos > total ? ' extra' : ''}" data-i="${pos-1}">
    <div class="scaletta-head">
      <span class="posbadge">${pos > total ? 'fuori scaletta' : pos + '/' + total}</span>
      <span class="st">${esc(song.title||'Senza titolo')}</span>
      ${targetKey?`<span class="keytag">${esc(targetKey)}</span>`:''}
      ${song.bpm?`<span class="bpmlbl">♩=${song.bpm}</span>`:''}
      ${nv?`<button class="btn small viewbtn" data-sv="${pos-1}" data-cur="${esc(view.key)}">${pickerLabel(song, view.key)}</button>`:''}
    </div>
    ${inner}
  </section>`;
}
function startScaletta(list, name, fromSetlist){
  if (!list || !list.length) return;
  list = list.slice();   // i brani aggiunti dal pannello ☰ vanno in coda solo qui, non nella scaletta salvata
  state.perform = { list, index: 0, name: name || '', fromSetlist: fromSetlist || null, baseLen: list.length,
    autoscroll: false, speed: 40, scaletta: true, viewKeys: {} };
  const blocks = list.map((s,i) => scalettaBlockFor(s, i+1, list.length))
    .join('<div class="scaletta-sep"></div>');
  if (performEl) performEl.remove();
  performEl = document.createElement('div');
  performEl.className = 'perform playing';
  performEl.innerHTML = `
    <div class="pbar">
      <button class="btn ghost sq" id="p-exit">✕</button>
      <div class="pt">${esc(name||'Scaletta')}</div>
      <span class="posbadge">${list.length} brani</span>
      <button class="btn ghost sq" id="p-auto" title="Autoscroll">⤓</button>
      <button class="btn ghost sq listbtn" id="p-list" title="Lista brani" aria-label="Lista brani">☰</button>
    </div>
    <div class="scroll ${state.prefs.chordsVisible?'':'chords-hidden'}" id="p-scroll">
      ${blocks}
      <div class="scaletta-end">— fine scaletta —</div>
    </div>
    <div class="pbar" style="border-top:1px solid var(--border);border-bottom:0">
      <div class="spacer" style="flex:1;text-align:center" id="p-speed"></div>
    </div>`;
  document.body.appendChild(performEl);
  hydratePdfs(performEl);
  performEl.querySelector('#p-exit').onclick = closePerform;
  performEl.querySelector('#p-auto').onclick = toggleAutoscroll;
  performEl.querySelector('#p-list').onclick = () => openSongDrawer();
  performEl.querySelector('#p-scroll').addEventListener('click', ev => {
    const b = ev.target.closest('[data-sv]'); if (!b) return;
    const i = Number(b.dataset.sv), sec = b.closest('.scaletta-song');
    pickView(b, list[i], b.dataset.cur, v => {
      state.perform.viewKeys[list[i].id] = v.key; rememberPart(v);
      const tmp = document.createElement('div');
      tmp.innerHTML = scalettaBlockFor(list[i], i + 1, state.perform.baseLen, v.key);
      const fresh = tmp.firstElementChild;
      sec.replaceWith(fresh); hydratePdfs(fresh);
      fresh.scrollIntoView({ block: 'start' });
    });
  });
  enablePinchZoom(performEl);   // tutta la FULLpage: anche pizzicando sul titolo
  document.addEventListener('keydown', performKey, true);
  updateSpeedLabel();
}
function performViewFor(song){
  // Il brano aperto usa la vista scelta a schermo; gli altri del repertorio
  // usano la vista predefinita del ruolo (così il sax vede il suo spartito).
  const chosen = state.perform && state.perform.viewKeys && state.perform.viewKeys[song.id];
  const key = chosen || ((song.id === state.songId) ? state.songViewKey : defaultViewKey(song));
  const views = songViews(song);
  return views.find(v => v.key === key) || views[0];
}
function buildPerform(){
  const p = state.perform;
  const song = p.list[p.index];
  const view = performViewFor(song);
  const nv = nextView(song, view.key);
  let content, targetKey = '';
  if (view.kind === 'chordpro'){
    const r = renderSheet(song, p.fromSetlist); content = `<div class="sheet">${r.html}</div>`; targetKey = r.targetKey;
  } else {
    content = mediaHtml(view.media);
  }
  if (performEl) performEl.remove();
  performEl = document.createElement('div');
  performEl.className = 'perform playing';
  performEl.innerHTML = `
    <div class="pbar">
      <button class="btn ghost sq" id="p-exit">✕</button>
      <div class="pt">${esc(song.title||'Senza titolo')}${targetKey?` · <span class="keytag">${esc(targetKey)}</span>`:''}</div>
      ${p.list.length>1?`<span class="posbadge">${p.index+1}/${p.list.length}</span>`:''}
      ${song.bpm?`<span class="tempo" id="p-tempo" title="Tocca per ripetere il conteggio"><span class="dot"></span><span class="bpmlbl">${song.bpm}</span></span>`:''}
      ${nv?`<button class="btn small viewbtn" id="p-view">${pickerLabel(song, view.key)}</button>`:''}
      <button class="btn ghost sq" id="p-auto" title="Autoscroll">⤓</button>
      <button class="btn ghost sq listbtn" id="p-list" title="Lista brani" aria-label="Lista brani">☰</button>
    </div>
    <div class="scroll ${state.prefs.chordsVisible?'':'chords-hidden'}" id="p-scroll">
      ${content}
    </div>
    <div class="pbar" style="border-top:1px solid var(--border);border-bottom:0">
      <button class="btn ghost sq" id="p-prev" ${p.index===0?'disabled':''}>‹ Prec</button>
      <div class="spacer" style="flex:1;text-align:center" class="hint" id="p-speed"></div>
      <button class="btn ghost sq" id="p-next" ${p.index>=p.list.length-1?'disabled':''}>Succ ›</button>
    </div>`;
  document.body.appendChild(performEl);
  hydratePdfs(performEl);                                   // disegna lo spartito PDF anche sul palco
  performEl.querySelector('#p-exit').onclick = closePerform;
  performEl.querySelector('#p-prev').onclick = () => gotoSong(-1);
  performEl.querySelector('#p-next').onclick = () => gotoSong(+1);
  performEl.querySelector('#p-auto').onclick = toggleAutoscroll;
  performEl.querySelector('#p-list').onclick = () => openSongDrawer();
  const pv = performEl.querySelector('#p-view');
  if (pv) pv.onclick = () => pickView(pv, song, view.key, v => {
    p.viewKeys[song.id] = v.key; rememberPart(v);
    if (song.id === state.songId) state.songViewKey = v.key;
    stopAutoscroll(); buildPerform();
  });
  enablePinchZoom(performEl);   // pinch-to-zoom anche sul palco, titolo compreso
  if (song.bpm){
    const tEl = performEl.querySelector('#p-tempo');
    startPulse(tEl.querySelector('.dot'), song.bpm);
    tEl.onclick = () => startPulse(tEl.querySelector('.dot'), song.bpm);
  }
  updateSpeedLabel();
}
function updateSpeedLabel(){
  const el = performEl && performEl.querySelector('#p-speed');
  if (el) el.textContent = state.perform.autoscroll ? `autoscroll ${state.perform.speed}` : '';
}
function perfScroll(){ return performEl.querySelector('#p-scroll'); }
function gotoSong(dir){
  const p = state.perform;
  const n = p.index + dir;
  if (n < 0 || n >= p.list.length) return;
  p.index = n; stopAutoscroll(); buildPerform();
}
function advance(){
  const sc = perfScroll();
  if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 6){ if (!state.perform.scaletta) gotoSong(+1); }
  else sc.scrollBy({ top: sc.clientHeight * 0.85, behavior: 'smooth' });
}
function retreat(){
  const sc = perfScroll();
  if (sc.scrollTop <= 6){ if (!state.perform.scaletta) gotoSong(-1); }
  else sc.scrollBy({ top: -sc.clientHeight * 0.85, behavior: 'smooth' });
}
function toggleAutoscroll(){
  const p = state.perform;
  p.autoscroll = !p.autoscroll;
  if (p.autoscroll) startAutoscroll(); else stopAutoscroll();
  updateSpeedLabel();
}
function startAutoscroll(){
  stopAutoscroll();
  const sc = perfScroll();
  autoscrollTimer = setInterval(() => {
    sc.scrollTop += 1;
    if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1){ stopAutoscroll(); state.perform.autoscroll=false; updateSpeedLabel(); }
  }, Math.max(20, 220 - state.perform.speed * 2));
}
function stopAutoscroll(){ if (autoscrollTimer){ clearInterval(autoscrollTimer); autoscrollTimer = null; } }
function closePerform(){
  stopAutoscroll();
  stopPulse();
  document.removeEventListener('keydown', performKey, true);
  if (performEl){ performEl.remove(); performEl = null; }
  state.perform = null;
}
const FWD = new Set(['ArrowRight','ArrowDown','PageDown',' ','Spacebar','Enter']);
const BACK = new Set(['ArrowLeft','ArrowUp','PageUp','Backspace']);
function performKey(e){
  if (!state.perform) return;
  // Pannello ☰ aperto: i tasti servono alla ricerca (spazio, cancella, frecce…), non al palco.
  if (document.getElementById('songdrawer')){
    if (e.key === 'Escape'){ closeSongDrawer(); e.preventDefault(); }
    return;
  }
  if (e.key === 'Escape'){ closePerform(); e.preventDefault(); return; }
  if (FWD.has(e.key)){ advance(); e.preventDefault(); }
  else if (BACK.has(e.key)){ retreat(); e.preventDefault(); }
  else if (e.key === '+' || e.key === '='){ state.perform.speed = Math.min(100, state.perform.speed+5); if(state.perform.autoscroll) startAutoscroll(); updateSpeedLabel(); }
  else if (e.key === '-'){ state.perform.speed = Math.max(5, state.perform.speed-5); if(state.perform.autoscroll) startAutoscroll(); updateSpeedLabel(); }
}

/* ---- Pannello laterale ☰: lista brani dal brano e dalla FULLpage ----
   Mostra la lista in cui stai lavorando (la scaletta o il repertorio in
   esecuzione, il repertorio da cui hai aperto il brano, oppure la libreria
   così come la stavi guardando). La casella in alto cerca in TUTTA la libreria
   e si apre sempre vuota. */
function drawerContext(){
  const p = state.perform;
  const byTitle = (a,b) => (a.title||'').localeCompare(b.title||'', 'it', { sensitivity:'base' });
  // Scaletta in esecuzione: il suo ordine, più i brani «fuori scaletta» aggiunti (＋).
  if (p && p.scaletta)
    return { label: p.name || 'Scaletta', kind: 'Scaletta in esecuzione', songs: p.list, numbered: true, base: p.baseLen, whole: false };
  // Il repertorio (o la scaletta) da cui arrivi — anche in FULLpage e dopo aver
  // scelto altri brani dal pannello —, più quelli aggiunti al volo in esecuzione (＋).
  const from = p ? p.fromSetlist : state.songFrom;
  const sl = from && state.setlists.find(x => x.id === from);
  if (sl){
    const isSc = sl.kind === 'scaletta';
    let songs = (sl.songIds||[]).map(id => state.songs.find(s => s.id === id)).filter(Boolean);
    if (!isSc) songs = songs.slice().sort(byTitle);
    const base = songs.length;
    if (p) for (const s of p.list) if (!songs.some(x => x.id === s.id)) songs.push(s);
    return { label: sl.name, kind: isSc ? 'Scaletta' : 'Repertorio', songs, numbered: isSc, base, whole: false };
  }
  const filtered = !!(state.query || state.tagFilter);
  return { label: 'Libreria', kind: filtered ? 'Libreria (come la stavi filtrando)' : 'Libreria',
    songs: librarySongs(), numbered: false, base: Infinity, whole: !filtered };
}
/* Brano a schermo: in FULLpage quello in esecuzione; nella scaletta quello in cima alla vista. */
function drawerCurrentId(){
  const p = state.perform;
  if (p && !p.scaletta) return p.list[p.index] && p.list[p.index].id;
  if (p && p.scaletta){
    const sc = perfScroll(), top = sc.getBoundingClientRect().top + 60;
    let cur = null;
    for (const sec of sc.querySelectorAll('.scaletta-song')) if (sec.getBoundingClientRect().top <= top) cur = sec;
    const i = cur ? Number(cur.dataset.i) : 0;
    return p.list[i] && p.list[i].id;
  }
  return state.songId;
}
function closeSongDrawer(){
  const d = document.getElementById('songdrawer'); if (d) d.remove();
  const b = document.querySelector('.drawer-back'); if (b) b.remove();
  document.removeEventListener('keydown', drawerKey);
}
function drawerKey(e){ if (e.key === 'Escape' && !state.perform){ closeSongDrawer(); e.preventDefault(); } }
function openSongDrawer(){
  closeSongDrawer();
  const ctx = drawerContext();
  const cur = drawerCurrentId();
  const back = document.createElement('div');
  back.className = 'drawer-back';
  const el = document.createElement('aside');
  el.id = 'songdrawer'; el.className = 'songdrawer'; el.setAttribute('aria-label', 'Lista brani');
  el.innerHTML = `<div class="dr-head"><div class="dr-title">${esc(ctx.label)}</div>
      <button class="btn ghost sq" id="dr-x" title="Chiudi" aria-label="Chiudi">✕</button></div>
    <div class="dr-search">${searchBoxHtml('drq', '', ctx.whole ? 'Cerca in tutta la libreria…' : 'Cerca in ' + ctx.label + '…')}
      ${ctx.whole ? '' : `<label class="dr-all"><input type="checkbox" id="dr-all"> Cerca in tutta la libreria</label>`}</div>
    <div class="dr-sub" id="dr-sub"></div>
    <div class="dr-list" id="dr-scroll"><div class="dr-inner" id="dr-list"></div></div>`;
  document.body.appendChild(back); document.body.appendChild(el);
  // listEl = contenuto, scroller = la parte che scorre (sempre, anche con pochi brani)
  const listEl = el.querySelector('#dr-list'), scroller = el.querySelector('#dr-scroll'), sub = el.querySelector('#dr-sub');
  const row = (s, n) => `<button class="dr-item${s.id === cur ? ' cur' : ''}" data-pick="${esc(s.id)}">
      ${n ? `<span class="dr-n">${n}</span>` : ''}<span class="dr-t">${esc(s.title||'Senza titolo')}</span>
      <span class="dr-a">${esc(s.artist||'')}</span></button>`;
  const allBox = el.querySelector('#dr-all');
  const numOf = i => i < ctx.base ? (ctx.numbered ? i + 1 : '') : '＋';   // ＋ = aggiunto al volo, fuori elenco
  let lastQ = '';
  const draw = q => {
    lastQ = q || '';
    const wide = ctx.whole || (allBox && allBox.checked);
    if (lastQ.trim()){
      const pool = wide ? state.songs : ctx.songs;
      const hits = searchSongs(pool, lastQ);
      sub.textContent = `${wide ? 'Tutta la libreria' : ctx.label} · ${hits.length} ${hits.length === 1 ? 'risultato' : 'risultati'}`;
      listEl.innerHTML = hits.map(s => row(s, wide ? '' : numOf(ctx.songs.indexOf(s)))).join('')
        || `<div class="empty">Nessun brano trovato${wide ? '' : ' qui. Spunta «Cerca in tutta la libreria» per cercare ovunque'}.</div>`;
      scroller.scrollTop = 0;
    } else {
      sub.textContent = `${ctx.kind} · ${ctx.songs.length} brani`;
      listEl.innerHTML = ctx.songs.map((s, i) => row(s, numOf(i))).join('')
        || '<div class="empty">Nessun brano.</div>';
      const c = listEl.querySelector('.dr-item.cur');
      if (c) scroller.scrollTop = Math.max(0, c.offsetTop - scroller.clientHeight / 2 + c.offsetHeight / 2);
    }
  };
  draw('');
  bindSearchBox(el, 'drq', draw);
  if (allBox) allBox.onchange = () => {
    el.querySelector('#drq').placeholder = allBox.checked ? 'Cerca in tutta la libreria…' : 'Cerca in ' + ctx.label + '…';
    draw(lastQ);
  };
  // Se rientri nella casella con del testo, è già tutto selezionato: scrivi e riparte da capo.
  const qi = el.querySelector('#drq');
  qi.addEventListener('focus', () => {
    const had = qi.value;                    // solo il testo che c'era già, mai quello appena scritto
    if (had) setTimeout(() => { if (qi.value === had){ try { qi.setSelectionRange(0, had.length); } catch(_){} } }, 0);
  });
  listEl.addEventListener('click', ev => {
    const b = ev.target.closest('[data-pick]'); if (!b) return;
    closeSongDrawer();
    pickFromDrawer(b.dataset.pick);
  });
  back.onclick = closeSongDrawer;
  el.querySelector('#dr-x').onclick = closeSongDrawer;
  document.addEventListener('keydown', drawerKey);
}
/* Apre il brano scelto nel pannello restando nel contesto in cui sei. */
function pickFromDrawer(id){
  const p = state.perform;
  if (!p){ openSong(id, state.songFrom); return; }        // pagina brano: «back» torna alla stessa lista
  const song = state.songs.find(s => s.id === id) || p.list.find(s => s.id === id);
  if (!song) return;
  stopAutoscroll();
  if (p.scaletta){
    const sc = perfScroll();
    let i = p.list.findIndex(s => s.id === id);
    let sec = i >= 0 ? sc.querySelector(`.scaletta-song[data-i="${i}"]`) : null;
    if (!sec){
      // Fuori scaletta (es. una richiesta): lo inserisco subito dopo il brano a schermo.
      p.list.push(song); i = p.list.length - 1;
      const tmp = document.createElement('div');
      tmp.innerHTML = scalettaBlockFor(song, i + 1, p.baseLen) ;
      sec = tmp.firstElementChild;
      const curId = drawerCurrentId();
      const curIdx = p.list.findIndex(s => s.id === curId);
      const after = sc.querySelector(`.scaletta-song[data-i="${curIdx}"]`);
      const sep = document.createElement('div'); sep.className = 'scaletta-sep';
      if (after){ after.after(sep); sep.after(sec); } else { sc.querySelector('.scaletta-end').before(sec); }
      hydratePdfs(sec);
    }
    sec.scrollIntoView({ block: 'start' });
    return;
  }
  let i = p.list.findIndex(s => s.id === id);
  if (i < 0){ p.list.splice(p.index + 1, 0, song); i = p.index + 1; }   // fuori elenco: subito dopo, «‹ Prec» torna indietro
  p.index = i; buildPerform();
}

/* ---- Impostazioni + backup ---- */
function renderSettings(){
  const p = state.prefs;
  $app.innerHTML = topbar(
    `<button class="btn ghost sq" data-go="library">‹</button> Impostazioni <span class="verbadge">${APP_VERSION}${ENV.test ? ' · TEST' : ''}</span>`) +
   `<div class="content">
     <button class="btn invertbtn" id="invert" aria-label="Inverti il tema">
       ${p.theme === 'light' ? '🌙 Inverti tema · passa a Scuro' : '☀️ Inverti tema · passa a Chiaro'}</button>
     <label class="field"><span>Il mio ruolo (cosa aprire di default)</span>
       <div class="seg" id="role">
         <button data-role="cantante" aria-pressed="${p.role==='cantante'}">🎤 Cantante → accordi</button>
         <button data-role="musicista" aria-pressed="${p.role==='musicista'}">🎷 Musicista → spartito</button>
       </div>
       <span class="hint">L'app ricorda l'ultima parte che apri${p.part ? ` (ora: <b>${p.part === 'chords' ? 'testo &amp; accordi' : esc(p.part)}</b>)` : ''}: i brani che la hanno si aprono lì. Scegliere un ruolo la azzera.</span>
     </label>
     <label class="field"><span>Tema</span>
       <div class="seg" id="theme">
         <button data-theme="light" aria-pressed="${p.theme==='light'}">Chiaro</button>
         <button data-theme="dark" aria-pressed="${p.theme==='dark'}">Scuro</button>
         <button data-theme="stage" aria-pressed="${p.theme==='stage'}">Palco ◼︎</button>
       </div>
     </label>
     <label class="field"><span>Dimensione testo: <b id="fsv">${p.fontSize}px</b> <span class="hint">· o pizzica con due dita sul brano</span></span>
       <input class="range" type="range" min="12" max="80" value="${p.fontSize}" id="fs"></label>
     <label class="field"><span>Colore accordi</span>
       <input type="color" id="cc" value="${p.chordColor || '#ffcf33'}" style="width:60px;height:40px;border:none;background:none">
       <button class="btn small" id="cc-reset" style="margin-left:8px">Predefinito</button>
     </label>
     <div class="sep"></div>
     <h2 style="font-size:17px">Importa brani (da OnSong)</h2>
     <p class="hint">Da OnSong esporta i brani in <b>ChordPro</b> e importali qui (puoi selezionarne molti in una volta). Riconosce sezioni, tonalità e artista.</p>
     <div class="row"><button class="btn" id="impsong">🎼 Importa file ChordPro</button></div>
     <div class="sep"></div>
     <h2 style="font-size:17px">Condividi con i colleghi</h2>
     <p class="hint">Invia il tuo repertorio (con gli spartiti) via <b>AirDrop</b> o File, oppure <b>unisci</b> quello che ti mandano. I brani uguali non vengono duplicati: si <b>arricchiscono</b> (es. si aggiunge il PDF del sax).</p>
     <div class="row">
       <button class="btn" id="shareall">⤴ Condividi tutta la libreria</button>
       <button class="btn" id="mergein">⬇︎ Unisci da un collega</button>
     </div>
     <div class="sep"></div>
     <h2 style="font-size:17px">Sincronizzazione online (beta)</h2>
     <p class="hint">Archivio condiviso <b>solo su invito</b>: vedono i contenuti solo gli account approvati, solo gli <b>editor</b> autorizzati modificano, <b>nessuna cancellazione</b> se non da admin. Al ritorno online si aggiorna da solo. Anche gli <b>spartiti PDF/immagini</b> si sincronizzano per tutti.</p>
     <div id="syncbox"></div>
     <div id="adminbox"></div>
     <div class="sep"></div>
     <h2 style="font-size:17px">Backup (consigliato)</h2>
     <p class="hint">Tutti i brani sono salvati <b>sul tuo iPad</b>. Esporta ogni tanto un file di backup da tenere in File o su Google Drive.</p>
     <div class="row">
       <button class="btn" id="exp">⬆︎ Esporta backup</button>
       <button class="btn" id="imp">⬇︎ Importa backup</button>
     </div>
     <div class="sep"></div>
     <h2 style="font-size:17px">BPM e tonalità della libreria</h2>
     <p class="hint">Brani senza BPM: <b>${state.songs.filter(s => !(Number(s.bpm) > 0)).length}</b> su ${state.songs.length}.
       «Esporta elenco» crea un file leggero (titolo, artista, tonalità, BPM: niente testi né spartiti).
       «Importa» riempie <b>solo i BPM mancanti</b> e imposta il <b>Tono</b> dei brani per la
       <b>tonalità in cui li suonate</b> (il testo non cambia). Prima di cambiare qualcosa mostra il riepilogo; non crea brani.</p>
     <div class="row">
       <button class="btn" id="bpmexp">⬆︎ Esporta elenco brani</button>
       <button class="btn" id="bpmimp">⬇︎ Importa BPM e tonalità</button>
     </div>
     <div class="sep"></div>
     <h2 style="font-size:17px">Usare offline</h2>
     <p class="hint">Su iPad apri <b>Condividi → Aggiungi alla schermata Home</b>. Da lì l'app parte sempre, anche senza connessione (perfetto quando sei agganciato al WiFi del mixer).</p>
     <p class="hint">Brani in libreria: <b>${state.songs.length}</b> · Repertori: <b>${state.setlists.length}</b></p>
   </div>`;
  bindNav();
  $app.querySelectorAll('#role button').forEach(b => b.onclick = () => {
    p.role = b.dataset.role; p.part = ''; savePrefs(); render();
  });
  $app.querySelectorAll('#theme button').forEach(b => b.onclick = () => {
    p.theme = b.dataset.theme; savePrefs(); render();
  });
  // Inverti: dal tema scuro (Scuro o Palco) al Chiaro, e dal Chiaro torna a
  // quello scuro che avevi prima (Scuro se non ce n'era uno).
  document.getElementById('invert').onclick = () => {
    if (p.theme === 'light') p.theme = p.themeDark === 'stage' ? 'stage' : 'dark';
    else { p.themeDark = p.theme; p.theme = 'light'; }
    savePrefs(); render();
  };
  const fs = document.getElementById('fs');
  fs.oninput = () => { p.fontSize = +fs.value; document.getElementById('fsv').textContent = p.fontSize+'px'; applyPrefs(); };
  fs.onchange = savePrefs;
  const cc = document.getElementById('cc');
  cc.oninput = () => { p.chordColor = cc.value; applyPrefs(); };
  cc.onchange = savePrefs;
  document.getElementById('cc-reset').onclick = () => { p.chordColor=''; savePrefs(); render(); };
  document.getElementById('exp').onclick = doExport;
  document.getElementById('bpmexp').onclick = doExportList;
  document.getElementById('bpmimp').onclick = () => document.getElementById('bpmFile').click();
  document.getElementById('imp').onclick = () => document.getElementById('importFile').click();
  document.getElementById('impsong').onclick = () => document.getElementById('songFile').click();
  document.getElementById('shareall').onclick = () => shareSongsFile(state.songs, state.setlists, 'repertorio-offsong');
  document.getElementById('mergein').onclick = () => document.getElementById('shareFile').click();
  renderSyncBox(document.getElementById('syncbox'));
  renderAdminBox(document.getElementById('adminbox'));
}
async function doExport(){
  const data = await db.exportAll();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `offsong-backup-${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Backup esportato');
}
function downloadJson(obj, name){
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function doExportList(){
  downloadJson(songListExport(await db.allSongs()), `offsong-elenco-brani-${new Date().toISOString().slice(0,10)}.json`);
  toast('Elenco brani esportato');
}
// v55: tonalità di esecuzione di UN repertorio/scaletta con tonalità proprie, da un elenco
// (stesso formato e stesse regole di «Importa BPM e tonalità», ma scrive i toni del repertorio).
function importSetlistKeys(sl, songs){
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const kp = planKeys(songs.map(s => ({ ...s, transpose: effTranspose(s, sl.id) })), data);
      const lines = [`TONALITÀ di «${sl.name}» (solo qui; l'elenco principale non cambia)`,
        `  da impostare: ${nBrani(kp.apply.filter(a => a.transpose !== null).length)}`,
        `  già nella tonalità giusta: ${kp.same.length}`];
      if (kp.uncertain.length) lines.push(`  tonalità scritta incerta, SALTATI (${kp.uncertain.length}):`, fewTitles(kp.uncertain));
      if (kp.mode.length) lines.push(`  maggiore/minore diversi, SALTATI (${kp.mode.length}):`, fewTitles(kp.mode));
      if (kp.noChords.length) lines.push(`  solo spartito con altra tonalità, SALTATI (${kp.noChords.length}):`, fewTitles(kp.noChords));
      if (kp.invalid.length) lines.push(`  tonalità non riconosciute (${kp.invalid.length}):`, fewTitles(kp.invalid));
      if (kp.notFound.length) lines.push('', `Non sono in questo repertorio (${kp.notFound.length}):`, fewTitles(kp.notFound));
      if (kp.ambiguous.length) lines.push('', `Titoli doppi, SALTATI (${kp.ambiguous.length}):`, fewTitles(kp.ambiguous));
      if (!kp.apply.length){ alert(lines.join('\n') + '\n\nNiente da cambiare.'); return; }
      if (!confirm(lines.join('\n') + '\n\nApplicare?')) return;
      const byId = new Map(songs.map(s => [s.id, s]));
      await editSetlist(sl.id, x => {
        x.tones = { ...(x.tones || {}) };
        for (const a of kp.apply){ const s = byId.get(a.id); if (s && s.shareId && a.transpose !== null) x.tones[s.shareId] = a.transpose; }
      });
      for (const a of kp.apply){        // tonalità scritta dedotta: è un fatto del brano, vale ovunque
        if (!a.setKey) continue;
        const s = await db.getSong(a.id);
        if (s && !s.key){ s.key = a.setKey; await db.putSong(s); }
      }
      await refreshData(); render();
      toast(`Tonalità di «${sl.name}» aggiornate`);
      maybeSync();
    } catch(e){ alert('File non valido: ' + e.message); }
  };
  inp.click();
}
// Importa BPM e tonalità (v54): mostra prima il riepilogo, poi riempie solo i BPM mancanti e
// imposta il Tono dei brani per la tonalità di esecuzione dell'elenco (keys.js).
const nBrani = n => n + (n === 1 ? ' brano' : ' brani');
const fewTitles = (arr, n = 8) => arr.slice(0, n).map(x => '  • ' + x).join('\n') + (arr.length > n ? `\n  … e altri ${arr.length - n}` : '');
function setupBpmImport(){
  const inp = document.getElementById('bpmFile');
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const songs = await db.allSongs();
      const rows = (data && Array.isArray(data.songs)) ? data.songs : [];
      const withBpm = rows.some(r => r && r.bpm !== undefined && r.bpm !== null && r.bpm !== '');
      const withKeys = rows.some(r => r && r.playKey);
      const plan = (withBpm || !withKeys) ? planBpm(songs, data) : { apply: [], kept: [], notFound: [], invalid: [], ambiguous: [] };
      const kp = withKeys ? planKeys(songs, data) : null;
      const lines = [];
      if (withBpm){
        const far = plan.kept.filter(k => Math.abs(k.current - k.proposed) > 5);
        lines.push('BPM', `  da assegnare: ${nBrani(plan.apply.length)}`,
          `  già con BPM (non toccati): ${plan.kept.length}` + (far.length ? `, di cui ${far.length} diversi di oltre 5 BPM` : ''));
        if (plan.invalid.length) lines.push(`  valori non validi (saltati): ${plan.invalid.length}`);
      }
      if (kp){
        const ded = kp.apply.filter(a => a.detected).length;
        if (lines.length) lines.push('');
        lines.push('TONALITÀ (si imposta il Tono, il testo non cambia)',
          `  da impostare: ${nBrani(kp.apply.length)}` + (ded ? ` (per ${ded} la tonalità scritta è dedotta dagli accordi)` : ''),
          `  già nella tonalità giusta: ${kp.same.length}`);
        if (kp.uncertain.length) lines.push(`  tonalità scritta incerta, SALTATI (${kp.uncertain.length}):`, fewTitles(kp.uncertain));
        if (kp.mode.length) lines.push(`  maggiore/minore diversi, SALTATI (${kp.mode.length}):`, fewTitles(kp.mode));
        if (kp.noChords.length) lines.push(`  solo spartito con altra tonalità, SALTATI (${kp.noChords.length}):`, fewTitles(kp.noChords));
        if (kp.invalid.length) lines.push(`  tonalità non riconosciute (${kp.invalid.length}):`, fewTitles(kp.invalid));
      }
      const notFound = [...new Set([...plan.notFound, ...(kp ? kp.notFound : [])])];
      const ambiguous = [...new Set([...plan.ambiguous, ...(kp ? kp.ambiguous : [])])];
      if (notFound.length) lines.push('', `Non trovati in libreria (${notFound.length}):`, fewTitles(notFound));
      if (ambiguous.length) lines.push('', `Titoli doppi, SALTATI (${ambiguous.length}):`, fewTitles(ambiguous));
      const todo = plan.apply.length + (kp ? kp.apply.length : 0);
      if (!todo){ alert(lines.join('\n') + '\n\nNiente da cambiare.'); inp.value = ''; return; }
      if (!confirm(lines.join('\n') + '\n\nApplicare?')){ inp.value = ''; return; }
      for (const a of plan.apply){
        const s = await db.getSong(a.id);
        if (s && !(Number(s.bpm) > 0)){ s.bpm = a.bpm; await db.putSong(s); }
      }
      for (const a of (kp ? kp.apply : [])){
        const s = await db.getSong(a.id);
        if (!s) continue;
        if (a.transpose !== null) s.transpose = a.transpose;
        if (a.setKey && !s.key) s.key = a.setKey;
        await db.putSong(s);
      }
      await refreshData(); render();
      toast([plan.apply.length ? `BPM: ${plan.apply.length}` : '', kp && kp.apply.length ? `Tonalità: ${kp.apply.length}` : ''].filter(Boolean).join(' · ') + ' — aggiornato');
      maybeSync();   // li ricevono tutti
    } catch(e){ alert('File non valido: ' + e.message); }
    inp.value = '';
  };
}
function setupImport(){
  const inp = document.getElementById('importFile');
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const replace = confirm('OK = sostituisci tutta la libreria con il backup.\nAnnulla = unisci (aggiungi al contenuto attuale).');
      const n = await db.importAll(data, { replace });
      await refreshData(); render(); toast(`Importati ${n} brani`);
    } catch (e){ alert('File non valido: ' + e.message); }
    inp.value = '';
  };
}

/* ============ Condivisione, QR e merge (libreria collaborativa) ============ */
let _pendingScoreSong = null;

function appBaseUrl(){ return location.origin + location.pathname; }
function b64enc(str){ return btoa(unescape(encodeURIComponent(str))); }
function b64dec(b64){ return decodeURIComponent(escape(atob(b64))); }
function safeName(s){ return ((s||'offsong').replace(/[^\w\-]+/g,'_').slice(0,40)) || 'offsong'; }

// Pacchetto condivisibile: mantiene shareId, parti e spartiti.
function shareBundle(songs, setlists = []){
  const clean = songs.map(s => {
    const c = JSON.parse(JSON.stringify(s));
    delete c.transpose;   // la trasposizione è una preferenza locale
    delete c.conflict;    // stato di sync di QUESTO dispositivo: non va ai colleghi
    delete c.cloudAtt;
    delete c.attTries;
    return c;
  });
  return { app:'offsong', kind:'share', format:1,
           exported:new Date().toISOString(), songs: clean, setlists };
}

// Condivide brani (+ eventuali setlist): apre il foglio Condividi (AirDrop) o scarica il file.
async function shareSongsFile(songs, setlists, baseName){
  const json = JSON.stringify(shareBundle(songs, setlists || []), null, 2);
  const fname = safeName(baseName) + '.offsong.json';
  try {
    const file = new File([json], fname, { type:'application/json' });
    if (navigator.canShare && navigator.canShare({ files:[file] })){
      await navigator.share({ files:[file], title:'OFFsong', text:'Repertorio OFFsong' });
      return;
    }
  } catch(e){ if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(new Blob([json], { type:'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = fname;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('File creato — invialo via AirDrop o File');
}

// Link per un singolo brano (solo testo/accordi; gli spartiti non entrano nel link/QR).
function songLink(song){
  const compact = { v:1, sid:song.shareId||'', t:song.title||'', a:song.artist||'',
    k:song.key||'', b:song.bpm||null, c:song.capo||0, tg:song.tags||[], body:song.body||'' };
  return appBaseUrl() + '#song=' + encodeURIComponent(b64enc(JSON.stringify(compact)));
}

function qrSvg(qr, px){
  const n = qr.getModuleCount(), quiet = 4, total = n + quiet*2;
  let d = '';
  for (let r=0;r<n;r++) for (let c=0;c<n;c++)
    if (qr.isDark(r,c)) d += `M${c+quiet} ${r+quiet}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${total}" height="${total}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

function showQR(song){
  const link = songLink(song);
  let qr = null;
  for (const ec of ['M','L']){
    try { const q = qrcode(0, ec); q.addData(link); q.make(); qr = q; break; }
    catch(e){ /* brano lungo: riprova con correzione più bassa */ }
  }
  if (!qr){ alert('Questo brano è troppo lungo per il QR.\nUsa «File (AirDrop)» per condividerlo.'); return; }
  const ov = openSheet('QR del brano', '', `
     <div class="qrwrap">${qrSvg(qr, 280)}</div>
     <p class="hint" style="text-align:center">Fai inquadrare il codice con la <b>fotocamera</b> del collega: aprirà il brano in OFFsong (serve la app installata, o rete solo la prima volta).</p>
     <div class="row" style="justify-content:center">
       <button class="btn" data-copy="1">🔗 Copia link</button>
     </div>`);
  ov.querySelector('[data-copy]').onclick = () => copyText(link);
}

async function copyText(text){
  try { await navigator.clipboard.writeText(text); toast('Link copiato'); return; }
  catch(e){ /* fallback */ }
  const ta=document.createElement('textarea'); ta.value=text;
  ta.style.position='fixed'; ta.style.opacity='0'; document.body.appendChild(ta);
  ta.select(); try { document.execCommand('copy'); toast('Link copiato'); } catch(_){ toast('Copia manuale'); }
  ta.remove();
}

// Foglio modale generico.
function openSheet(title, subtitle, innerHtml){
  const ov = document.createElement('div');
  ov.className = 'sheetov';
  ov.innerHTML = `<div class="sheetbox">
     <div class="sheethead"><b>${esc(title)}</b>
       <button class="btn ghost sq small" data-x="1">✕</button></div>
     ${subtitle?`<p class="hint">${esc(subtitle)}</p>`:''}
     ${innerHtml}</div>`;
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
  ov.querySelector('[data-x]').onclick = () => ov.remove();
  document.body.appendChild(ov);
  return ov;
}

// Menu "Condividi" per un brano.
function shareSongMenu(song){
  const hasBody = !!(song.body||'').trim();
  const ov = openSheet('Condividi «'+(song.title||'brano')+'»',
    'Scegli come condividerlo con i colleghi.', `
     <div class="menu">
       <button class="btn" data-m="file">📎 File (AirDrop / File) — include gli spartiti</button>
       <button class="btn" data-m="qr" ${hasBody?'':'disabled'}>⬛ QR (solo testo e accordi)</button>
       <button class="btn" data-m="link" ${hasBody?'':'disabled'}>🔗 Copia link</button>
     </div>`);
  ov.querySelector('[data-m="file"]').onclick = () => { ov.remove(); shareSongsFile([song], [], song.title); };
  if (hasBody){
    ov.querySelector('[data-m="qr"]').onclick = () => { ov.remove(); showQR(song); };
    ov.querySelector('[data-m="link"]').onclick = () => { ov.remove(); copyText(songLink(song)); };
  }
}

// Import "unisci" da collega: brani + setlist, senza doppioni.
function setupShareImport(){
  const inp = document.getElementById('shareFile');
  if (!inp) return;
  inp.onchange = async () => {
    const file = inp.files[0]; inp.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const r = await db.mergeBundle(data);
      await refreshData(); render();
      const parts = [];
      if (r.created) parts.push(r.created + ' nuovi');
      if (r.enriched) parts.push(r.enriched + ' arricchiti');
      if (r.duplicates) parts.push(r.duplicates + ' già presenti');
      toast('Unione: ' + (parts.join(' · ') || 'niente da aggiungere'));
    } catch(e){ alert('File non valido: ' + e.message); }
  };
}

// "Aggiungi il mio spartito" dal brano aperto.
function setupScoreImport(){
  const inp = document.getElementById('scoreFile');
  if (!inp) return;
  inp.onchange = async () => {
    const files = [...inp.files]; inp.value = '';
    const song = _pendingScoreSong; _pendingScoreSong = null;
    if (!files.length || !song) return;
    const suggest = state.prefs.role === 'cantante' ? 'Voce' : '';
    const role = (prompt('Per quale strumento/ruolo è questo spartito? (es. Sax, Basso, Voce)', suggest) || '').trim();
    song.media = song.media || [];
    for (const f of files){
      try {
        const dataUrl = await readFileAsDataURL(f);
        song.media.push({ id: db.uid(), role,
          kind: f.type === 'application/pdf' ? 'pdf' : 'image',
          name: f.name, mime: f.type, dataUrl });
      } catch(e){ alert('File non leggibile: ' + f.name); }
    }
    await db.putSong(song);
    await refreshData();
    openSong(song.id);
    maybeSync();
    toast(navigator.onLine ? 'Spartito aggiunto — lo sto caricando online…' : 'Spartito aggiunto (si caricherà al ritorno online)');
  };
}

/* ---- UI Sincronizzazione online (accesso solo su invito) ---- */
function loginSheet(){
  const ov = openSheet('Accedi a OFFsong', 'Serve un account invitato (email + password).', `
     <label class="field"><span>Email</span><input class="input" id="se-email" type="email" autocomplete="username"></label>
     <label class="field"><span>Password</span><input class="input" id="se-pw" type="password" autocomplete="current-password"></label>
     <div class="row"><button class="btn primary" id="se-go">Accedi</button></div>
     <p class="hint" id="se-err" style="color:var(--danger)"></p>
     <p class="hint"><a href="#" id="se-reset">Password dimenticata?</a> · Non hai un invito?
        <a href="invite.html">Richiedine uno</a></p>`);
  ov.querySelector('#se-go').onclick = async () => {
    const email = ov.querySelector('#se-email').value.trim();
    const pw = ov.querySelector('#se-pw').value;
    const err = ov.querySelector('#se-err'); err.style.color = 'var(--danger)'; err.textContent = 'Accesso in corso…';
    try { await sync.signIn(email, pw); ov.remove(); toast('Accesso effettuato'); }
    catch(e){ err.textContent = 'Accesso fallito: ' + (e.code || e.message); }
  };
  ov.querySelector('#se-reset').onclick = async (ev) => {
    ev.preventDefault();
    const email = ov.querySelector('#se-email').value.trim();
    const err = ov.querySelector('#se-err');
    if (!email){ err.textContent = 'Scrivi prima la tua email, poi tocca "Password dimenticata?".'; return; }
    try { await sync.sendPasswordReset(email); err.style.color = 'var(--muted)'; err.textContent = 'Ti ho inviato una mail per reimpostare la password.'; }
    catch(e){ err.style.color = 'var(--danger)'; err.textContent = 'Errore: ' + (e.code || e.message); }
  };
}
function renderSyncBox(box, st){
  if (!box) return;
  st = st || sync.syncState();
  if (st.env === 'off'){
    box.innerHTML = `<p class="hint">🧪 ${esc(ENV_OFF_MESSAGE)} Il sito della band è <b>offsongapp.pages.dev</b>.</p>`;
    return;
  }
  if (!st.enabled){
    box.innerHTML = `<p class="hint">Archivio condiviso <b>solo su invito</b>: i contenuti non sono pubblici.</p>
       <div class="row"><button class="btn" id="sync-on">☁️ Attiva sincronizzazione</button></div>`;
    box.querySelector('#sync-on').onclick = async () => {
      try { await sync.enableSync(); toast('Sincronizzazione attivata'); }
      catch(e){ alert('Errore: ' + e.message); }
    };
    return;
  }
  const stato = st.syncing ? 'sincronizzo…' : (st.online ? 'online' : 'offline');
  const last = st.lastSync ? new Date(st.lastSync).toLocaleTimeString() : '—';

  // Non loggato: offri accesso o richiesta invito.
  if (!st.signedIn){
    box.innerHTML = `<p class="hint">Stato: <b>${esc(stato)}</b> · Non connesso. Accedi con l'account che ti è stato invitato.</p>
       <div class="row">
         <button class="btn primary" id="sync-login">🔑 Accedi</button>
         <button class="btn" id="sync-invite">✉️ Richiedi invito</button>
         <button class="btn ghost danger" id="sync-off">Disattiva</button>
       </div>`;
    box.querySelector('#sync-login').onclick = loginSheet;
    box.querySelector('#sync-invite').onclick = () => { window.location.href = 'invite.html'; };
    box.querySelector('#sync-off').onclick = async () => { await sync.disableSync(); toast('Sincronizzazione disattivata'); };
    return;
  }

  // Loggato ma non ancora approvato dall'admin.
  if (st.role === 'none'){
    box.innerHTML = `<p class="hint">Accesso come <b>${esc(st.email||'')}</b> · <b style="color:var(--danger)">in attesa di approvazione</b>.
       L'amministratore deve abilitare il tuo account. Riprova più tardi.</p>
       <div class="row">
         <button class="btn ghost" id="sync-logout">Esci</button>
         <button class="btn ghost danger" id="sync-off">Disattiva</button>
       </div>`;
    box.querySelector('#sync-logout').onclick = async () => { await sync.signOut(); toast('Uscito'); };
    box.querySelector('#sync-off').onclick = async () => { await sync.disableSync(); toast('Sincronizzazione disattivata'); };
    return;
  }

  // Membro approvato: admin, editor o viewer. L'admin NON va etichettato "Editor".
  const em = st.email ? ` (${st.email})` : '';
  const ruolo = st.isAdmin ? ('Admin · controllo totale' + em)
    : (st.role === 'editor' ? ('Editor' + em) : ('Viewer · sola lettura' + em));
  const conflicted = state.songs.filter(x => x.conflict);
  const conflictBox = conflicted.length ? `
     <div class="conflictbox">
       <div class="conflicttitle">⚠️ ${conflicted.length} ${conflicted.length === 1 ? 'brano modificato' : 'brani modificati'} sia qui sia sul cloud</div>
       <p class="hint">Aprili uno per uno (sono segnati ⚠️ nella lista) oppure scegli per tutti:</p>
       <div class="row">
         <button class="btn small" id="cf-all-cloud">☁️ Usa il cloud per tutti</button>
         <button class="btn small" id="cf-all-mine">📱 Tieni le mie per tutti</button>
       </div>
     </div>` : '';
  box.innerHTML = `
     <p class="hint">Stato: <b>${esc(stato)}</b> · Ruolo: <b>${esc(ruolo)}</b> · Ultimo sync: ${esc(last)}${st.lastError ? ` · <span style="color:var(--danger)">${esc(st.lastError)}</span>` : ''}</p>
     ${conflictBox}
     <div class="row">
       <button class="btn" id="sync-now" ${st.online ? '' : 'disabled'}>↻ Sincronizza ora</button>
       ${st.role === 'editor' ? `<button class="btn" id="sync-push">⬆︎ Carica la mia libreria</button>` : ''}
       <button class="btn ghost" id="sync-logout">Esci</button>
       <button class="btn ghost danger" id="sync-off">Disattiva</button>
     </div>`;
  box.querySelector('#sync-now').onclick = () => sync.syncNow();
  box.querySelector('#sync-off').onclick = async () => { await sync.disableSync(); toast('Sincronizzazione disattivata'); };
  box.querySelector('#sync-logout').onclick = async () => { await sync.signOut(); toast('Uscito'); };
  const resolveAll = async (choice) => {
    const msg = choice === 'cloud'
      ? `Usare la versione del cloud per ${conflicted.length} brani? Le modifiche locali a questi brani andranno perse.`
      : `Tenere la tua versione per ${conflicted.length} brani?` + (st.role === 'editor' ? ' Verranno caricate per tutti.' : '');
    if (!confirm(msg)) return;
    for (const x of conflicted) await sync.resolveConflict(x.id, choice);
    await refreshData();
    toast('Conflitti risolti: ' + conflicted.length);
    renderSyncBox(box);
  };
  const cfc = box.querySelector('#cf-all-cloud'); if (cfc) cfc.onclick = () => resolveAll('cloud');
  const cfm = box.querySelector('#cf-all-mine');  if (cfm) cfm.onclick = () => resolveAll('mine');
  const push = box.querySelector('#sync-push');
  if (push) push.onclick = async () => {
    push.disabled = true; const label = push.textContent; push.textContent = 'Carico…';
    try {
      const n = await sync.pushAll((i,t) => { push.textContent = `Controllo… ${i}/${t}`; }, { phase: 1, phases: 1, standalone: true });
      toast(n > 0 ? ('Caricati ' + n + ' elementi modificati') : 'Già tutto sincronizzato: niente da caricare');
    } catch(e){
      alert('Caricamento fallito: ' + (e.code || e.message) + '\n(Serve essere editor autorizzato e le regole pubblicate.)');
    } finally { push.disabled = false; push.textContent = label; renderSyncBox(box); }
  };
}

/* ---- Barra di caricamento della sincronizzazione ----
   In basso a destra, sopra ogni schermata tranne FULLpage/scaletta in esecuzione.
   Compare solo se il sync dura più di un attimo (niente lampeggi per quelli
   rapidi); a fine lavoro mostra «completata» al 100% e poi sparisce. */
function setupSyncBar(){
  if (document.getElementById('syncbar')) return;
  const el = document.createElement('div');
  el.id = 'syncbar'; el.className = 'syncbar'; el.hidden = true;
  el.setAttribute('role', 'progressbar'); el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', '100');
  el.innerHTML = `<div class="sb-text"><span class="sb-label"></span><b class="sb-pct"></b></div>
    <div class="sb-track"><div class="sb-fill"></div></div>`;
  document.body.appendChild(el);
  const label = el.querySelector('.sb-label'), pct = el.querySelector('.sb-pct'), fill = el.querySelector('.sb-fill');
  let showTimer = null, hideTimer = null, last = null, frame = 0;
  const paint = () => {
    frame = 0;
    const p = last; if (!p) return;
    const v = Math.round(p.frac * 100);
    fill.style.width = v + '%';
    pct.textContent = v + '%';
    el.setAttribute('aria-valuenow', String(v));
    el.classList.toggle('done', !!p.finished);
    label.textContent = p.finished ? '✓ ' + p.label
      : `↻ ${p.phases > 1 ? p.phase + '/' + p.phases + ' · ' : ''}${p.label}${p.total > 1 ? ` · ${p.done} di ${p.total}` : ''}`;
  };
  sync.onSyncProgress(p => {
    if (p){
      clearTimeout(hideTimer); hideTimer = null;
      last = p;
      if (p.finished){
        clearTimeout(showTimer); showTimer = null;
        if (!el.hidden){ paint(); hideTimer = setTimeout(() => { el.hidden = true; }, 1500); }
        return;
      }
      if (el.hidden && !showTimer) showTimer = setTimeout(() => { showTimer = null; if (last && !last.finished){ el.hidden = false; paint(); } }, 400);
      if (!el.hidden && !frame) frame = requestAnimationFrame(paint);
    } else {
      // null: sync finito (dopo «completata») o interrotto da un errore.
      clearTimeout(showTimer); showTimer = null;
      if (!(last && last.finished)) el.hidden = true;
      last = null;
    }
  });
}

/* ---- Pannello admin: gestione richieste di invito e membri (solo admin) ---- */
function renderAdminBox(box, st){
  if (!box) return;
  st = st || sync.syncState();
  if (!st.isAdmin){ box.innerHTML = ''; delete box.dataset.init; return; }
  if (box.dataset.init) return;   // già costruito per questo elemento
  box.dataset.init = '1';
  box.innerHTML = `
      <div class="sep"></div>
      <h2 style="font-size:17px">Gestione accessi (admin)</h2>
      <p class="hint">Approva chi ha chiesto l'invito o aggiungi un membro. Chi approvi riceve un'email per impostare la password.</p>
      <div class="row">
        <button class="btn" id="adm-refresh">↻ Aggiorna richieste</button>
      </div>
      <div id="adm-reqs"><p class="hint">—</p></div>
      <h3 style="font-size:15px;margin-top:14px">Aggiungi un membro a mano</h3>
      <div class="row">
        <input class="input" id="adm-email" type="email" placeholder="email del collega" style="flex:1;min-width:180px">
        <button class="btn" id="adm-add-v">Aggiungi viewer</button>
        <button class="btn" id="adm-add-e">Aggiungi editor</button>
      </div>
      <p class="hint" id="adm-msg"></p>
      <h3 style="font-size:15px;margin-top:14px">Membri attuali</h3>
      <div id="adm-members"><p class="hint">—</p></div>
      <div class="sep"></div>
      <h3 style="font-size:15px">Repertori sul cloud</h3>
      <p class="hint">Elimina i repertori condivisi (es. quelli vuoti rimasti). Sparisce per tutti al prossimo sync.</p>
      <div class="row">
        <button class="btn" id="adm-sl-refresh">↻ Aggiorna repertori cloud</button>
        <button class="btn ghost danger" id="adm-sl-empty">🧹 Elimina tutti i vuoti (0 brani)</button>
      </div>
      <div id="adm-setlists"><p class="hint">—</p></div>
      <div class="sep"></div>
      <h3 style="font-size:15px">🛟 Ripristina la band da un backup</h3>
      <p class="hint">Riporta sul database della band testo e dati dei brani (e l'ordine dei repertori)
        di un file di backup. Prima viene salvata una copia dello stato attuale. Le modifiche fatte
        dopo quel backup andranno perse. I brani eliminati si recuperano dal cestino qui sotto.</p>
      <div class="row"><button class="btn" id="adm-restore">🛟 Scegli il backup…</button></div>
      <p class="hint" id="adm-restore-msg"></p>
      <div class="sep"></div>
      <h3 style="font-size:15px">♻️ Cestino brani</h3>
      <p class="hint">Brani eliminati dall'archivio condiviso. «Ripristina» li riporta a tutta la band
        (testo, dati e spartiti compresi) al prossimo sync.</p>
      <div class="row"><button class="btn" id="adm-trash">↻ Mostra brani eliminati</button></div>
      <div id="adm-trashlist"><p class="hint">—</p></div>`;
    box.querySelector('#adm-refresh').onclick = () => loadAdminLists(box);
    box.querySelector('#adm-sl-refresh').onclick = () => loadCloudSetlists(box);
    box.querySelector('#adm-sl-empty').onclick = () => deleteEmptyCloudSetlists(box);
    box.querySelector('#adm-trash').onclick = () => loadTrash(box);
    box.querySelector('#adm-restore').onclick = () => restoreBandFlow(box);
    const addv = box.querySelector('#adm-add-v');
    const adde = box.querySelector('#adm-add-e');
    const doAdd = async (role) => {
      const email = box.querySelector('#adm-email').value.trim();
      await approveFlow(box, email, role, null);
    };
  addv.onclick = () => doAdd('viewer');
  adde.onclick = () => doAdd('editor');
  loadAdminLists(box);
}

async function approveFlow(box, email, role, reqId){
  const msg = box.querySelector('#adm-msg');
  if (!email){ msg.style.color = 'var(--danger)'; msg.textContent = 'Inserisci un\'email.'; return; }
  msg.style.color = 'var(--muted)'; msg.textContent = 'Salvo il ruolo…';
  try {
    const r = await sync.approveMember(email, role);
    if (reqId){ try { await sync.deleteInviteRequest(reqId); } catch(e){} }
    msg.style.color = 'var(--muted)';
    let t = `✓ ${email} abilitato come ${r.role === 'editor' ? 'Editor' : 'Viewer'}.`;
    if (r.emailed) t += ' Email per impostare la password inviata.';
    else t += ' (Email NON inviata' + (r.note ? ': ' + r.note : '') + '. Se non ha già una password, impostagliela dalla Console Firebase → Authentication.)';
    msg.textContent = t;
    const inp = box.querySelector('#adm-email'); if (inp) inp.value = '';
    loadAdminLists(box);
  } catch(e){
    msg.style.color = 'var(--danger)';
    msg.textContent = 'Errore: ' + (e.message || e.code);
  }
}

async function loadAdminLists(box){
  const reqs = box.querySelector('#adm-reqs');
  const mem = box.querySelector('#adm-members');
  if (reqs) reqs.innerHTML = '<p class="hint">Carico…</p>';
  try {
    const list = await sync.listInviteRequests();
    if (!list.length){ reqs.innerHTML = '<p class="hint">Nessuna richiesta in attesa.</p>'; }
    else {
      reqs.innerHTML = list.map(r => `
        <div class="admrow" data-id="${esc(r.id)}">
          <div><b>${esc(r.name || '(senza nome)')}</b> · ${esc(r.email)}${r.createdAt ? ` · <span class="hint">${esc(r.createdAt.toLocaleDateString())}</span>` : ''}
          ${r.note ? `<div class="hint">${esc(r.note)}</div>` : ''}
          <div class="hint" style="margin-top:4px">⏳ In attesa — approva assegnando un ruolo:</div></div>
          <div class="row">
            <button class="btn small" data-act="v" title="Approva con accesso in sola lettura">✓ Approva come Viewer</button>
            <button class="btn small" data-act="e" title="Approva con permesso di modifica">✓ Approva come Editor</button>
            <button class="btn small ghost danger" data-act="del">Rifiuta</button>
          </div>
        </div>`).join('');
      reqs.querySelectorAll('.admrow').forEach(rowEl => {
        const id = rowEl.dataset.id;
        const r = list.find(x => x.id === id);
        rowEl.querySelector('[data-act="v"]').onclick = () => approveFlow(box, r.email, 'viewer', id);
        rowEl.querySelector('[data-act="e"]').onclick = () => approveFlow(box, r.email, 'editor', id);
        rowEl.querySelector('[data-act="del"]').onclick = async () => {
          if (!confirm('Rifiutare ed eliminare questa richiesta di invito?')) return;
          try { await sync.deleteInviteRequest(id); loadAdminLists(box); } catch(e){ alert('Errore: ' + (e.message||e.code)); }
        };
      });
    }
  } catch(e){ if (reqs) reqs.innerHTML = `<p class="hint" style="color:var(--danger)">Impossibile leggere le richieste: ${esc(e.message||e.code)}</p>`; }

  if (mem){
    mem.innerHTML = '<p class="hint">Carico…</p>';
    try {
      const list = await sync.listMembers();
      if (!list.length){ mem.innerHTML = '<p class="hint">Nessun membro oltre a te (admin).</p>'; }
      else {
        mem.innerHTML = list.map(m => `
          <div class="admrow" data-key="${esc(m.key)}">
            <div>${esc(m.email || '(email non registrata)')} · <b>${m.role==='editor' ? 'Editor (modifica)' : 'Viewer (sola lettura)'}</b></div>
            <div class="row">
              <button class="btn small ghost" data-act="toggle" data-role="${m.role==='editor'?'viewer':'editor'}">${m.role==='editor' ? '↓ Rendi Viewer' : '↑ Rendi Editor'}</button>
              <button class="btn small ghost danger" data-act="revoke">Rimuovi</button>
            </div>
          </div>`).join('');
        mem.querySelectorAll('.admrow').forEach(rowEl => {
          const key = rowEl.dataset.key;
          rowEl.querySelector('[data-act="toggle"]').onclick = async (ev) => {
            const newRole = ev.currentTarget.dataset.role;
            try { await sync.approveMember(key, newRole); loadAdminLists(box); }
            catch(e){ alert('Errore: ' + (e.message||e.code)); }
          };
          rowEl.querySelector('[data-act="revoke"]').onclick = async () => {
            if (!confirm('Rimuovere l\'accesso a questo membro?')) return;
            try { await sync.revokeMember(key); loadAdminLists(box); } catch(e){ alert('Errore: ' + (e.message||e.code)); }
          };
        });
      }
    } catch(e){ mem.innerHTML = `<p class="hint" style="color:var(--danger)">Impossibile leggere i membri: ${esc(e.message||e.code)}</p>`; }
  }
  loadCloudSetlists(box);
}

// Ripristino della band da un backup: copia di sicurezza, riepilogo, conferma, caricamento.
function restoreBandFlow(box){
  const msg = box.querySelector('#adm-restore-msg');
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); if (!Array.isArray(data.songs)) throw new Error('manca l\'elenco dei brani'); }
    catch(e){ alert('File non valido: ' + e.message); return; }
    const when = data.exported ? new Date(data.exported).toLocaleString() : 'data sconosciuta';
    if (!confirm(`Ripristinare la band dal backup del ${when} (${data.songs.length} brani)?\n\n` +
      'Prima scarico una copia dello stato attuale. Poi testo e dati dei brani tornano come nel backup per tutti.')) return;
    try {
      msg.textContent = 'Salvo una copia dello stato attuale…';
      downloadJson(await db.exportAll(), `offsong-prima-del-ripristino-${new Date().toISOString().slice(0,16).replace(':','')}.json`);
      msg.textContent = 'Ripristino in corso…';
      const r = await sync.restoreLibraryFromBackup(data);
      await refreshData();
      msg.textContent = `✅ Ripristinati ${r.restored} brani (${r.same} già uguali), ${r.setlists} repertori.` +
        (r.missing.length ? ` Non presenti (eliminati? vedi il cestino): ${r.missing.length}.` : '');
      toast('Ripristino completato');
    } catch(e){ msg.textContent = '❌ ' + (e.message || e.code); }
  };
  inp.click();
}
async function loadTrash(box){
  const el = box.querySelector('#adm-trashlist');
  el.innerHTML = '<p class="hint">Carico…</p>';
  try {
    const list = await sync.listDeletedSongs();
    if (!list.length){ el.innerHTML = '<p class="hint">Il cestino è vuoto.</p>'; return; }
    el.innerHTML = list.map(t => `<div class="row" style="align-items:center;margin:6px 0">
        <div style="flex:1;min-width:160px"><b>${esc(t.title)}</b>${t.artist ? ' · ' + esc(t.artist) : ''}
          <div class="hint">eliminato ${t.at ? new Date(t.at).toLocaleString() : '—'}${t.atts ? ' · ' + t.atts + ' spartiti' : ''}</div></div>
        <button class="btn small" data-restore="${esc(t.shareId)}">♻️ Ripristina</button></div>`).join('');
    el.querySelectorAll('[data-restore]').forEach(b => b.onclick = async () => {
      const t = list.find(x => x.shareId === b.dataset.restore);
      if (!confirm(`Ripristinare «${t.title}» per tutta la band?`)) return;
      b.disabled = true; b.textContent = 'Ripristino…';
      try { await sync.restoreSongShared(t.shareId); await refreshData(); toast('Ripristinato: ' + t.title); loadTrash(box); }
      catch(e){ alert('Errore: ' + (e.message || e.code)); b.disabled = false; b.textContent = '♻️ Ripristina'; }
    });
  } catch(e){ el.innerHTML = `<p class="hint" style="color:var(--danger)">Impossibile leggere il cestino: ${esc(e.message || e.code)}</p>`; }
}
async function loadCloudSetlists(box){
  const el = box.querySelector('#adm-setlists');
  if (!el) return;
  if (!sync.syncState().isAdmin){ el.innerHTML = ''; return; }   // sicurezza: solo admin
  el.innerHTML = '<p class="hint">Carico…</p>';
  try {
    const list = await sync.listCloudSetlists();
    const live = list.filter(x => !x.deleted);
    if (!live.length){ el.innerHTML = '<p class="hint">Nessun repertorio sul cloud.</p>'; return; }
    el.innerHTML = live.map(s => `
      <div class="admrow" data-id="${esc(s.id)}" data-name="${esc(s.name)}">
        <div><b>${esc(s.name)}</b> · <span class="hint">${s.count} brani</span></div>
        <div class="row"><button class="btn small ghost danger" data-act="delsl">Elimina per tutti</button></div>
      </div>`).join('');
    el.querySelectorAll('.admrow').forEach(rowEl => {
      rowEl.querySelector('[data-act="delsl"]').onclick = async () => {
        const id = rowEl.dataset.id, name = rowEl.dataset.name;
        if (!confirm('Eliminare il repertorio «' + name + '» per TUTTI (anche in locale, al prossimo sync)?')) return;
        try {
          await sync.deleteSetlistShared(id, name);
          // rimuovi solo la copia locale con QUESTO shareId (non gli omonimi)
          for (const s of state.setlists){ if (s.shareId === id) await db.deleteSetlist(s.id); }
          await refreshData(); loadCloudSetlists(box);
        } catch(e){ alert('Errore: ' + (e.message||e.code)); }
      };
    });
  } catch(e){ el.innerHTML = `<p class="hint" style="color:var(--danger)">Impossibile leggere i repertori: ${esc(e.message||e.code)}</p>`; }
}

async function deleteEmptyCloudSetlists(box){
  if (!sync.syncState().isAdmin){ alert('Solo l\'admin può eliminare dall\'archivio condiviso.'); return; }
  const btn = box.querySelector('#adm-sl-empty');
  try {
    const list = await sync.listCloudSetlists();
    const empties = list.filter(x => !x.deleted && (x.count || 0) === 0);
    if (!empties.length){ alert('Nessun repertorio vuoto da eliminare.'); return; }
    if (!confirm('Eliminare per TUTTI i ' + empties.length + ' repertori vuoti (0 brani)? Quelli con dei brani NON vengono toccati.')) return;
    if (btn){ btn.disabled = true; btn.textContent = 'Elimino…'; }
    const ids = empties.map(x => x.id);
    for (const s of empties){
      try { await sync.deleteSetlistShared(s.id, s.name); } catch(e){ /* continua */ }
    }
    // rimuovi le copie locali con quegli shareId
    for (const s of state.setlists){ if (ids.includes(s.shareId)) await db.deleteSetlist(s.id); }
    await refreshData();
  } catch(e){ alert('Errore: ' + (e.message||e.code)); }
  finally { if (btn){ btn.disabled = false; btn.textContent = '🧹 Elimina tutti i vuoti (0 brani)'; } loadCloudSetlists(box); }
}

/* ---- Scelta ruolo alla prima apertura ---- */
function askRole(){
  const ov = document.createElement('div');
  ov.className = 'perform';
  ov.style.justifyContent = 'center';
  ov.innerHTML = `<div style="margin:auto;max-width:420px;padding:28px;text-align:center">
     <img src="logos/logo-horizontal-sm.png" alt="OFFsong" style="height:64px;width:auto;margin-bottom:14px">
     <h2 style="margin:0 0 6px">Come usi OFFsong?</h2>
     <p class="hint" style="margin-bottom:22px">Scegli cosa aprire di default. Potrai cambiarlo nelle Impostazioni.</p>
     <div class="row" style="justify-content:center">
       <button class="btn primary" data-r="cantante" style="min-width:150px">🎤 Cantante<br><small>testo + accordi</small></button>
       <button class="btn" data-r="musicista" style="min-width:150px">🎷 Musicista<br><small>PDF / spartito</small></button>
     </div></div>`;
  document.body.appendChild(ov);
  ov.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
    state.prefs.role = b.dataset.r; savePrefs(); ov.remove();
    if (state.view === 'song') { state.songViewKey = defaultViewKey(state.currentSong); render(); }
  });
}

// Importa un brano passato via URL: #import=<testo urlencoded>
// (usato dalla scorciatoia iOS "Importa in OFFsong" dal menu Condividi).
async function importFromUrl(){
  const h = location.hash || '';
  // Formato strutturato (QR / link): #song=<base64 JSON>
  const ms = h.match(/[#&]song=([^&]+)/);
  if (ms){
    try {
      const compact = JSON.parse(b64dec(decodeURIComponent(ms[1])));
      history.replaceState(null, '', location.pathname + location.search);
      const res = await db.mergeSong({
        shareId: compact.sid || undefined,
        title: compact.t || 'Nuovo brano', artist: compact.a || '',
        key: compact.k || '', bpm: compact.b || null, capo: compact.c || 0, transpose: 0,
        tags: compact.tg || [], media: [], body: compact.body || ''
      });
      await refreshData();
      openSong(res.song.id);
      toast(res.action === 'created' ? 'Brano aggiunto dal QR' : 'Brano già presente (aggiornato)');
      return;
    } catch(e){ /* non valido: provo il formato testo */ }
  }
  const m = h.match(/[#&]import=([^&]+)/);
  if (!m) return;
  let txt = '';
  try { txt = decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch(e){ return; }
  history.replaceState(null, '', location.pathname + location.search);
  if (!txt.trim()) return;
  const norm = importText(txt);
  const meta = parseSong(norm).meta;
  const song = await db.putSong({
    title: meta.title || 'Nuovo brano', artist: meta.artist || meta.subtitle || '',
    key: meta.key || '', bpm: parseInt(meta.tempo,10) || null, capo: 0, transpose: 0,
    tags: [], media: [], body: norm
  });
  await refreshData();
  openSong(song.id);
  toast('Brano importato dal link');
}
function setupSongImport(){
  const inp = document.getElementById('songFile');
  inp.onchange = async () => {
    const files = [...inp.files]; inp.value = '';
    if (!files.length) return;
    let n = 0;
    for (const f of files){
      try {
        const norm = importText(await f.text());
        const meta = parseSong(norm).meta;
        const fallback = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        await db.putSong({
          title: meta.title || fallback || 'Senza titolo',
          artist: meta.artist || meta.subtitle || '',
          key: meta.key || '',
          bpm: parseInt(meta.tempo, 10) || null,
          capo: parseInt(meta.capo, 10) || 0,
          transpose: 0,
          tags: [], media: [],
          body: norm
        });
        n++;
      } catch(e){ console.error('import fallito:', f.name, e); }
    }
    await refreshData(); render();
    toast(n === 1 ? 'Importato 1 brano' : `Importati ${n} brani`);
  };
}

/* ------------------------------ nav --------------------------------- */
function bindNav(){
  $app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { state.view = b.dataset.go; render(); });
}

/* --------------------------- seed + init ---------------------------- */
async function seedIfEmpty(){
  if (await db.count() > 0) return;
  const samples = [
    { title:'Amazing Grace', artist:'Tradizionale', key:'G', bpm:72,
      body:`{key: G}
{soc}
[G]Amazing [G7]grace how [C]sweet the [G]sound
That saved a [G]wretch like [D]me
I [G]once was [G7]lost but [C]now am [G]found
Was [G]blind but [D]now I [G]see
{eoc}` },
    { title:'Esempio — Giro di Do', artist:'OFFsong', key:'C', bpm:120,
      body:`{c: Ritornello}
[C]Questo è un e[G]sempio di [Am]come appaiono gli ac[F]cordi
[C]sopra le pa[G]role, prova a tras[F]porre e usare il [C]capo.` }
  ];
  for (const s of samples) await db.putSong(s);
}

/* Converte in MAIUSCOLO i titoli già in libreria. Gira UNA volta sola
   (flag durevole), e tocca solo i brani che non sono già maiuscoli: così la
   sincronizzazione ricarica soltanto quei pochi, senza sprecare quota. */
async function uppercaseTitlesOnce(){
  try {
    if (await db.getPref('titlesUppercased', false)) return 0;
    const songs = await db.allSongs();
    let n = 0;
    for (const s of songs){
      const up = (s.title || '').toUpperCase();
      if (s.title !== up){ s.title = up; await db.putSong(s); n++; }
    }
    await db.setPref('titlesUppercased', true);
    return n;
  } catch(e){ return 0; }
}

async function init(){
  try {
    state.prefs = await db.getPref('prefs', state.prefs) || state.prefs;
  } catch(e){ /* usa default */ }
  state.prefs.chordsVisible = true;   // accordi sempre visibili (niente più toggle)
  applyPrefs();
  if (GIG) await loadGigLibrary();    // modalità palco: la libreria arriva dal cervello
  await seedIfEmpty();
  const upN = await uppercaseTitlesOnce();   // converte in MAIUSCOLO i titoli già inseriti (una volta)
  await refreshData();
  setupImport();
  setupBpmImport();
  setupSongImport();
  setupShareImport();
  setupScoreImport();
  render();
  if (upN) toast(`${upN} titoli convertiti in MAIUSCOLO`);
  await importFromUrl();
  // Se l'app è già aperta e si apre un link #song=/#import=, importa senza ricaricare.
  window.addEventListener('hashchange', () => { importFromUrl(); });
  if (!state.prefs.role) askRole();

  // Sincronizzazione online: aggiorna il riquadro Impostazioni ad ogni cambio di stato,
  // ridisegna la libreria quando arrivano dati dal cloud, e riavvia il sync se era attivo.
  setupSyncBar();
  sync.onSyncState(st => {
    const box = document.getElementById('syncbox');
    if (box) renderSyncBox(box, st);
    const abox = document.getElementById('adminbox');
    if (abox) renderAdminBox(abox, st);
    if (st && st.dataChanged) refreshData().then(render);
  });
  // "Notifica alla band": in modalità palco (offline) via SSE dal cervello;
  // altrimenti via Firebase quando sei online e loggato.
  if (GIG){
    startGigLive();
    setupGigImage();   // pulsante 📷 per mandare uno screenshot a tutta la band
  } else {
    sync.onLiveSignal(sig => showLiveSignal(sig));
    sync.initSyncIfEnabled().catch(() => { /* il cloud è opzionale: l'app resta offline */ });
  }

  if ('serviceWorker' in navigator){
    try { await navigator.serviceWorker.register('./sw.js'); } catch(e){ /* offline fallback non critico */ }
  }
}
init();
