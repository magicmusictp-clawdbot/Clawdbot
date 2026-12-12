/* =========================================================================
   OFFsong — "Cervello" di palco (relay offline per le notifiche band).
   Gira su un telefono Android (Termux) o un PC collegato alla STESSA rete
   locale del mixer. NON serve internet.

   Cosa fa:
     1) serve l'app OFFsong in locale  ->  http://<indirizzo-del-cervello>:8080
     2) rimbalza le notifiche "🔔 band" tra i dispositivi (SSE, realtime)
     3) riceve la libreria dei brani dall'admin (/admin) e la distribuisce
        agli iPad (library.json), così ogni dispositivo la carica dal cervello

   Avvio:  node server.js        (porta 8080; cambiala con PORT=9000 node server.js)
   Password del pannello /admin (una volta, sul telefono):  node server.js --password
   Nessuna dipendenza: solo Node.js.
   ========================================================================= */
'use strict';
const http = require('http');
const fs   = require('fs');
const path = require('path');
const os   = require('os');
const auth = require('./auth.js');

const PORT = parseInt(process.env.PORT || '8080', 10);
// Radice dei file dell'app: il "docs/" del progetto (accanto a questa cartella).
const ROOT = fs.existsSync(path.join(__dirname, '..', 'docs', 'index.html'))
  ? path.join(__dirname, '..', 'docs')
  : path.join(__dirname, 'www');
const LIB = process.env.BRAIN_LIB || path.join(ROOT, 'library.json');   // la libreria servita agli iPad
// Password del pannello /admin: solo l'hash, qui (mai nel repository).
const CONFIG = process.env.BRAIN_CONFIG || path.join(__dirname, 'config.json');
const adminRecord = () => { const c = auth.loadConfig(CONFIG); return c && c.admin; };
const guard = auth.createGuard(adminRecord);

const MIME = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.webmanifest':'application/manifest+json',
  '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.gif':'image/gif',
  '.svg':'image/svg+xml', '.ico':'image/x-icon', '.webp':'image/webp',
  '.woff':'font/woff', '.woff2':'font/woff2', '.ttf':'font/ttf', '.txt':'text/plain; charset=utf-8'
};

const clients = new Set();   // connessioni SSE aperte (gli iPad in ascolto)
const images = new Map();     // id -> {buf, mime, at}  (ultime immagini inviate alla band)

function broadcast(obj){
  const line = 'data: ' + JSON.stringify(obj) + '\n\n';
  for (const res of clients){ try { res.write(line); } catch(e){} }
}
function putImage(dataUrl){
  const m = /^data:([^;]+);base64,([\s\S]*)$/.exec(dataUrl || '');
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  images.set(id, { buf, mime: m[1], at: Date.now() });
  while (images.size > 12){ images.delete(images.keys().next().value); }  // tieni solo le ultime
  return id;
}

function readBody(req, limit, cb){
  let data = ''; let aborted = false;
  req.on('data', c => {
    if (aborted) return;
    data += c;
    if (data.length > limit){ aborted = true; req.destroy(); }
  });
  req.on('end', () => { if (!aborted) cb(null, data); });
  req.on('error', e => cb(e));
}

function serveStatic(req, res){
  let pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  // Niente uscita dalla cartella radice.
  const safe = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(ROOT, safe);
  if (!file.startsWith(ROOT)){ res.writeHead(403); res.end('403'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()){
      // SPA-ish: se non esiste, torna l'app (ma non per file con estensione nota)
      if (!path.extname(file)){ return sendFile(res, path.join(ROOT, 'index.html')); }
      res.writeHead(404); res.end('404'); return;
    }
    sendFile(res, file);
  });
}
function sendFile(res, file){
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(file).on('error', () => { try { res.end(); } catch(e){} }).pipe(res);
}

