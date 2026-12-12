/* env.js — separazione prova/produzione (ID01, F0-3).
   Sceglie l'ambiente SOLO dall'indirizzo da cui è aperta l'app:
   - production : il sito della band (PROD_HOSTS)              → database vero
   - gig        : app servita dal cervello in rete locale (http) → database vero, come sempre
   - emulator   : localhost con ?emu=1                          → emulatori sul computer
   - staging    : qualsiasi altra copia, se lo staging esiste     → progetto di prova
   - off        : qualsiasi altra copia, finché lo staging non c'è → sincronizzazione spenta
   Regola di sicurezza: un indirizzo sconosciuto NON arriva mai al database di produzione.
   Funzione pura (nessun accesso a window): è coperta da tests/sync/env.test.mjs. */

export const PROD_HOSTS = ['offsongapp.pages.dev'];
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

// Il cervello è in rete locale: IP privati (10/8, 172.16-31, 192.168) o nome .local.
function isLanHost(h){
  if (/\.local$/.test(h)) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

const LABELS = {
  production: '', gig: '',
  staging: 'TEST · staging', emulator: 'TEST · emulatori', off: 'TEST · sync spenta'
};

export function pickEnv(loc, opts = {}){
  const host = String((loc && loc.hostname) || '').toLowerCase();
  const proto = String((loc && loc.protocol) || '');
  const search = String((loc && loc.search) || '');
  let name;
  if (PROD_HOSTS.includes(host)) name = 'production';
  else if (LOCAL_HOSTS.includes(host) && (/[?&]emu=1(&|$)/.test(search) || opts.emu)) name = 'emulator';
  else if (proto === 'http:' && isLanHost(host)) name = 'gig';
  else name = opts.hasStaging ? 'staging' : 'off';
  return { name, test: !['production', 'gig'].includes(name), label: LABELS[name] };
}
