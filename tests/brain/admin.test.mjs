// Pannello /admin del cervello protetto da password (ID06, F0-6).
// Avvia il VERO brain/server.js su una porta libera, con config e libreria temporanee.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('../../brain/server.js', import.meta.url));
const DIR = mkdtempSync(join(tmpdir(), 'offsong-brain-'));
const CONFIG = join(DIR, 'config.json'), LIB = join(DIR, 'library.json');
const PW = 'prova-palco-42';
const procs = [];

function setPassword(a, b){
  return new Promise(res => {
    const p = spawn(process.execPath, [SERVER, '--password'], { env: { ...process.env, BRAIN_CONFIG: CONFIG } });
    let out = ''; p.stdout.on('data', d => out += d);
    p.stdin.end(a + '\n' + b + '\n');
    p.on('close', code => res({ code, out }));
  });
}
async function start(port, extra = {}){
  const p = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: String(port), BRAIN_CONFIG: CONFIG, BRAIN_LIB: LIB, ...extra } });
  procs.push(p);
  await new Promise((ok, ko) => { p.stdout.on('data', d => { if (/Porta:/.test(String(d))) ok(); }); p.on('exit', () => ko(new Error('server uscito'))); });
  return `http://127.0.0.1:${port}`;
}
const cookieOf = r => ((r.headers.get('set-cookie') || '').match(/offsong_admin=([a-f0-9]{64})/) || [])[1];
async function login(base, pw){
  const r = await fetch(base + '/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
  return { status: r.status, cookie: cookieOf(r), body: await r.json() };
}
async function csrfOf(base, cookie){
  const html = await (await fetch(base + '/admin', { headers: { cookie: 'offsong_admin=' + cookie } })).text();
  return (html.match(/const CSRF = "([a-f0-9]{64})"/) || [])[1];
}
const upload = (base, { cookie, csrf, origin } = {}) => fetch(base + '/admin/upload', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie: 'offsong_admin=' + cookie } : {}),
             ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...(origin ? { origin } : {}) },
  body: JSON.stringify({ app: 'offsong', songs: [{ title: 'PROVA' }] })
});

let base;
before(async () => { base = await start(18431); });
after(() => { for (const p of procs) p.kill(); rmSync(DIR, { recursive: true, force: true }); });

test('senza password impostata il pannello è chiuso e il caricamento rifiutato', async () => {
  assert.match(await (await fetch(base + '/admin')).text(), /node server\.js --password/);
  assert.equal((await login(base, 'qualsiasi')).status, 403);
  assert.equal((await upload(base)).status, 401);
  assert.equal(existsSync(LIB), false);
});

test('impostazione password: rifiuta password deboli o diverse, salva solo l\'hash', async () => {
  assert.equal((await setPassword('123', '123')).code, 1);
  assert.equal((await setPassword('123456', '123456')).code, 1);
  assert.equal((await setPassword(PW, PW + 'x')).code, 1);
  assert.equal(existsSync(CONFIG), false);
  const r = await setPassword(PW, PW);
  assert.equal(r.code, 0, r.out);
  const raw = readFileSync(CONFIG, 'utf8');
  assert.ok(!raw.includes(PW), 'la password in chiaro non deve stare nel file');
  assert.match(JSON.parse(raw).admin.algo, /scrypt/);
});

test('password errata: niente accesso; password giusta: accesso con cookie HttpOnly e SameSite', async () => {
  assert.equal((await login(base, 'sbagliata')).status, 401);
  const r = await fetch(base + '/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PW }) });
  assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Max-Age=900/);
});

test('caricamento: serve accesso, token CSRF giusto e stessa origine', async () => {
  const { cookie } = await login(base, PW);
  const csrf = await csrfOf(base, cookie);
  assert.ok(csrf);
  assert.equal((await upload(base, { csrf })).status, 401);                                    // senza cookie
  assert.equal((await upload(base, { cookie })).status, 403);                                  // senza CSRF
  assert.equal((await upload(base, { cookie, csrf: 'f'.repeat(64) })).status, 403);            // CSRF sbagliato
  assert.equal((await upload(base, { cookie, csrf, origin: 'http://evil.example' })).status, 403); // altra pagina
  assert.equal(existsSync(LIB), false);
  assert.equal((await upload(base, { cookie, csrf, origin: base })).status, 200);
  assert.equal(JSON.parse(readFileSync(LIB, 'utf8')).songs[0].title, 'PROVA');
});

test('login da un\'altra pagina rifiutato (CSRF sul login)', async () => {
  const r = await fetch(base + '/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json', origin: 'http://evil.example' }, body: JSON.stringify({ password: PW }) });
  assert.equal(r.status, 403);
});

test('uscita: il vecchio accesso non vale più', async () => {
  const { cookie } = await login(base, PW);
  const csrf = await csrfOf(base, cookie);
  await fetch(base + '/admin/logout', { method: 'POST', headers: { cookie: 'offsong_admin=' + cookie, 'X-CSRF-Token': csrf } });
  assert.equal((await upload(base, { cookie, csrf })).status, 401);
});

test('5 errori dallo stesso dispositivo: blocco, anche con la password giusta', async () => {
  const b2 = await start(18432);
  for (let i = 0; i < 5; i++) assert.equal((await login(b2, 'tentativo' + i)).status, 401);
  const r = await login(b2, PW);
  assert.equal(r.status, 429); assert.match(r.body.error, /Troppi tentativi/);
});

test('sessione breve: scade dopo il tempo di inattività', async () => {
  const b3 = await start(18433, { BRAIN_SESSION_MS: '600' });
  const { cookie } = await login(b3, PW);
  const csrf = await csrfOf(b3, cookie);
  await new Promise(r => setTimeout(r, 900));
  assert.equal((await upload(b3, { cookie, csrf })).status, 401);
});

test('le notifiche della band restano libere (nessuna password per 🔔)', async () => {
  const r = await fetch(base + '/live/send', { method: 'POST', body: JSON.stringify({ shareId: 'x', title: 'T' }) });
  assert.equal(r.status, 200);
});

test('il file della password non è raggiungibile dal sito servito', async () => {
  assert.notEqual((await fetch(base + '/config.json')).status, 200);
  assert.notEqual((await fetch(base + '/../brain/config.json')).status, 200);
});

test('una richiesta malformata non spegne il cervello', async () => {
  const r = await fetch(base + '/%E0%A4%A');
  assert.ok(r.status >= 400);
  assert.equal((await fetch(base + '/live/send', { method: 'POST', body: '{}' })).status, 200);
});
