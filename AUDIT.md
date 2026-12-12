# OFFsong — Audit del repository (primo output del mandato, §9)

> Data: 12 dicembre 2026 · Riferimento: "OFFsong — Roadmap tecnica e funzionale" v1.0 (ID 01–39).
> Metodo: lettura del codice, `git`, richieste **solo in lettura e senza credenziali** alle API Firebase
> del progetto, test della sync su Firestore simulato. **Non** eseguito: accessi con account, modifiche alle
> regole pubblicate, deploy, prove su iPad o sul mixer.

## 1. Repository

| Voce | Stato verificato |
|---|---|
| Branch | `origin/claude/onsong-lightweight-alternative-gj4xme` (lavoro e **produzione**) e `origin/main`, **36 commit indietro**. La produzione si pubblica da un branch di feature. |
| Versione app | `v37` (`APP_VERSION` in `docs/app.js` = `CACHE` `offsong-v37` in `docs/sw.js`). |
| SDK Firebase | `10.12.5`, caricato da CDN gstatic **solo online** (`docs/sync.js` `loadSdk`). L'app si apre offline senza l'SDK. |
| Codice | `docs/`: app.js, sync.js, syncmerge.js (nuovo in v37), db.js, chordpro.js, sw.js, styles.css, index/invite; vendor: pdf.js + worker (~1,5 MB), qrcode.js. `brain/server.js` Node senza dipendenze. Codice proprio ≈ 175 KB. |
| Schema dati | IndexedDB `offsong-songs` v1 (store songs, setlists, prefs). Backup `format: 1`, senza `schemaVersion`. Brani: `shareId` stabile; allegati come dataUrl. Dalla v37: `syncBase`, `conflict`, `cloudAtt`, `attTries`. |
| Deploy | Cloudflare Pages, configurato fuori dal repo (nessun `wrangler.toml`, `_headers` o `firebase.json`). |
| Test / CI | **Nessun test nel repo, nessun workflow** `.github/`. Esiste solo un banco di prova della sync fuori dal repo (§4). |
| File estranei | `Main.py` (38 byte, non usato dall'app). |

## 2. Firebase: stato effettivo

| Verifica | Esito | Significato |
|---|---|---|
| Lettura anonima REST `/songs` | 403 PERMISSION_DENIED | Le regole pubblicate negano i non autenticati, come quelle del repo. |
| Lettura anonima REST `/members` | 403 PERMISSION_DENIED | Idem. Il comportamento da **autenticati** (anche in anonimo) non è verificato: servirebbe creare un account nel progetto e non l'ho fatto. |
| Bucket Storage `offsong-9afbc.firebasestorage.app` e `.appspot.com` | 404 entrambi | **Storage non è attivo.** `firebase/storage.rules` non è pubblicato da nessuna parte. Gli allegati stanno in Firestore a blocchi da 700 k caratteri (`songs/{id}/attachments/{id}/chunks/{n}`). |
| Piano | Non verificabile dall'esterno | Da controllare in Console. Spark è coerente con Storage non attivo, che dal 2026 richiede Blaze. |

## 3. Rischi (dal più grave), con evidenza e ID del mandato

| # | Rischio | Evidenza | Stato / ID |
|---|---|---|---|
| R1 | **Perdita di modifiche tra editor** ("vince chi carica per ultimo", scalette riordinate annullate, brani tolti che ricomparivano) | `sync.js` pull/push fino alla v36 | **Corretto in v37** (fusione a 3 vie con base, conflitti espliciti). Resta per **ID17**: nessuna revisione lato server, nessuna outbox idempotente, scrittura senza precondizione, quindi una finestra di secondi se due editor caricano insieme. |
| R2 | **Un editor può "resuscitare" un brano cancellato dall'admin**: `notDeleting()` controlla solo il documento *nuovo*, quindi un update con `deleted:false` su una tombstone è permesso. Inoltre il push scrive sempre `deleted:false`. | `firebase/firestore.rules` (songs/setlists `update`), `sync.js` `pushAll` — confermato sull'emulatore. ✅ **Corretto nel repo (F0-2, v38)**: `update` su una tombstone solo admin, niente allegati sotto un brano cancellato; `pushAll` allinea la copia locale invece di fermarsi. Regole **da pubblicare** in Console | **ID05** (P0) |
| R3 | **Identità per email non verificata**: le regole usano `request.auth.token.email` senza `email_verified`. L'approvazione salva il ruolo **prima** di creare l'account e ignora `email-already-in-use`. Chi registra per primo un'email invitata, o fa approvare un'email che ha già registrato lui, ottiene l'accesso con la propria password. | `sync.js` approvazione (`createUserWithEmailAndPassword` su app secondaria, errore ignorato), regole `isEditor`/`isMember` | **Prerequisito non selezionato (§8)**: blocca il rilascio cloud? Decisione tua (§7). |
| R4 | **Elenchi `/editors` e `/members` leggibili (anche come lista) da qualsiasi utente autenticato, anonimi compresi**; `invite.html` fa l'accesso anonimo. Le email della band sono esposte. | regole `allow read: if isSignedIn()`, `invite.js:40` — confermato sull'emulatore. ✅ **Corretto nel repo (F0-2)**: `get` solo del proprio documento, `list` solo admin (usata solo dal pannello admin). Regole **da pubblicare** | **Prerequisito non selezionato (§8)**. La correzione è piccola (lettura solo del proprio documento, lista solo admin). |
| R5 | Storage: `write` comprende `delete`, quindi anche gli editor possono cancellare | `firebase/storage.rules` — confermato sull'emulatore. ✅ **Corretto nel repo (F0-2)**: lettura solo membri, caricamento editor, cancellazione solo admin, resto chiuso. Nulla da pubblicare finché Storage resta inattivo | **ID04**: rischio oggi nullo (bucket inattivo). Proposta: regole *deny-all* nel repo e **non attivare** Storage (HOLD billing). |
| R6 | **Cervello senza autenticazione** su tutti gli endpoint (admin, upload libreria, live, immagini, `library.json`) | `brain/server.js` | **ID06** copre admin e upload. `/live` e libreria sono un prerequisito §8. |
| R7 | **Modifiche in modalità palco perse** (origine `http://IP` separata; `importAll(replace)` le cancella) e **app palco che non si riapre a freddo** senza cervello (niente service worker su http) | `app.js` `loadGigLibrary`, `db.js` `importAll` | **ID07, ID12, ID18** |
| R8 | Nessun `navigator.storage.persist()`, nessun backup automatico | `app.js` init | **ID16, ID10** |
| R9 | Nessun test/CI, produzione dal branch di feature, rollback non definito | repo | **ID01, ID08, ID09** + decisione sul ramo stabile (§7) |
| R10 | **Hotspot interno del Ui24R: massimo 5 client** (10 con router esterno). 4 iPad lasciano 1 posto; un cervello sull'hotspot sarebbe il 5°, e qualsiasi telefono/tablet del fonico supera il limite. | Harman Help Center | **ID07** (vincolo del POC Direct) |
| R11 | Allegati a blocchi in Firestore: costo in letture al primo sync di librerie con molti PDF | `sync.js` | **ID29** (stima), **ID32** HOLD |

## 4. Copertura test

**Aggiornamento F0-1:** i test sono nel repo, in `tests/` (vedi `tests/README.md`).
- `npm run test:sync`: **21/21**. Dentro: 11 test sulle regole di fusione e 10 scenari a due dispositivi con
  `sync.js`/`db.js` reali. Gli stessi scenari sul codice v36 ne superano 2 su 10.
- `npm run test:rules` su emulatori `demo-offsong`: **47 superati, 0 falliti, 7 `todo`**. I `todo` confermano
  R2 (2 casi), R4 (2) e R5 (3) sul vero motore delle regole. Con F0-2 sono regressioni che passano
  (65/65), più i casi nuovi su allegati sotto tombstone e accesso al proprio documento.
- Non coperto: interfaccia, cervello, chordpro/import, prove su iPad reale.

## 5. Backup disponibili

- **Manuale:** Impostazioni → Esporta backup (`.offsong.json`, `format: 1`, brani + scalette + allegati in dataUrl).
- **Condivisione:** file brano/scaletta/libreria (AirDrop/File).
- **Automatico:** nessuno (ID10).
- **Prima di qualsiasi modifica in produzione (regole, migrazioni): esporta un backup completo dall'iPad principale e dal
  Mac** e conservalo fuori dall'app.

## 6. Proposta di PR per F0 (piccole, in quest'ordine)

| PR | Contenuto | ID | Serve da te |
|---|---|---|---|
| F0-1 ✅ | `package.json` di sviluppo in `tests/` (versioni fissate), `tests/sync/` (porting del banco), `firebase.json` **solo emulatori**, `tests/rules/` con la matrice anonimo/non-membro/membro/editor/admin | 02, 03, 20 (inizio) | — |
| F0-2 ✅ | Regole (fatto, + R4): tombstone non resuscitabili (update consentito solo se il documento *attuale* non è cancellato, o se admin); `storage.rules` deny-all; test che falliscono sulle regole attuali e passano sulle nuove | 05, 04 | Pubblicazione in Console (prima staging) |
| F0-3 🟡 | Configurazione per hostname (produzione vs staging/anteprime/localhost), badge TEST. **Fatto in v42** (`docs/env.js`): produzione solo su `offsongapp.pages.dev` e sul cervello in LAN; anteprime e localhost con sync spenta finché lo staging non c'è; `?emu=1` su localhost usa gli emulatori; test che si fermano fuori dagli emulatori. **Manca:** configurazione del progetto di staging + dati finti | 01 | Creare il progetto Firebase di staging (gratis) |
| F0-4 | Workflow GitHub Actions: `node --check`, test unitari, test regole e sync su emulatore, controllo `APP_VERSION == CACHE`, controllo leggerezza (no import "bare", budget KB) | 08, 39 | Decisione sul ramo stabile |
| F0-5 | Snapshot locali con checksum e rotazione, ripristino in area temporanea, `storage.persist()` | 10 (+16) | — |
| F0-6 ✅ | Cervello: password admin con hash scrypt (`node server.js --password`, salvata in `brain/config.json`), sessione di 15 min, limite tentativi (5 per dispositivo, 30 in totale), CSRF e controllo d'origine su login/upload; il server non si spegne più per una richiesta malformata. Test `tests/brain/` 11/11 | 06 | — |
| F0-7 | Procedura di rollback provata (tag, Pages, cervello, cache che avanza sempre) | 09 | Ramo stabile + accesso al pannello Pages |

## 7. Decisioni richieste al proprietario (bloccanti o di prodotto)

1. **R3, email non verificate:** autorizzi un prerequisito per chiuderlo? Opzioni: richiedere `email_verified` nelle
   regole (va verificato che completare il link "imposta password" verifichi l'email); oppure invitare con un flusso che
   non lasci ruoli senza account. Fino ad allora il rischio resta.
2. ~~**R4, elenco membri esposto:** autorizzi la correzione (piccola)?~~ Autorizzata e fatta in F0-2.
3. **Ramo di produzione stabile** (`main` aggiornato o un `release`) per ID01/08/09.
4. **Progetto Firebase di staging**: lo crei tu in Console (piano gratuito).
5. **ID22, "segui leader":** il mandato dice che con ON il brano viene *proposto con conferma*, mai aperto in automatico;
   la mia ROADMAP prevedeva un'apertura automatica dopo 3 s. Confermi la versione del mandato?
6. **ID28, conteggio esecuzioni:** il mandato conta solo una *conferma esplicita*, la ROADMAP la permanenza ≥ 60 s.
   Confermi la conferma esplicita?
7. **Documento di riferimento:** propongo il **mandato come documento vincolante** (perimetro, costi, gate) e `ROADMAP.md`
   come dettaglio tecnico, allineando gli ID al mandato.

## 8. Piano POC F1 — OFFsong Direct (ID07)

- **Isolato:** `docs/direct-poc.html` + `docs/live/direct.js`, non collegato all'app, in cache offline. QR writer già
  presente (`vendor/qrcode.js`); scanner locale *vendored* (es. jsQR, versione fissata, licenza da verificare) con
  alternativa senza fotocamera (copia/incolla o file) per non dipendere dal permesso camera.
- **Protocollo:** `RTCPeerConnection({iceServers: []})`, DataChannel ordinato; SDP + candidati serializzati con
  `v`, `sessionId`, `expiry`, `nonce`; QR multipli numerati se non entra in uno; codice di sessione da confrontare a vista.
  Messaggi `ping`/`pong`/`song.request` con `eventId`, `seq`, `senderId`, `protocolVersion`, `expiry`; ACK solo per misurare.
- **Registro:** per ogni prova si annotano iPadOS, firmware del mixer, tipi di candidato ICE (`.local` / IP / nessuno),
  esito con e senza permesso fotocamera, latenze (p50/p95), perdite, riconnessioni.
- **Sessione hardware con te:** 2 iPad, poi 4, sull'hotspot del Ui24R, dati cellulari spenti. Tenere conto del
  **limite di 5 client**. Criteri GO/NO-GO del §3 del mandato. Se NO-GO per isolamento o radio: prova di diagnosi con il
  router che hai già (nessun acquisto).
- **Il cervello resta intatto** finché Direct non passa il collaudo.

## 9. Riferimenti
- Harman Help Center, Ui24 hotspot clients: https://harman.helpjuice.com/en_US/ui24-hotspot-clients
- Forum Harman (modalità hotspot e client Wi-Fi esclusive): https://proforums.harman.com/soundcraft/discussion/comment/200874
