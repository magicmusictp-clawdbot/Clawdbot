#!/usr/bin/env node
/* Capsula trimestrale (BACKUP.md §6): impronte SHA-256 di tutti i file del repository.
   Nessuna dipendenza: solo Node.js.

   Creare la capsula del trimestre (dalla radice del repo):
     node tools/capsula.mjs
   → scrive capsula/AAAA-Qn.md con commit, versione dell'app e impronta di ogni file.

   Verificare una copia (per esempio lo ZIP scaricato da GitHub ed estratto):
     node tools/capsula.mjs --verifica capsula/2026-Q4.md /percorso/della/cartella/estratta
   → controlla che ogni file ci sia e sia identico. Esce con codice 1 se qualcosa non torna.

   I file in capsula/ non sono nell'elenco (la capsula descrive il resto del repo). */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const sha = buf => createHash('sha256').update(buf).digest('hex');
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();

function quarter(d = new Date()){ return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`; }

function create(){
  const status = git('status', '--porcelain');
  if (status){ console.error('❌ Ci sono modifiche non salvate: prima un commit.\n' + status); process.exit(1); }
  const files = git('ls-files').split('\n').filter(f => f && !f.startsWith('capsula/'));
  const commit = git('rev-parse', 'HEAD'), branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const ver = (/APP_VERSION\s*=\s*'([^']+)'/.exec(readFileSync('docs/app.js', 'utf8')) || [])[1] || '?';
  const q = quarter(), now = new Date().toISOString();
  const rows = files.map(f => `| \`${f}\` | ${readFileSync(f).length} | \`${sha(readFileSync(f))}\` |`);
  const md = `# Capsula ${q}

- Creata: ${now}
- Commit: \`${commit}\` (ramo \`${branch}\`)
- Versione dell'app: **${ver}**
- File: ${files.length}
- **ZIP del codice** (di questo commit, non cambia più):
  https://github.com/magicmusictp-clawdbot/Clawdbot/archive/${commit}.zip
- Segnaposto Git facoltativo: \`capsula-${q}\` (lo crea il proprietario da GitHub, vedi BACKUP.md §6)

Verifica di una copia estratta:
\`node tools/capsula.mjs --verifica capsula/${q}.md <cartella>\`

| File | Byte | SHA-256 |
|---|---|---|
${rows.join('\n')}
`;
  mkdirSync('capsula', { recursive: true });
  writeFileSync(join('capsula', q + '.md'), md);
  console.log(`✅ capsula/${q}.md: ${files.length} file, app ${ver}, commit ${commit.slice(0, 7)}.`);
}

function verify(manifest, dir){
  const rows = [...readFileSync(manifest, 'utf8').matchAll(/^\| `([^`]+)` \| (\d+) \| `([a-f0-9]{64})` \|$/gm)];
  if (!rows.length){ console.error('❌ Nessun file elencato in ' + manifest); process.exit(1); }
  let bad = 0;
  for (const [, f, , h] of rows){
    const p = join(dir, f);
    if (!existsSync(p)){ console.log('MANCA      ' + f); bad++; continue; }
    if (sha(readFileSync(p)) !== h){ console.log('DIVERSO    ' + f); bad++; }
  }
  console.log(bad ? `❌ ${bad} file su ${rows.length} non corrispondono.` : `✅ Copia integra: ${rows.length} file identici.`);
  process.exit(bad ? 1 : 0);
}

const i = process.argv.indexOf('--verifica');
if (i >= 0) verify(process.argv[i + 1], process.argv[i + 2] || '.');
else create();