const ADMIN_CSS = `body{font-family:system-ui,sans-serif;max-width:620px;margin:24px auto;padding:0 16px;line-height:1.5}
h1{font-size:20px}.b{background:#e4121f;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-weight:700;font-size:16px}
.g{background:#eee;color:#222}.card{border:1px solid #ddd;border-radius:14px;padding:16px;margin:14px 0}
code{background:#f2f2f5;padding:2px 6px;border-radius:6px}#msg{font-weight:700}
input[type=password]{font-size:18px;padding:10px;border:1px solid #ccc;border-radius:10px;width:100%;box-sizing:border-box}`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

// Pagina admin: accesso con password, poi caricamento libreria (con token CSRF).
function adminPage(csrf){
  const head = `<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>OFFsong — Cervello (admin)</title><style>${ADMIN_CSS}</style></head><body>
<h1>🧠 OFFsong — Cervello di palco</h1>`;
  if (!adminRecord()) return head + `<div class="card"><p>🔒 Il pannello è <b>chiuso</b>: manca la password.</p>
<p>Sul telefono-cervello, in Termux, ferma il cervello (Ctrl+C) ed esegui:</p>
<p><code>cd ~/Clawdbot/brain && node server.js --password</code></p><p>poi riavvialo con <code>cervello</code>.</p></div></body></html>`;
  if (!csrf) return head + `<div class="card"><p>🔒 Inserisci la password del cervello.</p>
<form id="lf"><input type="password" id="pw" autocomplete="current-password" autofocus><br><br>
<button class="b">Entra</button></form><p id="msg"></p></div>
<script>
document.getElementById('lf').onsubmit = async (e) => {
  e.preventDefault();
  const m = document.getElementById('msg'); m.textContent = 'Verifico…';
  try {
    const r = await fetch('/admin/login', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ password: document.getElementById('pw').value }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) location.reload(); else { m.textContent = '❌ ' + (j.error || 'Accesso negato.'); document.getElementById('pw').value = ''; }
  } catch(err){ m.textContent = '❌ Cervello non raggiungibile.'; }
};
</script></body></html>`;
  return head + `<div class="card">
  <p>Carica qui la <b>libreria dei brani</b> (il file di backup <code>.offsong.json</code> esportato dall'app dalle Impostazioni → Esporta backup). Gli iPad la scaricheranno da questo cervello.</p>
  <input type="file" id="f" accept=".json,.offsong.json,application/json"><br><br>
  <button class="b" id="go">Carica libreria sul cervello</button>
  <p id="msg"></p>
</div>
<div class="card">
  <p>Gli iPad, durante la serata, aprono: <b id="url"></b></p>
  <p>(aggiungilo alla schermata Home per comodità)</p>
</div>
<p><button class="b g" id="out">Esci</button> <small>L'accesso scade dopo 15 minuti di inattività.</small></p>
<script>
const CSRF = ${JSON.stringify(esc(csrf))};
document.getElementById('url').textContent = location.origin;
document.getElementById('go').onclick = async () => {
  const f = document.getElementById('f').files[0];
  const m = document.getElementById('msg');
  if (!f){ m.textContent = 'Scegli prima un file.'; return; }
  m.textContent = 'Carico…';
  try {
    const text = await f.text();
    JSON.parse(text); // valida
    const r = await fetch('/admin/upload', { method:'POST', headers:{'Content-Type':'application/json','X-CSRF-Token':CSRF}, body:text });
    if (r.status === 401){ m.textContent = '🔒 Accesso scaduto: ricarica la pagina ed entra di nuovo.'; return; }
    m.textContent = r.ok ? '✅ Libreria caricata! Gli iPad la prenderanno al prossimo avvio.' : '❌ Errore nel caricamento.';
  } catch(e){ m.textContent = '❌ File non valido: ' + e.message; }
};
document.getElementById('out').onclick = async () => {
  await fetch('/admin/logout', { method:'POST', headers:{'X-CSRF-Token':CSRF} }); location.reload();
};
</script></body></html>`;
}
function json(res, status, obj, extra = {}){
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(obj));
}

