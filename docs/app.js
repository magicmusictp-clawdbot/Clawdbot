/* =========================================================================
   app.js — Clawdbot: libreria accordi, scalette, modalità palco. Offline.
   ========================================================================= */
import { parseSong, transposeChord, transposeKey, preferFlats, autoFormat } from './chordpro.js';
import * as db from './db.js';

const $app = document.getElementById('app');

const state = {
  view: 'library',
  songs: [],
  setlists: [],
  query: '',
  songId: null,
  setlistId: null,
  perform: null,
  prefs: { theme: 'dark', fontSize: 20, chordColor: '', chordsVisible: true }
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

async function refreshData(){
  state.songs = await db.allSongs();
  state.setlists = await db.allSetlists();
}

/* --------------------- rendering foglio accordi --------------------- */
function renderSheet(song){
  const parsed = parseSong(song.body || '');
  const meta = parsed.meta;
  const transpose = song.transpose || 0;
  const capo = song.capo || 0;
  const total = transpose - capo;
  const recordKey = song.key || meta.key || '';
  const targetKey = recordKey ? transposeKey(recordKey, total, false) : '';
  const useFlats = targetKey ? preferFlats(targetKey) : false;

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
      let line = '<div class="line">';
      for (const p of ln.parts){
        const ch = p.chord ? esc(transposeChord(p.chord, total, useFlats)) : '';
        line += `<span class="pair"><span class="chord">${ch}</span><span class="lyric">${esc(p.text)}</span></span>`;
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
  if (state.view === 'library') return renderLibrary();
  if (state.view === 'song') return renderSong();
  if (state.view === 'editor') return renderEditor();
  if (state.view === 'setlists') return renderSetlists();
  if (state.view === 'setlist') return renderSetlist();
  if (state.view === 'settings') return renderSettings();
}

function topbar(title, right = ''){
  return `<div class="topbar">
    <h1>${title}</h1><div class="spacer"></div>${right}</div>`;
}

/* ---- Libreria ---- */
function renderLibrary(){
  const q = state.query.trim().toLowerCase();
  const songs = q
    ? state.songs.filter(s => (s.title||'').toLowerCase().includes(q) || (s.artist||'').toLowerCase().includes(q))
    : state.songs;
  let items = songs.map(s => `
    <div class="card" data-open="${esc(s.id)}">
      <div class="grow">
        <div class="title">${esc(s.title || 'Senza titolo')}</div>
        <div class="sub">${esc(s.artist || '—')}</div>
      </div>
      ${s.key ? `<span class="pill">${esc(s.key)}</span>` : ''}
    </div>`).join('');
  if (!songs.length){
    items = `<div class="empty"><div class="big">🎵</div>
      ${q ? 'Nessun risultato.' : 'Libreria vuota. Tocca <b>+ Nuovo</b> per aggiungere un brano,<br>oppure importa un backup dalle Impostazioni.'}</div>`;
  }
  $app.innerHTML = topbar(`Clawdbot <span class="brand-dot">●</span>`,
    `<button class="btn ghost sq" data-go="setlists" title="Scalette">📋</button>
     <button class="btn ghost sq" data-go="settings" title="Impostazioni">⚙️</button>
     <button class="btn primary small" data-new="1">+ Nuovo</button>`) +
    `<div class="content">
       <div class="searchbar">
         <input class="input" id="q" placeholder="Cerca per titolo o artista…" value="${esc(state.query)}">
       </div>
       <div class="list">${items}</div>
     </div>`;

  const qi = document.getElementById('q');
  qi.oninput = () => { state.query = qi.value; const list = $app.querySelector('.list');
    // ri-render solo la lista per non perdere il focus
    renderLibraryList(list); };
  bindNav();
  $app.querySelectorAll('[data-open]').forEach(c => c.onclick = () => openSong(c.dataset.open));
  $app.querySelector('[data-new]').onclick = () => openEditor(null);
}
function renderLibraryList(list){
  const q = state.query.trim().toLowerCase();
  const songs = q
    ? state.songs.filter(s => (s.title||'').toLowerCase().includes(q) || (s.artist||'').toLowerCase().includes(q))
    : state.songs;
  list.innerHTML = songs.length ? songs.map(s => `
    <div class="card" data-open="${esc(s.id)}">
      <div class="grow"><div class="title">${esc(s.title||'Senza titolo')}</div>
      <div class="sub">${esc(s.artist||'—')}</div></div>
      ${s.key ? `<span class="pill">${esc(s.key)}</span>` : ''}</div>`).join('')
    : `<div class="empty">Nessun risultato.</div>`;
  list.querySelectorAll('[data-open]').forEach(c => c.onclick = () => openSong(c.dataset.open));
}

/* ---- Visualizza brano ---- */
async function openSong(id){
  state.songId = id; state.view = 'song';
  state.currentSong = await db.getSong(id);
  render();
}
function renderSong(){
  const song = state.currentSong;
  if (!song){ state.view='library'; return render(); }
  const { html, targetKey } = renderSheet(song);
  const t = song.transpose || 0, capo = song.capo || 0;
  $app.innerHTML = topbar(
    `<button class="btn ghost sq" data-go="library">‹</button>`,
    `<button class="btn ghost sq" data-edit="1" title="Modifica">✏️</button>
     <button class="btn primary small" data-perform="1">▶ Esegui</button>`) +
   `<div class="content">
     <div class="songhead">
       <div class="t">${esc(song.title || 'Senza titolo')}</div>
       ${song.artist ? `<div class="a">${esc(song.artist)}</div>` : ''}
       ${song.bpm ? `<div class="tempo" id="tempoDot" title="Tocca per ripetere il conteggio"><span class="dot"></span><span class="bpmlbl">♩ = ${song.bpm}</span></div>` : ''}
     </div>
     <div class="controls">
       <div class="ctl"><span class="lbl">Tono</span>
         <button class="btn sq small" data-tr="-1">–</button>
         <span class="val keytag">${targetKey || (t>0?'+'+t:t)}</span>
         <button class="btn sq small" data-tr="1">+</button>
       </div>
       <div class="ctl"><span class="lbl">Capo</span>
         <button class="btn sq small" data-capo="-1">–</button>
         <span class="val">${capo}</span>
         <button class="btn sq small" data-capo="1">+</button>
       </div>
       <button class="btn small" data-reset="1">Reset</button>
       <div class="spacer" style="flex:1"></div>
       <button class="btn small" data-toggle-chords="1" aria-pressed="${state.prefs.chordsVisible}">${state.prefs.chordsVisible?'Accordi: ON':'Accordi: OFF'}</button>
     </div>
     <div class="sheet ${state.prefs.chordsVisible?'':'chords-hidden'}">${html}</div>
   </div>`;
  bindNav();
  $app.querySelector('[data-edit]').onclick = () => openEditor(song.id);
  $app.querySelector('[data-perform]').onclick = () => startPerform([song], 0);
  $app.querySelector('[data-tr="-1"]').onclick = () => adjust('transpose', -1);
  $app.querySelector('[data-tr="1"]').onclick = () => adjust('transpose', 1);
  $app.querySelector('[data-capo="-1"]').onclick = () => adjust('capo', -1);
  $app.querySelector('[data-capo="1"]').onclick = () => adjust('capo', 1);
  $app.querySelector('[data-reset]').onclick = async () => {
    song.transpose = 0; song.capo = 0; await db.putSong(song); render();
  };
  $app.querySelector('[data-toggle-chords]').onclick = () => {
    state.prefs.chordsVisible = !state.prefs.chordsVisible; savePrefs(); render();
  };
  if (song.bpm){
    const tEl = $app.querySelector('#tempoDot');
    startPulse(tEl.querySelector('.dot'), song.bpm);
    tEl.onclick = () => startPulse(tEl.querySelector('.dot'), song.bpm);
  }
}
async function adjust(field, delta){
  const song = state.currentSong;
  song[field] = (song[field] || 0) + delta;
  if (field === 'capo') song.capo = Math.max(0, Math.min(11, song.capo));
  await db.putSong(song);
  render();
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
  state.editing = id ? await db.getSong(id) : { title:'', artist:'', key:'', body:'', capo:0, transpose:0 };
  render();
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
     <label class="field"><span>Artista</span>
       <input class="input" id="e-artist" value="${esc(s.artist||'')}"></label>
     <label class="field"><span>Testo con accordi (formato ChordPro: <code>[C]</code> davanti alla sillaba)</span>
       <textarea class="input" id="e-body" placeholder="Incolla qui testo e accordi e tocca «Auto-formatta».">${esc(s.body||'')}</textarea>
     </label>
     <div class="row">
       <button class="btn" data-auto="1">✨ Auto-formatta accordi</button>
       <span class="hint" style="flex:1;min-width:150px">Trasforma «accordi sopra il testo» nel formato con <code>[accordi]</code> incorporati.</span>
     </div>
   </div>`;
  document.getElementById('importFile'); // noop
  $app.querySelector('[data-cancel]').onclick = () => { state.view = s.id?'song':'library'; if(s.id){ openSong(s.id);} else render(); };
  $app.querySelector('[data-save]').onclick = saveEditor;
  $app.querySelector('[data-auto]').onclick = () => {
    const ta = document.getElementById('e-body');
    ta.value = autoFormat(ta.value);
    toast('Accordi formattati');
  };
  const del = $app.querySelector('[data-del]');
  if (del) del.onclick = async () => {
    if (!confirm('Eliminare questo brano?')) return;
    await db.deleteSong(s.id); await refreshData();
    state.view = 'library'; render(); toast('Brano eliminato');
  };
}
async function saveEditor(){
  const s = state.editing;
  const body = document.getElementById('e-body').value;
  const parsed = parseSong(body);
  s.body = body;
  s.title = document.getElementById('e-title').value.trim() || parsed.meta.title || 'Senza titolo';
  s.artist = document.getElementById('e-artist').value.trim() || parsed.meta.artist || '';
  s.key = document.getElementById('e-key').value.trim() || parsed.meta.key || '';
  const bpmv = parseInt(document.getElementById('e-bpm').value, 10);
  s.bpm = (Number.isFinite(bpmv) && bpmv > 0) ? bpmv : (parseInt(parsed.meta.tempo, 10) || null);
  if (s.capo == null) s.capo = parsed.meta.capo ? parseInt(parsed.meta.capo,10)||0 : 0;
  await db.putSong(s);
  await refreshData();
  openSong(s.id);
  toast('Salvato');
}

/* ---- Scalette ---- */
function renderSetlists(){
  const items = state.setlists.length ? state.setlists.map(sl => `
    <div class="card" data-sl="${esc(sl.id)}">
      <div class="grow"><div class="title">${esc(sl.name)}</div>
      <div class="sub">${(sl.songIds||[]).length} brani</div></div>
      <span class="pill">▶</span></div>`).join('')
    : `<div class="empty"><div class="big">📋</div>Nessuna scaletta. Creane una per la serata.</div>`;
  $app.innerHTML = topbar(
    `<button class="btn ghost sq" data-go="library">‹</button> Scalette`,
    `<button class="btn primary small" data-newsl="1">+ Nuova</button>`) +
    `<div class="content"><div class="list">${items}</div></div>`;
  bindNav();
  $app.querySelector('[data-newsl]').onclick = async () => {
    const name = prompt('Nome della scaletta:', 'Serata ' + new Date().toLocaleDateString('it-IT'));
    if (!name) return;
    const sl = await db.putSetlist({ name, songIds: [] });
    await refreshData(); state.setlistId = sl.id; state.view = 'setlist'; render();
  };
  $app.querySelectorAll('[data-sl]').forEach(c => c.onclick = () => { state.setlistId = c.dataset.sl; state.view='setlist'; render(); });
}

function renderSetlist(){
  const sl = state.setlists.find(x => x.id === state.setlistId);
  if (!sl){ state.view='setlists'; return render(); }
  const songs = (sl.songIds||[]).map(id => state.songs.find(s => s.id === id)).filter(Boolean);
  const rows = songs.length ? songs.map((s,i) => `
    <div class="card">
      <span class="posbadge">${i+1}</span>
      <div class="grow"><div class="title">${esc(s.title||'Senza titolo')}</div>
      <div class="sub">${esc(s.artist||'—')}</div></div>
      <button class="btn ghost sq small" data-up="${i}">▲</button>
      <button class="btn ghost sq small" data-down="${i}">▼</button>
      <button class="btn ghost sq small danger" data-rm="${s.id}">✕</button>
    </div>`).join('')
    : `<div class="empty">Scaletta vuota. Aggiungi dei brani.</div>`;
  $app.innerHTML = topbar(
    `<button class="btn ghost sq" data-go="setlists">‹</button> ${esc(sl.name)}`,
    `<button class="btn small" data-add="1">+ Brani</button>
     <button class="btn primary small" data-run="1" ${songs.length?'':'disabled'}>▶ Esegui</button>`) +
    `<div class="content"><div class="list">${rows}</div>
       <div class="sep"></div>
       <div class="row"><button class="btn ghost danger small" data-delsl="1">Elimina scaletta</button>
       <button class="btn ghost small" data-rensl="1">Rinomina</button></div>
     </div>`;
  bindNav();
  $app.querySelector('[data-run]').onclick = () => startPerform(songs, 0);
  $app.querySelector('[data-add]').onclick = () => showAddPicker(sl);
  $app.querySelectorAll('[data-up]').forEach(b => b.onclick = () => moveInSetlist(sl, +b.dataset.up, -1));
  $app.querySelectorAll('[data-down]').forEach(b => b.onclick = () => moveInSetlist(sl, +b.dataset.down, +1));
  $app.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => {
    sl.songIds = sl.songIds.filter(id => id !== b.dataset.rm);
    await db.putSetlist(sl); await refreshData(); render();
  });
  $app.querySelector('[data-delsl]').onclick = async () => {
    if (!confirm('Eliminare la scaletta?')) return;
    await db.deleteSetlist(sl.id); await refreshData(); state.view='setlists'; render();
  };
  $app.querySelector('[data-rensl]').onclick = async () => {
    const n = prompt('Nuovo nome:', sl.name); if (!n) return;
    sl.name = n; await db.putSetlist(sl); await refreshData(); render();
  };
}
async function moveInSetlist(sl, i, dir){
  const j = i + dir;
  if (j < 0 || j >= sl.songIds.length) return;
  [sl.songIds[i], sl.songIds[j]] = [sl.songIds[j], sl.songIds[i]];
  await db.putSetlist(sl); await refreshData(); render();
}
function showAddPicker(sl){
  const avail = state.songs;
  const overlay = document.createElement('div');
  overlay.className = 'perform';
  overlay.innerHTML = `<div class="pbar"><div class="pt">Aggiungi brani</div>
    <button class="btn ghost small" id="pk-done">Fatto</button></div>
    <div class="scroll" style="padding:14px"><div class="list">${
      avail.map(s => {
        const inSet = sl.songIds.includes(s.id);
        return `<div class="card" data-pick="${esc(s.id)}">
          <div class="grow"><div class="title">${esc(s.title||'Senza titolo')}</div>
          <div class="sub">${esc(s.artist||'—')}</div></div>
          <span class="pill">${inSet?'✓ aggiunto':'+ aggiungi'}</span></div>`;
      }).join('') || '<div class="empty">Nessun brano in libreria.</div>'
    }</div></div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('#pk-done').onclick = () => { overlay.remove(); render(); };
  overlay.querySelectorAll('[data-pick]').forEach(c => c.onclick = async () => {
    const id = c.dataset.pick;
    if (!sl.songIds.includes(id)){ sl.songIds.push(id); }
    else { sl.songIds = sl.songIds.filter(x => x!==id); }
    await db.putSetlist(sl); await refreshData();
    const now = sl.songIds.includes(id);
    c.querySelector('.pill').textContent = now ? '✓ aggiunto' : '+ aggiungi';
  });
}

/* ---- Modalità esecuzione (palco) ---- */
let performEl = null, autoscrollTimer = null;
function startPerform(list, index){
  state.perform = { list, index, autoscroll: false, speed: 40 };
  buildPerform();
  document.addEventListener('keydown', performKey, true);
}
function buildPerform(){
  const p = state.perform;
  const song = p.list[p.index];
  const { html, targetKey } = renderSheet(song);
  if (performEl) performEl.remove();
  performEl = document.createElement('div');
  performEl.className = 'perform';
  performEl.innerHTML = `
    <div class="pbar">
      <button class="btn ghost sq" id="p-exit">✕</button>
      <div class="pt">${esc(song.title||'Senza titolo')}${targetKey?` · <span class="keytag">${esc(targetKey)}</span>`:''}</div>
      ${p.list.length>1?`<span class="posbadge">${p.index+1}/${p.list.length}</span>`:''}
      ${song.bpm?`<span class="tempo" id="p-tempo" title="Tocca per ripetere il conteggio"><span class="dot"></span><span class="bpmlbl">${song.bpm}</span></span>`:''}
      <button class="btn ghost sq" id="p-auto" title="Autoscroll">⤓</button>
    </div>
    <div class="scroll ${state.prefs.chordsVisible?'':'chords-hidden'}" id="p-scroll">
      <div class="sheet">${html}</div>
    </div>
    <div class="pbar" style="border-top:1px solid var(--border);border-bottom:0">
      <button class="btn ghost sq" id="p-prev" ${p.index===0?'disabled':''}>‹ Prec</button>
      <div class="spacer" style="flex:1;text-align:center" class="hint" id="p-speed"></div>
      <button class="btn ghost sq" id="p-next" ${p.index>=p.list.length-1?'disabled':''}>Succ ›</button>
    </div>`;
  document.body.appendChild(performEl);
  performEl.querySelector('#p-exit').onclick = closePerform;
  performEl.querySelector('#p-prev').onclick = () => gotoSong(-1);
  performEl.querySelector('#p-next').onclick = () => gotoSong(+1);
  performEl.querySelector('#p-auto').onclick = toggleAutoscroll;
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
  if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 6){ gotoSong(+1); }
  else sc.scrollBy({ top: sc.clientHeight * 0.85, behavior: 'smooth' });
}
function retreat(){
  const sc = perfScroll();
  if (sc.scrollTop <= 6){ gotoSong(-1); }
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
  if (e.key === 'Escape'){ closePerform(); e.preventDefault(); return; }
  if (FWD.has(e.key)){ advance(); e.preventDefault(); }
  else if (BACK.has(e.key)){ retreat(); e.preventDefault(); }
  else if (e.key === '+' || e.key === '='){ state.perform.speed = Math.min(100, state.perform.speed+5); if(state.perform.autoscroll) startAutoscroll(); updateSpeedLabel(); }
  else if (e.key === '-'){ state.perform.speed = Math.max(5, state.perform.speed-5); if(state.perform.autoscroll) startAutoscroll(); updateSpeedLabel(); }
}

/* ---- Impostazioni + backup ---- */
function renderSettings(){
  const p = state.prefs;
  $app.innerHTML = topbar(
    `<button class="btn ghost sq" data-go="library">‹</button> Impostazioni`) +
   `<div class="content">
     <label class="field"><span>Tema</span>
       <div class="seg" id="theme">
         <button data-theme="light" aria-pressed="${p.theme==='light'}">Chiaro</button>
         <button data-theme="dark" aria-pressed="${p.theme==='dark'}">Scuro</button>
         <button data-theme="stage" aria-pressed="${p.theme==='stage'}">Palco ◼︎</button>
       </div>
     </label>
     <label class="field"><span>Dimensione testo: <b id="fsv">${p.fontSize}px</b></span>
       <input class="range" type="range" min="14" max="40" value="${p.fontSize}" id="fs"></label>
     <label class="field"><span>Colore accordi</span>
       <input type="color" id="cc" value="${p.chordColor || '#ffcf33'}" style="width:60px;height:40px;border:none;background:none">
       <button class="btn small" id="cc-reset" style="margin-left:8px">Predefinito</button>
     </label>
     <div class="sep"></div>
     <h2 style="font-size:17px">Backup (consigliato)</h2>
     <p class="hint">Tutti i brani sono salvati <b>sul tuo iPad</b>. Esporta ogni tanto un file di backup da tenere in File o su Google Drive.</p>
     <div class="row">
       <button class="btn" id="exp">⬆︎ Esporta backup</button>
       <button class="btn" id="imp">⬇︎ Importa backup</button>
     </div>
     <div class="sep"></div>
     <h2 style="font-size:17px">Usare offline</h2>
     <p class="hint">Su iPad apri <b>Condividi → Aggiungi alla schermata Home</b>. Da lì l'app parte sempre, anche senza connessione (perfetto quando sei agganciato al WiFi del mixer).</p>
     <p class="hint">Brani in libreria: <b>${state.songs.length}</b> · Scalette: <b>${state.setlists.length}</b></p>
   </div>`;
  bindNav();
  $app.querySelectorAll('#theme button').forEach(b => b.onclick = () => {
    p.theme = b.dataset.theme; savePrefs(); render();
  });
  const fs = document.getElementById('fs');
  fs.oninput = () => { p.fontSize = +fs.value; document.getElementById('fsv').textContent = p.fontSize+'px'; applyPrefs(); };
  fs.onchange = savePrefs;
  const cc = document.getElementById('cc');
  cc.oninput = () => { p.chordColor = cc.value; applyPrefs(); };
  cc.onchange = savePrefs;
  document.getElementById('cc-reset').onclick = () => { p.chordColor=''; savePrefs(); render(); };
  document.getElementById('exp').onclick = doExport;
  document.getElementById('imp').onclick = () => document.getElementById('importFile').click();
}
async function doExport(){
  const data = await db.exportAll();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `clawdbot-backup-${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Backup esportato');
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
    { title:'Esempio — Giro di Do', artist:'Clawdbot', key:'C', bpm:120,
      body:`{c: Ritornello}
[C]Questo è un e[G]sempio di [Am]come appaiono gli ac[F]cordi
[C]sopra le pa[G]role, prova a tras[F]porre e usare il [C]capo.` }
  ];
  for (const s of samples) await db.putSong(s);
}

async function init(){
  try {
    state.prefs = await db.getPref('prefs', state.prefs) || state.prefs;
  } catch(e){ /* usa default */ }
  applyPrefs();
  await seedIfEmpty();
  await refreshData();
  setupImport();
  render();

  if ('serviceWorker' in navigator){
    try { await navigator.serviceWorker.register('./sw.js'); } catch(e){ /* offline fallback non critico */ }
  }
}
init();
