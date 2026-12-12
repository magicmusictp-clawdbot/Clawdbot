/* =========================================================================
   OFFsong — Cervello: protezione del pannello /admin (ID06, F0-6).
   - La password NON è nel codice: si imposta sul telefono con
       node server.js --password
     e viene salvata solo come hash scrypt (con sale) in brain/config.json,
     che non va mai nel repository.
   - Sessione breve (15 minuti dall'ultima azione) con cookie HttpOnly e
     SameSite=Strict; token CSRF obbligatorio per caricare la libreria.
   - Limite ai tentativi: 5 errori per indirizzo → blocco di 15 minuti;
     30 errori in totale → blocco di 15 minuti per tutti.
   Nota: in rete locale la connessione è HTTP, non cifrata: usare solo una rete
   WPA2 fidata (quella del mixer) e mai esporre il cervello su internet.
   ========================================================================= */
'use strict';
const crypto = require('crypto');
const fs = require('fs');

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const MIN_LEN = 6;
const SESSION_MS = parseInt(process.env.BRAIN_SESSION_MS || '', 10) || 15 * 60 * 1000;
const LOCK_MS = parseInt(process.env.BRAIN_LOCK_MS || '', 10) || 15 * 60 * 1000;
const MAX_PER_IP = 5, MAX_GLOBAL = 30;

function hashPassword(pw, salt = crypto.randomBytes(16)){
  const hash = crypto.scryptSync(String(pw), salt, SCRYPT.keylen,
    { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024 });
  return { algo: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p,
           salt: salt.toString('hex'), hash: hash.toString('hex') };
}
function verifyPassword(pw, rec){
  if (!rec || rec.algo !== 'scrypt' || !rec.salt || !rec.hash) return false;
  const want = Buffer.from(rec.hash, 'hex');
  const got = crypto.scryptSync(String(pw), Buffer.from(rec.salt, 'hex'), want.length,
    { N: rec.N, r: rec.r, p: rec.p, maxmem: 64 * 1024 * 1024 });
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
function validNewPassword(pw){
  pw = String(pw || '');
  if (pw.length < MIN_LEN) return `almeno ${MIN_LEN} caratteri`;
  if (/^(.)\1+$/.test(pw) || /^(0123456789|123456|1234567|12345678|123456789|654321|password)$/i.test(pw))
    return 'troppo facile da indovinare';
  return null;
}

function loadConfig(file){
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch(e){ return null; }
}
function saveConfig(file, cfg){
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 });
}

function createGuard(getRecord, now = () => Date.now()){
  const sessions = new Map();          // token -> { exp, csrf }
  const fails = new Map();             // ip -> { n, until }
  let globalFails = [], globalUntil = 0;

  function locked(ip){
    const t = now();
    if (globalUntil > t) return Math.ceil((globalUntil - t) / 1000);
    const f = fails.get(ip);
    if (f && f.until > t) return Math.ceil((f.until - t) / 1000);
    return 0;
  }
  function fail(ip){
    const t = now();
    const f = fails.get(ip) || { n: 0, until: 0 };
    f.n++; if (f.n >= MAX_PER_IP){ f.until = t + LOCK_MS; f.n = 0; }
    fails.set(ip, f);
    globalFails = globalFails.filter(x => x > t - LOCK_MS); globalFails.push(t);
    if (globalFails.length >= MAX_GLOBAL){ globalUntil = t + LOCK_MS; globalFails = []; }
  }
  function login(ip, pw){
    const wait = locked(ip);
    if (wait) return { ok: false, status: 429, error: `Troppi tentativi: riprova tra ${Math.ceil(wait / 60)} minuti.` };
    const rec = getRecord();
    if (!rec) return { ok: false, status: 403, error: 'Password non impostata: sul cervello esegui  node server.js --password' };
    if (!verifyPassword(pw, rec)){ fail(ip); return { ok: false, status: 401, error: 'Password errata.' }; }
    fails.delete(ip);
    const token = crypto.randomBytes(32).toString('hex');
    const csrf = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { exp: now() + SESSION_MS, csrf });
    return { ok: true, token, csrf, maxAge: Math.floor(SESSION_MS / 1000) };
  }
  function session(token){
    const s = token && sessions.get(token);
    if (!s) return null;
    if (s.exp <= now()){ sessions.delete(token); return null; }
    s.exp = now() + SESSION_MS;        // 15 minuti dall'ultima azione
    return s;
  }
  function logout(token){ if (token) sessions.delete(token); }
  function csrfOk(s, provided){
    if (!s || !provided) return false;
    const a = Buffer.from(String(provided)), b = Buffer.from(s.csrf);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return { login, session, logout, csrfOk, locked };
}

function cookieToken(req){
  const m = /(?:^|;\s*)offsong_admin=([a-f0-9]{64})/.exec(req.headers.cookie || '');
  return m ? m[1] : null;
}
// La richiesta arriva da una pagina di QUESTO cervello (o da uno strumento senza Origin)?
function sameOrigin(req){
  const src = req.headers.origin || req.headers.referer;
  if (!src) return true;
  try { return new URL(src).host === req.headers.host; } catch(e){ return false; }
}

module.exports = { hashPassword, verifyPassword, validNewPassword, loadConfig, saveConfig,
                   createGuard, cookieToken, sameOrigin, MIN_LEN };