// Un errore in una richiesta non deve MAI spegnere il cervello durante la serata.
const server = http.createServer((req, res) => {
  try { handle(req, res); }
  catch(e){
    console.error('Errore richiesta ' + req.method + ' ' + req.url + ': ' + (e && e.stack || e));
    try { if (!res.headersSent) res.writeHead(500); res.end(); } catch(_){}
  }
});
function handle(req, res){
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  // --- Canale realtime (SSE): gli iPad restano in ascolto qui ---
  if (p === '/live/stream'){
    res.writeHead(200, {
      'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache',
      'Connection': 'keep-alive', 'X-Accel-Buffering': 'no'
    });
    res.write('retry: 2000\n');
    res.write(': connesso\n\n');
    clients.add(res);
    const ka = setInterval(() => { try { res.write(': ka\n\n'); } catch(e){} }, 25000);
    req.on('close', () => { clearInterval(ka); clients.delete(res); });
    return;
  }

  // --- Invio di una notifica: la rimbalza a tutti ---
  if (p === '/live/send' && req.method === 'POST'){
    readBody(req, 64 * 1024, (err, data) => {
      if (err){ res.writeHead(400); res.end('{"ok":false}'); return; }
      let m; try { m = JSON.parse(data || '{}'); } catch(e){ m = {}; }
      broadcast({
        kind: 'song',
        shareId: String(m.shareId || ''), title: String(m.title || ''),
        byName: String(m.byName || ''), from: String(m.from || ''), at: Date.now()
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
    return;
  }

  // --- Invio di un'immagine/screenshot: la tiene e avvisa tutti ---
  if (p === '/live/image' && req.method === 'POST'){
    readBody(req, 24 * 1024 * 1024, (err, data) => {   // fino a ~24 MB (foto già ridotta lato app)
      if (err){ res.writeHead(413); res.end('{"ok":false,"error":"immagine troppo grande"}'); return; }
      let m; try { m = JSON.parse(data || '{}'); } catch(e){ m = {}; }
      const id = putImage(m.dataUrl);
      if (!id){ res.writeHead(400); res.end('{"ok":false,"error":"immagine non valida"}'); return; }
      broadcast({ kind: 'image', id, byName: String(m.byName || ''), from: String(m.from || ''), at: Date.now() });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, id }));
    });
    return;
  }

  // --- Consegna di un'immagine inviata alla band ---
  if (p.startsWith('/live/image/') && req.method === 'GET'){
    const id = decodeURIComponent(p.slice('/live/image/'.length));
    const it = images.get(id);
    if (!it){ res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': it.mime || 'image/jpeg', 'Cache-Control': 'no-store' });
    res.end(it.buf);
    return;
  }

  // --- Pagina admin (protetta da password, ID06) ---
  if (p === '/admin' && req.method === 'GET'){
    const sess = guard.session(auth.cookieToken(req));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
    res.end(adminPage(sess && sess.csrf));
    return;
  }
  if (p === '/admin/login' && req.method === 'POST'){
    if (!auth.sameOrigin(req)) return json(res, 403, { ok: false, error: 'Richiesta non valida.' });
    readBody(req, 4 * 1024, (err, data) => {
      if (err) return json(res, 400, { ok: false });
      let m; try { m = JSON.parse(data || '{}'); } catch(e){ m = {}; }
      const r = guard.login(req.socket.remoteAddress || '?', m.password || '');
      if (!r.ok) return json(res, r.status, { ok: false, error: r.error });
      json(res, 200, { ok: true }, { 'Set-Cookie':
        `offsong_admin=${r.token}; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=${r.maxAge}` });
    });
    return;
  }
  if (p === '/admin/logout' && req.method === 'POST'){
    const tok = auth.cookieToken(req), sess = guard.session(tok);
    if (sess && guard.csrfOk(sess, req.headers['x-csrf-token'])) guard.logout(tok);
    return json(res, 200, { ok: true }, { 'Set-Cookie': 'offsong_admin=; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=0' });
  }
  if (p === '/admin/upload' && req.method === 'POST'){
    // Controlli PRIMA di leggere il file: senza accesso valido non si accetta niente.
    if (!auth.sameOrigin(req)){ req.resume(); return json(res, 403, { ok: false, error: 'origine non valida' }); }
    const sess = guard.session(auth.cookieToken(req));
    if (!sess){ req.resume(); return json(res, 401, { ok: false, error: 'accesso richiesto' }); }
    if (!guard.csrfOk(sess, req.headers['x-csrf-token'])){ req.resume(); return json(res, 403, { ok: false, error: 'token non valido' }); }
    readBody(req, 64 * 1024 * 1024, (err, data) => {   // fino a 64 MB (spartiti inclusi)
      if (err) return json(res, 413, { ok: false });
      try {
        const obj = JSON.parse(data);
        if (!obj || !Array.isArray(obj.songs)) throw new Error('manca songs[]');
        if (!obj.exported) obj.exported = new Date().toISOString();
        fs.writeFileSync(LIB, JSON.stringify(obj));
        json(res, 200, { ok: true });
      } catch(e){
        json(res, 400, { ok: false, error: String(e.message || e) });
      }
    });
    return;
  }

  // --- Tutto il resto: file dell'app ---
  if (req.method === 'GET') return serveStatic(req, res);
  res.writeHead(405); res.end('405');
}

function lanAddresses(){
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)){
    for (const i of ifs[name]){
      if (i.family === 'IPv4' && !i.internal) out.push(i.address);
    }
  }
  return out;
}

