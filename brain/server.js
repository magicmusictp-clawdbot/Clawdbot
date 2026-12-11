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
   Nessuna dipendenza: solo Node.js.
   ========================================================================= */
'use strict';
const http = require('http');
const fs   = require('fs');
const path = require('path');
const os   = require('os');

const PORT = parseInt(process.env.PORT || '8080', 10);
// Radice dei file dell'app: il "docs/" del progetto (accanto a questa cartella).
const ROOT = fs.existsSync(path.join(__dirname, '..', 'docs', 'index.html'))
  ? path.join(__dirname, '..', 'docs')
  : path.join(__dirname, 'www');
const LIB = path.join(ROOT, 'library.json');   // la libreria servita agli iPad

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

const ADMIN_PAGE = `<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>OFFsong — Cervello (admin)</title>
<style>body{font-family:system-ui,sans-serif;max-width:620px;margin:24px auto;padding:0 16px;line-height:1.5}
h1{font-size:20px}.b{background:#e4121f;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-weight:700;font-size:16px}
.card{border:1px solid #ddd;border-radius:14px;padding:16px;margin:14px 0}code{background:#f2f2f5;padding:2px 6px;border-radius:6px}
#msg{font-weight:700}</style></head><body>
<h1>🧠 OFFsong — Cervello di palco</h1>
<div class="card">
  <p>Carica qui la <b>libreria dei brani</b> (il file di backup <code>.offsong.json</code> esportato dall'app dalle Impostazioni → Esporta backup). Gli iPad la scaricheranno da questo cervello.</p>
  <input type="file" id="f" accept=".json,.offsong.json,application/json"><br><br>
  <button class="b" id="go">Carica libreria sul cervello</button>
  <p id="msg"></p>
</div>
<div class="card">
  <p>Gli iPad, durante la serata, aprono: <b id="url"></b></p>
  <p>(aggiungilo alla schermata Home per comodità)</p>
</div>
<script>
document.getElementById('url').textContent = location.origin;
document.getElementById('go').onclick = async () => {
  const f = document.getElementById('f').files[0];
  const m = document.getElementById('msg');
  if (!f){ m.textContent = 'Scegli prima un file.'; return; }
  m.textContent = 'Carico…';
  try {
    const text = await f.text();
    JSON.parse(text); // valida
    const r = await fetch('/admin/upload', { method:'POST', headers:{'Content-Type':'application/json'}, body:text });
    m.textContent = r.ok ? '✅ Libreria caricata! Gli iPad la prenderanno al prossimo avvio.' : '❌ Errore nel caricamento.';
  } catch(e){ m.textContent = '❌ File non valido: ' + e.message; }
};
</script></body></html>`;

const server = http.createServer((req, res) => {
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

  // --- Pagina admin per caricare la libreria ---
  if (p === '/admin' && req.method === 'GET'){
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(ADMIN_PAGE);
    return;
  }
  if (p === '/admin/upload' && req.method === 'POST'){
    readBody(req, 64 * 1024 * 1024, (err, data) => {   // fino a 64 MB (spartiti inclusi)
      if (err){ res.writeHead(413); res.end('{"ok":false}'); return; }
      try {
        const obj = JSON.parse(data);
        if (!obj || !Array.isArray(obj.songs)) throw new Error('manca songs[]');
        if (!obj.exported) obj.exported = new Date().toISOString();
        fs.writeFileSync(LIB, JSON.stringify(obj));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"ok":true}');
      } catch(e){
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end('{"ok":false,"error":' + JSON.stringify(String(e.message || e)) + '}');
      }
    });
    return;
  }

  // --- Tutto il resto: file dell'app ---
  if (req.method === 'GET') return serveStatic(req, res);
  res.writeHead(405); res.end('405');
});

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

server.listen(PORT, '0.0.0.0', () => {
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
  console.log('\n   (Ctrl+C per fermare)\n');
});
