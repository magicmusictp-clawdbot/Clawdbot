# OFFsong — istruzioni per l'agente di sviluppo

App PWA in `docs/` (JS vanilla, moduli ES, nessun build), pubblicata da Cloudflare Pages
dal ramo di sviluppo. Il mandato vincolante è `MANDATO.md`; lo stato e i rischi sono in `AUDIT.md`.

## Regole del proprietario

- **Ogni nuova release va sempre accompagnata dal suo commit.** Quando si pubblica una release
  (nuova versione dell'app):
  1. alza insieme `APP_VERSION` in `docs/app.js` e `CACHE` in `docs/sw.js` (stesso numero, es. `v39`);
  2. aggiungi a `ASSETS` in `docs/sw.js` ogni file nuovo che serve offline;
  3. esegui i controlli (`node --check` sui file toccati, `npm run test:sync` in `tests/`,
     e `npm run test:rules` se cambiano le regole);
  4. prepara il commit con titolo `<cosa cambia> (vNN)` e un corpo in italiano che spieghi
     cosa cambia per chi usa l'app e come è stato verificato;
  5. fai il push sul ramo di sviluppo;
  6. aggiungi la release al **registro** in `BACKUP.md` §2 (versione, data, commit, cosa cambia).
- **Nessun lavoro resta fuori da un commit per più di 24 ore**: anche se non è finito, va in un
  commit `WIP: …` con push sul ramo di sviluppo.
- **Capsula trimestrale** (`BACKUP.md` §6): quando il proprietario chiede «crea la capsula del
  trimestre», con l'albero pulito esegui tutti i test, poi `node tools/capsula.mjs`, committa
  `capsula/AAAA-Qn.md` e fai il push; scarica lo ZIP per commit da GitHub e verificalo con
  `--verifica`; compila il registro delle capsule e dai al proprietario il link dello ZIP.
  L'invio di tag da questo ambiente è rifiutato: il segnaposto con nome, se lo vuole, lo crea
  il proprietario da GitHub.
- Le procedure di `BACKUP.md` §4 devono restare vere: se una modifica cambia come si salva o si
  ripristina qualcosa, aggiorna la procedura nello stesso commit.
- Non committare mai `docs/library.json`, `brain/www/library.json`, `brain/config.json`, `node_modules/`.
- Le regole Firebase si pubblicano solo dalla Console, e solo il proprietario può farlo.
- Budget ricorrente 0 €: niente piano Blaze, carte o servizi a pagamento senza consenso esplicito.
- Restare offline-first e compatibili con iPadOS.