// --- Impostazione della password del pannello: node server.js --password ---
function setPasswordCli(){
  const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
  const lines = [];
  console.log(`\n🔒 Password del pannello /admin del cervello (almeno ${auth.MIN_LEN} caratteri).`);
  console.log('   Non è quella dell\'app né del Wi-Fi: serve solo per caricare la libreria sul cervello.\n');
  process.stdout.write('Nuova password: ');
  rl.on('line', line => {
    lines.push(line);
    if (lines.length === 1){ process.stdout.write('Ripetila: '); return; }
    rl.close();
    const [a, b] = lines;
    const bad = auth.validNewPassword(a);
    if (bad){ console.log('\n❌ Password non valida: ' + bad + '. Nulla è cambiato.'); process.exit(1); }
    if (a !== b){ console.log('\n❌ Le due password non coincidono. Nulla è cambiato.'); process.exit(1); }
    const cfg = auth.loadConfig(CONFIG) || {};
    cfg.admin = auth.hashPassword(a);
    auth.saveConfig(CONFIG, cfg);
    console.log('\n✅ Password salvata (solo come hash) in ' + CONFIG + '. Avvia il cervello con:  cervello\n');
    process.exit(0);
  });
  rl.on('close', () => { if (lines.length < 2){ console.log('\n❌ Annullato.'); process.exit(1); } });
}

if (process.argv.includes('--password')) setPasswordCli();
else server.listen(PORT, '0.0.0.0', () => {
  const ips = lanAddresses();
  console.log('\n🧠 OFFsong Cervello attivo. Serve l\'app da: ' + ROOT);
  console.log('   Porta: ' + PORT + '\n');
  if (ips.length){
    console.log('   Sugli iPad apri uno di questi indirizzi:');
    for (const ip of ips) console.log('     →  http://' + ip + ':' + PORT);
    console.log('   Admin (carica libreria):  http://' + ips[0] + ':' + PORT + '/admin');
  } else {
    console.log('   Nessun indirizzo di rete trovato: collegati alla rete del mixer.');
  }
  if (!adminRecord()){
    console.log('\n   ⚠️  Pannello /admin CHIUSO: nessuna password impostata.');
    console.log('      Per caricare la libreria: Ctrl+C, poi  node server.js --password');
  }
  console.log('\n   (Ctrl+C per fermare)\n');
});
