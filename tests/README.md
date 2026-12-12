# OFFsong — Test (solo sviluppo)

Questa cartella contiene **solo** strumenti di sviluppo: nulla viene servito all'app (`docs/`) né al cervello
(`brain/`). Il `package.json` sta qui, e non nella radice, perché il deploy di Cloudflare Pages non installi
le dipendenze di test. Versioni fissate (mandato §Vincoli).

## Requisiti
- Node.js ≥ 20
- Java ≥ 21 (per gli emulatori Firebase; firebase-tools avvisa che presto chiederà la 25)

## Comandi (da `tests/`)
```
npm install          # una volta
npm run test:sync    # sync a due dispositivi + regole di fusione (nessun servizio esterno)
npm run test:rules   # regole Firestore e Storage sugli emulatori locali
npm test             # tutto
npm run emu          # emulatori Auth/Firestore/Storage in primo piano (sviluppo manuale)
```

Gli emulatori usano il progetto **`demo-offsong`**: il prefisso `demo-` impedisce per costruzione qualsiasi
chiamata al progetto di produzione (ID02). `firebase.json` nella radice configura **solo** emulatori e percorsi
delle regole: la pubblicazione delle regole resta manuale, dalla Console, previa approvazione.

## Cosa coprono
| Suite | File | ID mandato |
|---|---|---|
| Regole di fusione (funzioni pure) | `sync/merge.test.mjs` | 17, 20 |
| Sync con due dispositivi: `docs/sync.js` + `docs/db.js` reali, Firestore simulato, IndexedDB separati | `sync/two-devices.test.mjs` | 17, 20 |
| Matrice regole Firestore (non autenticato, anonimo, estraneo, membro, editor, admin) | `rules/firestore.test.mjs` | 03, 05 |
| Regole Storage (file del repo; Storage non è attivo nel progetto reale) | `rules/storage.test.mjs` | 03, 04 |

I test marcati **`todo`** descrivono il comportamento **voluto** per rischi aperti dell'audit (R2, R4, R5):
falliscono finché il rischio non è chiuso, senza bloccare la suite. Quando una correzione li fa passare,
si toglie il `todo` e diventano test di regressione.

L'email dell'admin non è ripetuta nei test: `rules/helpers.mjs` la legge da `firebase/firestore.rules`.

## Ambienti (ID01)

L'app sceglie il database dall'indirizzo (`docs/env.js`, test in `sync/env.test.mjs`):

| Indirizzo | Ambiente | Database |
|---|---|---|
| `offsongapp.pages.dev` | produzione | quello della band |
| `http://<IP locale>:8080` (cervello) | palco | quello della band, come sempre |
| `localhost/?emu=1` | emulatori | finto, sul computer (`npm run emu` in `tests/`) |
| anteprime Cloudflare, `localhost`, altro | staging, o sync spenta finché lo staging non c'è | mai quello della band |

Fuori dalla produzione l'app mostra una fascia arancione e la scritta **TEST**.
I test della sync partono solo se l'ambiente risulta "emulatori"; quelli delle regole solo con l'emulatore attivo.
