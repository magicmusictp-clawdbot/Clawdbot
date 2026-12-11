# OFFsong — Autovalutazione e Roadmap (direzione: Performance live)

> Documento operativo per persone **e** per l'agente di sviluppo.
> Base: 39 interventi selezionati. Vincoli non negoziabili: **offline-first**, **funzioni
> fondamentali gratuite**, **compatibilità iPadOS** (Safari / web app sulla schermata Home),
> **architettura leggera** (vanilla JS, nessun framework, nessun build obbligatorio).
>
> Stato del codice valutato: `v36`, branch `claude/onsong-lightweight-alternative-gj4xme`.
> Prezzi e limiti dei servizi esterni: valori indicativi, **da riverificare** prima di adottarli.

**Indice**
- [Parte A — Autovalutazione](#parte-a--autovalutazione)
- [Parte B — Valutazione della proposta P2P WebRTC](#parte-b--valutazione-della-proposta-p2p-webrtc)
- [Parte C — Prerequisiti NON selezionati](#parte-c--prerequisiti-non-selezionati)
- [Parte D — Fasi, dipendenze e priorità](#parte-d--fasi-dipendenze-e-priorità)
- [Parte E — Schede dei 39 interventi](#parte-e--schede-dei-39-interventi)
- [Parte F — Istruzioni per l'agente di sviluppo](#parte-f--istruzioni-per-lagente-di-sviluppo)

Legenda: **Priorità** P0 (blocca il live / rischio dati) · P1 (importante) · P2 (utile) · P3 (opzionale).
**Complessità** S ≤ 1 giorno · M 2–4 giorni · L 5–10 giorni · XL > 10 giorni (giorni di sviluppo + test).
**Costo** = costo ricorrente in denaro, non il tempo di sviluppo.

---

## Parte A — Autovalutazione

### Punti di forza (da preservare)
- **Offline-first reale** sull'app https: IndexedDB + service worker; l'app si apre senza rete.
- **Leggerezza**: codice proprio ≈ 170 KB non compresso (app.js 98 KB, sync.js 30 KB, chordpro.js 14 KB,
  db.js 9 KB, css 17 KB), zero dipendenze runtime oltre a librerie *vendored* (pdf.js, qrcode.js).
  Il cervello (`brain/server.js`) è Node **senza dipendenze**.
- **Sync incrementale** (firma `syncSig` + segnalibro `pullWatermark`) pensato per la quota gratuita.
- **Regole Firestore a invito** (lettura solo membri, scrittura editor, cancellazione solo admin per email).
- **Funzioni live già operative**: notifica band (online e via cervello), scalette a scorrimento
  continuo, immagini alla band, ruoli cantante/musicista.

### Criticità trovate (verificate leggendo il codice, salvo dove indicato)

| # | Criticità | Dove | Gravità | Intervento |
|---|-----------|------|---------|------------|
| C1 | **Perdita di modifiche nel sync.** Il pull usa `db.mergeSong`, che sovrascrive i campi solo se sono **vuoti** in locale, poi salva come `syncSig` la firma del **cloud**. Il push confronta quella firma con la firma **locale**: non coincidono, quindi il dispositivo **ricarica la sua versione vecchia** e sovrascrive la modifica fatta altrove. Scenario: modifico il testo sul Mac → l'iPad (editor, stesso account admin) sincronizza → il testo torna quello vecchio per tutti. Riguarda titolo, artista, tonalità, BPM, testo, tag rimossi. | `sync.js` `pullAll()`/`pushAll()`, `db.js` `mergeSong()` | **Critica** | SYN-3 (parte a) — ✅ corretto in v37 |
| C2 | **Storage leggibile da chiunque sia autenticato, anche in anonimo** (`allow read: if isSignedIn()`; il login anonimo è attivo). L'app oggi **non usa** Storage (gli allegati sono a blocchi in Firestore), quindi l'esposizione reale è bassa, ma la regola è sbagliata. | `firebase/storage.rules` | Alta | SEC-1 |
| C3 | **Cervello senza autenticazione**: chiunque sia sulla LAN può inviare notifiche/immagini, scaricare `library.json` (tutto il repertorio) e **sovrascrivere la libreria** da `/admin/upload`. | `brain/server.js` | Alta | SEC-3 |
| C4 | **Le modifiche fatte in modalità palco vanno perse**: restano nell'archivio dell'origine `http://ip-cervello`, non arrivano a Firebase e vengono **cancellate** al caricamento della libreria successiva (`importAll(..., {replace:true})`). | `app.js` `loadGigLibrary()`, `db.js` `importAll()` | Alta | SYN-2, BRN-4 |
| C5 | **Senza cervello, l'app palco non si riapre.** `http://192.168.x.x` non è un *secure context*: niente service worker e quindi niente cache offline. Se il cervello si spegne e iPadOS chiude o ricarica l'app, la pagina non si carica più. *(Regola della piattaforma web; da confermare sul campo.)* | architettura modalità palco | Alta | BRN-2, SYN-1 |
| C6 | **Nessuna richiesta di archiviazione persistente** (`navigator.storage.persist()` assente). Safari può eliminare i dati dei siti aperti **in una scheda** e non usati per 7 giorni; le web app installate sulla Home ne sono esenti. *(Policy WebKit nota; da confermare sull'iPadOS attuale.)* | `app.js` init | Media-Alta | SYN-7 |
| C7 | **Nessun test automatico, nessuna CI**; la **produzione si pubblica da un branch di feature**; nessuna procedura di rollback. | repo | Media | EXT-1, DEV-1, DEV-3 |
| C8 | **Allegati in base64 a blocchi dentro Firestore**: +33% di peso e una lettura per ogni blocco. Il primo sync di una libreria con molti PDF consuma molta quota. | `sync.js` | Media | SYN-6 |
| C9 | **Notifiche perse durante una disconnessione**: l'EventSource si riconnette da solo (`retry: 2000`), ma non c'è un indicatore di stato e gli eventi persi non vengono reinviati. | `app.js` `startGigLive()`, `brain/server.js` | Media | BRN-1 |
| C10 | **Rigidità live**: tasti del pedale fissi (`FWD`/`BACK`), solo nella modalità esecuzione; dimensione del testo globale e non per brano; due soli ruoli. | `app.js` | Media | VIS-3, VIS-1, LIB-1 |
| C11 | **Versioni non verificate**: il cervello serve la sua copia di `docs/`, quindi app online e app palco possono avere versioni diverse. Il formato di `library.json` (`format:1`) non viene controllato. | `brain/server.js`, `db.js` | Bassa-Media | BRN-3 |

**Raccomandazione immediata:** C1 è un bug che fa perdere dati **oggi**, appena si usano due dispositivi editor
(per esempio Mac + iPad con lo stesso account admin). Va corretto per primo (SYN-3a), anche prima della CI.

---

## Parte B — Valutazione della proposta P2P WebRTC

**Proposta:** l'iPad *leader* con OFFsong apre connessioni WebRTC (data channel) verso iPad 2, 3 e 4,
tutti sull'access point Wi-Fi del Soundcraft Ui24R, **senza cervello**.

### Cosa la rende interessante
- **Nessun dispositivo in più** da portare, alimentare e avviare.
- **Una sola app e un solo archivio.** WebRTC funziona dentro l'app **https** (`offsongapp.pages.dev`),
  che resta offline grazie al service worker. Non ci sono contenuti misti e non c'è una seconda origine:
  risolve gran parte di C4, C5 e della SYN-1.
- Costo zero e traffico solo sulla LAN.

### Gli ostacoli tecnici
1. **Segnalazione senza server.** Per aprire una connessione WebRTC due dispositivi devono scambiarsi
   un'offerta e una risposta (SDP + candidati ICE). Offline non c'è un server che le passi, quindi lo
   scambio va fatto **a mano con un QR in entrambe le direzioni**: il leader mostra il QR dell'offerta,
   il follower lo inquadra e mostra il QR della risposta, il leader lo inquadra. Con 3 follower sono
   6 scansioni a ogni serata, **e di nuovo per ogni iPad che perde la connessione**.
   Una SDP ridotta al minimo (solo data channel) sta in un QR leggibile, ma serve uno **scanner QR
   dentro l'app** (`getUserMedia` + una libreria di decodifica come jsQR, circa 40–50 KB). Safari non ha
   `BarcodeDetector`. La fotocamera di sistema non basta: aprirebbe Safari e non la web app installata,
   che su iOS ha un archivio separato.
2. **Candidati ICE in Safari.** Con il solo data channel e senza permesso fotocamera/microfono, WebKit
   espone gli indirizzi locali offuscati come nomi **mDNS `.local`** oppure non li espone affatto.
   Le fonti sono contrastanti e in parte datate. Funziona solo se l'access point lascia passare il
   **multicast mDNS** tra i client. Con il permesso fotocamera concesso (necessario comunque per lo
   scanner) WebKit espone gli IP reali: è una coincidenza utile, ma va verificata.
3. **Isolamento dei client sull'AP del Ui24R** (non documentato): se è attivo, gli iPad non si vedono tra
   loro e **non funziona nessuna soluzione LAN**, né P2P né cervello sul Wi-Fi del mixer.
4. **Il leader è un punto unico di guasto.** iPadOS sospende le web app in background. Se il leader
   passa a un'altra app o a un'altra scheda (per esempio la web app del mixer) o blocca lo schermo, la rete
   **cade per tutti**. Ristabilirla richiede una nuova segnalazione, cioè di nuovo i QR.
5. **Complessità di sviluppo**: L/XL. Serve una macchina a stati della connessione, un relay a stella
   (i follower che inviano passano dal leader), l'invio di immagini a blocchi sul data channel, la
   riconnessione e lo scanner.

### Verdetto
**Tecnicamente possibile ma non consigliata come soluzione principale.** Ha senso come
**esperimento (spike) da 2–3 giorni sull'hardware reale**, e se passa può diventare una
**modalità di riserva** quando manca il cervello (vedi BRN-2) o la modalità "piccola formazione".

**Criteri go/no-go dello spike** (tutti su iPad reali, Wi-Fi del Ui24R, nessuna internet):
1. connessione leader ↔ 1 iPad stabilita con QR in **< 60 s**;
2. latenza della notifica **< 300 ms**;
3. **4 iPad connessi stabili per 2 ore** con lo schermo acceso;
4. la connessione **sopravvive** se il leader passa ad altra app per 30 s *(se fallisce: regola operativa
   "il leader non esce mai dall'app", da valutare);*
5. funziona senza il permesso fotocamera *oppure* con il permesso concesso una sola volta.

Se falliscono i punti 1, 3 o 5 → si scarta. Se fallisce il 4 → resta solo come riserva.
La proposta **non è tra i 39 interventi**: compare qui come opzione della **SYN-1** e non è inserita
nelle fasi.

---

## Parte C — Prerequisiti NON selezionati

Servono ad alcuni interventi selezionati ma **non** sono tra i 39. Sono elencati per trasparenza e
**non** sono inseriti nelle fasi: decidi tu se aggiungerli.

| ID | Prerequisito | Serve a | Perché |
|----|--------------|---------|--------|
| PR-1 | **Test runner unitario** a zero dipendenze (`node:test`) + test di `chordpro.js`/`db.js` | EXT-1, DEV-2, SEC-4, AI-4 | La CI ha bisogno di test da eseguire |
| PR-2 | **Refactor di `sync.js`**: la logica di merge in funzioni pure, testabili senza SDK | SYN-3, DEV-2 | Oggi merge e accesso al cloud sono intrecciati |
| PR-3 | **Ramo di produzione stabile** (`main` o `release`) + tag `vNN` | DEV-1, DEV-3, EXT-1 | Oggi la produzione si pubblica dal branch di feature |
| PR-4 | **Versione dello schema dati** (`schemaVersion` in IndexedDB, backup e `library.json`) + migrazioni | BRN-3, BRN-4, SYN-2, LIB-1, STA-1, DEV-3 | Compatibilità e migrazioni sicure |
| PR-5 | **Metadati di revisione per brano** (`baseSig`, `modifiedAt`, `modifiedBy`, `deviceId`) | SYN-3, SYN-2, BRN-4, SEC-2 | Merge a 3 vie e conflitti |
| PR-6 | **Identità stabile del dispositivo** (`deviceId` + nome) | LIV-1, LIV-2, STA-1, BRN-6, SYN-2 | Conferme di lettura, conteggi, diagnostica |
| PR-7 | **Designazione del band leader** (chi può pilotare) | LIV-2 | "Segui il leader" presuppone un leader |
| PR-8 | **Account dedicato al cervello** per parlare con Firebase | SYN-2 (variante automatica), SYN-1 opzione A | Il cervello sincronizza senza un admin presente |
| PR-9 | **Informativa privacy + consenso opt-in** | EXT-5, EXT-4, AI-1/2/3 | Dati inviati a terzi |
| PR-10 | **Indicatore di sync** ("N modifiche da caricare", ultimo sync) | SYN-3, DEV-4 | Rende visibili i problemi di sync e quota |
| PR-11 | **Account e configurazioni esterne**: Cloudflare (Workers/R2), client OAuth Google | EXT-3, SYN-6, SYN-5 | Le attività amministrative le fa il proprietario |
| PR-12 | **Fonte di similarità musicale** (es. ListenBrainz o un LLM) | AI-3 | MusicBrainz fornisce metadati, non suggerimenti |
| PR-13 | **Corpus di prova** (testi incollati, brani reali anonimizzati) | AI-1, AI-4, DEV-2 | Misurare l'accuratezza |

---

## Parte D — Fasi, dipendenze e priorità

### Panoramica

| Fase | Obiettivo | Interventi | Stima |
|------|-----------|-----------|-------|
| **0 — Hotfix e messa in sicurezza** | Fermare le perdite di dati | SYN-3a, SEC-1, SYN-7, SYN-4, SEC-2, DEV-5, DEV-3 | 1–2 settimane |
| **1 — Rete di sicurezza per lo sviluppo** | Test, ambienti, CI, quote | DEV-1, EXT-2, SEC-4, DEV-2, EXT-1, DEV-4 | 2–3 settimane |
| **2 — Cervello a prova di palco** | Live affidabile offline | SYN-1 (studio + spike P2P), SEC-3, BRN-1, BRN-3, BRN-6, BRN-2, BRN-4, BRN-5 | 3–4 settimane |
| **3 — Controllo live** | Il leader guida, ognuno decide | LIV-1, LIV-2, VIS-3, STA-1 | 2 settimane |
| **4 — Il leggio di ogni musicista** | Ruoli e visualizzazione | LIB-1, LIB-2, VIS-1, VIS-2 | 2 settimane |
| **5 — Sync unificata e integrazioni** | Palco ↔ online, allegati, backup esterni | SYN-3b, SYN-2, EXT-3, SYN-6, SYN-5, EXT-5 | 4–6 settimane |
| **6 — Intelligenza (opzionale)** | Aiuti offline prima, AI solo opzionale | AI-4, AI-1, EXT-4, AI-2, AI-3 | 3–5 settimane |

La **direzione Performance live** decide l'ordine: prima l'integrità dei dati (Fase 0), poi ciò che rende
sicuri i rilasci (Fase 1), poi tutto ciò che accade sul palco (Fasi 2–4). Le integrazioni e l'AI vengono
dopo e non devono mai diventare necessarie per suonare.

### Grafo delle dipendenze (principali)

```mermaid
graph LR
  SYN3a[SYN-3a fix perdita modifiche] --> DEV2[DEV-2 test sync]
  DEV1[DEV-1 ambienti test/prod] --> EXT2[EXT-2 Emulator]
  EXT2 --> SEC4[SEC-4 test regole]
  EXT2 --> DEV2
  SEC4 --> EXT1[EXT-1 GitHub Actions]
  DEV2 --> EXT1
  DEV2 --> SYN3b[SYN-3b conflitti con UI]
  SYN7[SYN-7 protezione archivio] --> SYN4[SYN-4 backup automatici]
  SYN4 --> SEC2[SEC-2 cancellazioni]
  SYN4 --> SYN5[SYN-5 backup Drive]
  SYN1[SYN-1 studio unificazione + spike P2P] --> BRN2[BRN-2 continuità]
  SYN1 --> SYN2[SYN-2 sync modifiche live]
  SEC3[SEC-3 PIN cervello] --> BRN5[BRN-5 QR]
  SEC3 --> BRN6[BRN-6 diagnostica]
  BRN1[BRN-1 riconnessione] --> BRN2
  BRN3[BRN-3 versioni] --> BRN4[BRN-4 sync LAN incrementale]
  SYN3b --> BRN4
  BRN4 --> SYN2
  SYN3b --> SYN2
  LIV1[LIV-1 apertura con conferma] --> LIV2[LIV-2 segui leader]
  LIB1[LIB-1 ruoli specifici] --> LIB2[LIB-2 ruoli personalizzati]
  LIB1 --> VIS2[VIS-2 preferenze musicista]
  VIS1[VIS-1 zoom per brano] --> VIS2
  EXT3[EXT-3 Workers] --> SYN6[SYN-6 R2]
  EXT3 --> EXT4[EXT-4 MusicBrainz]
  EXT3 --> EXT5[EXT-5 Sentry]
  AI4[AI-4 Smart Editor] --> AI1[AI-1 Smart Import]
  EXT4 --> AI2[AI-2 Smart Tag]
  STA1[STA-1 conteggio esecuzioni] --> AI3[AI-3 Smart Repertoire]
  EXT4 --> AI3
```

### Priorità sintetica (tutti i 39)

| Priorità | Interventi |
|----------|-----------|
| **P0** | SYN-3 (parte a), SEC-1, SEC-2, SYN-7, DEV-5, BRN-1, BRN-2 |
| **P1** | SEC-3, SEC-4, SYN-1, SYN-2, SYN-3 (parte b), SYN-4, BRN-3, BRN-4, BRN-6, LIV-1, LIV-2, VIS-3, LIB-1, EXT-1, EXT-2, DEV-1, DEV-2, DEV-3, DEV-4 |
| **P2** | SYN-5, SYN-6, BRN-5, VIS-1, VIS-2, LIB-2, STA-1, AI-4, AI-1, EXT-3, EXT-5 |
| **P3** | AI-2, AI-3, EXT-4 |

### Costi ricorrenti (indicativi, da riverificare)

| Servizio | Uso | Costo atteso | Note |
|----------|-----|--------------|------|
| Firebase Spark (×2: prod + test) | sync, auth | 0 € | Quote giornaliere gratuite; il progetto test ha quote separate |
| GitHub Actions | CI | 0 € | Repo pubblico: minuti standard gratuiti |
| Cloudflare Pages | hosting | 0 € | Già in uso; anteprime per branch incluse |
| Cloudflare Workers | API protette | 0 € | Piano gratuito con limite di richieste giornaliere |
| Cloudflare R2 | allegati | 0 € entro le soglie | Uscita dati gratuita; **potrebbe richiedere una carta registrata** per attivarlo |
| Sentry | errori | 0 € | Piano sviluppatore con limite mensile di eventi |
| MusicBrainz | metadati | 0 € | Limite ~1 richiesta/s; serve uno User-Agent identificativo con un contatto (decisione tua) |
| Google Drive API | backup | 0 € | Un'app OAuth in modalità "test" ha limiti (utenti di prova, consenso da rinnovare) |
| AI (opzionale) | Smart* | 0 € con quota gratuita (es. Workers AI) | Mai necessaria alle funzioni fondamentali |
| Secondo telefono-cervello | riserva | 0–60 € una tantum | Facoltativo (BRN-2) |
| Dominio (solo SYN-1 opzione B) | TLS in LAN | ~10–15 €/anno | Solo se scelta quell'opzione |

---

## Parte E — Schede dei 39 interventi

Formato di ogni scheda: **Stato attuale → Obiettivo · Dipende da · Priorità · Complessità · Costo ·
Criteri di accettazione · Test.**

### Fase 0 — Hotfix e messa in sicurezza

#### SYN-3 — Gestione conflitti di sincronizzazione *(parte a: hotfix)*
> ✅ **Fatto in v37.** Fusione a 3 vie per campo (`docs/syncmerge.js`), conflitti visibili e risolvibili
> (riquadro nel brano + "per tutti" in Impostazioni), stessa correzione per scalette/repertori, allegati mai
> rimossi dal cloud e al massimo 3 tentativi di download. Verificato con 10 scenari a due dispositivi su
> Firestore simulato (la v36 ne superava 2 su 10). Il test non è nel repo: entra con DEV-2/PR-1.
- **Stato:** criticità C1 (perdita di modifiche).
- **Obiettivo (a):** nel pull, se il brano locale **non è cambiato** dall'ultimo sync
  (`songSigLocal(local) === local.syncSig`), applica i campi del cloud (titolo, artista, tonalità, BPM,
  testo, tag). Se invece è cambiato in locale **e** anche il cloud è cambiato → **conflitto**: tieni la
  versione locale, salva la copia del cloud in `local.conflict = {cloud, at}` e **non** sovrascrivere il
  cloud in automatico. Il push salta i brani in conflitto.
- **Dipende da:** — (PR-2 consigliato). **P0 · M · 0 €**
- **Accettazione:** A modifica il testo e sincronizza → B sincronizza → il cloud **mantiene** la modifica
  di A, che arriva su B; con modifiche simultanee **nessuna versione viene persa** (entrambe recuperabili).
- **Test:** test di regressione dello scenario C1 (in DEV-2; nell'immediato uno script Node con dati finti
  sulle funzioni di firma/merge); prova manuale Mac + iPad.
- *(Parte b in Fase 5.)*

#### SEC-1 — Correzione permessi Firebase Storage
- **Stato:** C2. **Obiettivo:** Storage **chiuso del tutto** (`allow read, write: if false`), perché
  l'app non lo usa. Se in futuro servisse (alternativa a SYN-6): lettura solo `isMember()`, scrittura solo
  `isEditor()`.
- **Dipende da:** — **P0 · S · 0 €**
- **Accettazione:** nessun utente (anonimo, membro, editor) legge o scrive su Storage; regole pubblicate
  in prod (e in test, quando esiste).
- **Test:** caso nel simulatore regole della console subito; test automatico in SEC-4.

#### SYN-7 — Protezione archivio locale dalla perdita dei dati
- **Stato:** C6. **Obiettivo:** `navigator.storage.persist()` all'avvio; in Impostazioni lo stato
  "Archivio protetto: sì/no" e lo spazio usato (`storage.estimate()`); avviso se l'app è aperta **in una
  scheda Safari** invece che dalla Home (`display-mode: standalone` / `navigator.standalone`); gestione
  dell'errore di apertura di IndexedDB (navigazione privata, spazio esaurito) con messaggio chiaro.
- **Dipende da:** — **P0 · S · 0 €**
- **Accettazione:** su iPad installato lo stato è visibile; in una scheda Safari compare l'avviso;
  nessuna eccezione non gestita se IndexedDB non è disponibile.
- **Test:** Playwright (chiamata a `persist`, avviso in modalità non standalone); verifica manuale su iPad.

#### SYN-4 — Backup automatici
- **Obiettivo:** snapshot locali (`exportAll`) in uno store IndexedDB `backups`: periodici (ogni 7 giorni)
  e **prima di ogni operazione rischiosa** (import con sostituzione, libreria dal cervello, cancellazioni
  multiple, migrazioni); rotazione delle ultime 5 entro il budget di spazio; promemoria "ultimo backup
  esterno: N giorni fa" con esportazione in un tocco.
- **Dipende da:** SYN-7. **P1 · M · 0 €**
- **Accettazione:** prima di ogni `importAll(replace)` esiste uno snapshot; ripristino in 2 tocchi;
  nessun superamento della quota.
- **Test:** Playwright in un browser reale (IndexedDB vero); verifica della rotazione.

#### SEC-2 — Protezione delle cancellazioni
- **Stato:** `confirm()` nativo; la cancellazione locale è immediata e irreversibile; la cancellazione
  "per tutti" dell'admin si propaga e **cancella** il brano su ogni dispositivo al pull.
- **Obiettivo:** **Cestino** locale (soft delete con `deletedAt`, ripristino entro 30 giorni); arrivando
  dal cloud, la cancellazione sposta il brano nel cestino invece di eliminarlo; per "elimina per TUTTI"
  bisogna **digitare il nome**; svuotamento definitivo solo dopo 30 giorni o dall'admin; snapshot
  automatico prima delle cancellazioni multiple (con SYN-4).
- **Dipende da:** SYN-4 (snapshot), PR-5 utile. **P0 · M · 0 €**
- **Accettazione:** ogni cancellazione è reversibile per 30 giorni dal Cestino; nessun dispositivo perde
  definitivamente un brano ricevendo una cancellazione; un non-admin non può marcare `deleted`.
- **Test:** unit su cestino/ripristino; regole (SEC-4); e2e: cancello su A → B lo vede nel cestino → ripristino.

#### DEV-5 — Mantenimento architettura leggera senza framework
- **Obiettivo:** principi scritti e **controllati dalla CI**: niente framework né bundler a runtime;
  moduli ES serviti così come sono; dipendenze runtime solo *vendored* e motivate; i tool di sviluppo
  (test, emulatori, wrangler) solo come `devDependencies` in un `package.json` **fuori** da `docs/`;
  cervello sempre a zero dipendenze. Budget: codice proprio di `docs/` ≤ **250 KB** non compresso
  (oggi ~170 KB), vendor in whitelist (pdf.js, qrcode.js).
- **Dipende da:** — (il controllo automatico arriva con EXT-1). **P0 · S · 0 €**
- **Accettazione:** la CI fallisce se `docs/` importa specificatori "bare" (`import 'x'`), se contiene
  `node_modules` o se supera il budget.
- **Test:** script `scripts/check-light.mjs` eseguito in CI.

#### DEV-3 — Possibilità di rollback a una versione stabile
- **Obiettivo:** procedura documentata e provata:
  1. **Web:** Cloudflare Pages → *rollback* al deploy precedente *(funzione da verificare nel pannello)*;
  2. **Repo:** tag `vNN` a ogni rilascio (PR-3);
  3. **Cervello:** `git fetch --tags && git checkout vNN`;
  4. **Service worker:** un rollback **avanza sempre** il nome della `CACHE` (il codice vecchio esce con un
     nome di cache nuovo), altrimenti gli iPad restano sulla versione difettosa;
  5. **Dati:** migrazioni compatibili all'indietro oppure snapshot prima della migrazione (SYN-4, PR-4).
- **Dipende da:** PR-3, SYN-4. **P1 · S · 0 €**
- **Accettazione:** esercitazione: da un rilascio difettoso alla versione stabile in **< 10 minuti** su
  web e cervello; gli iPad la prendono alla riapertura.
- **Test:** esercitazione sull'ambiente di test (DEV-1).

### Fase 1 — Rete di sicurezza per lo sviluppo

#### DEV-1 — Separazione ambiente di test e produzione
- **Obiettivo:** secondo progetto Firebase (`offsong-test`); configurazione scelta **per hostname**
  (produzione = `offsongapp.pages.dev`; anteprime `*.pages.dev` e `localhost` = test); badge **TEST**
  visibile; produzione pubblicata solo dal ramo stabile (PR-3).
- **Dipende da:** PR-3. **P1 · M · 0 €**
- **Accettazione:** un'anteprima non scrive **mai** nel progetto di produzione; badge visibile.
- **Test:** unit sulla mappa hostname → config; verifica manuale su un'anteprima.

#### EXT-2 — Firebase Emulator Suite
- **Obiettivo:** `firebase.json` con emulatori Firestore + Auth; script di sviluppo; l'app usa gli
  emulatori su `localhost` con `?emu=1`; dati di esempio caricati all'avvio. Richiede Java 11+ e
  `firebase-tools` come dipendenza di sviluppo.
- **Dipende da:** DEV-1. **P1 · S–M · 0 €**
- **Accettazione:** l'app gira in locale contro gli emulatori (login, sync, live) senza toccare il cloud.
- **Test:** è la base di SEC-4 e DEV-2.

#### SEC-4 — Test automatici delle regole Firebase
- **Obiettivo:** suite con `@firebase/rules-unit-testing` (sviluppo): ogni collezione × ruolo (anonimo,
  autenticato senza email, membro, editor, admin) × operazione (read/create/update/delete, marcatura
  `deleted`), incluse `/live`, `/invite_requests` e Storage.
- **Dipende da:** EXT-2, PR-1. **P1 · M · 0 €**
- **Accettazione:** copertura di tutte le regole; se allento di proposito una regola la suite fallisce.
- **Test:** la suite stessa, eseguita in CI.

#### DEV-2 — Test sincronizzazione e conflitti
- **Obiettivo:** matrice di scenari su emulatore con **due dispositivi simulati**: modifica su A con B
  non aggiornato (regressione C1); modifiche simultanee sullo stesso campo; modifica contro
  cancellazione; modifiche offline e poi riconnessione; allegati; ordine delle scalette; errore
  `resource-exhausted` durante il push; idempotenza (due sync di fila = zero scritture).
- **Dipende da:** EXT-2, PR-1, PR-2. **P1 · M–L · 0 €**
- **Accettazione:** tutti gli scenari verdi; nessuno perde dati in silenzio.
- **Test:** la suite stessa (Node + emulatore, oppure Playwright con due contesti).

#### EXT-1 — GitHub Actions per test e rilasci
- **Obiettivo:** su push/PR: `node --check` di tutti i JS, test unitari, test regole (SEC-4) e sync
  (DEV-2) su emulatore, test del cervello, controllo `APP_VERSION == CACHE`, controllo DEV-5. Su tag
  `vNN`: GitHub Release con note. Il deploy resta su Cloudflare Pages.
- **Dipende da:** PR-1, PR-3, EXT-2. **P1 · M · 0 €**
- **Accettazione:** una PR con un test rotto è rossa; un tag crea la release.
- **Test:** commit volutamente rotto su un ramo di prova.

#### DEV-4 — Monitoraggio quote Firebase
- **Obiettivo:** contatori **stimati** di letture/scritture per sync (documenti letti e scritti) mostrati
  all'admin per giorno contro i limiti del piano; riconoscimento di `resource-exhausted` con messaggio
  chiaro e **un solo nuovo tentativo automatico dopo il reset** (~09:00 in Italia), senza cicli che
  consumano altra quota; facoltativo un avviso di Cloud Monitoring *(disponibilità sul piano gratuito da
  verificare)*.
- **Dipende da:** — (PR-10 utile). **P1 · S–M · 0 €**
- **Accettazione:** l'admin vede la stima giornaliera; a quota esaurita i dati restano locali e c'è un
  solo tentativo programmato.
- **Test:** unit con errore `resource-exhausted` simulato.

### Fase 2 — Cervello a prova di palco

#### SYN-1 — Unificazione libreria online e palco *(studio di fattibilità iPadOS)*
- **Vincoli noti:** archivio separato per origine; una pagina https non può chiamare `http://` in LAN
  (contenuti misti); `http://IP` non è un secure context (niente service worker né fotocamera); su iOS le
  web app della Home hanno un archivio separato da Safari; offline non c'è DNS pubblico.
- **Opzioni da verificare:**
  - **A — Cervello come nodo di sync** (consigliata come base): il cervello scarica e carica dal cloud
    quando ha internet e serve le modifiche agli iPad palco (richiede PR-8, oppure il passaggio manuale
    tramite l'admin);
  - **B — Un'unica origine https in LAN**: dominio proprio + certificato Let's Encrypt (DNS-01) sul
    cervello + DNS locale (router o cervello). Unifica tutto ma è complessa e fragile offline;
  - **C — P2P WebRTC nell'app https** (Parte B): unifica naturalmente ma richiede l'abbinamento QR;
  - **D — Ponte manuale export/import** (com'è oggi).
- **Deliverable:** documento di decisione + spike su iPad reali (versione di iPadOS annotata), con i
  criteri go/no-go della Parte B per l'opzione C.
- **Dipende da:** — **P1 · M · 0 €** (B: dominio ~10–15 €/anno)
- **Accettazione:** matrice opzioni × prove sull'hardware, raccomandazione motivata.
- **Test:** checklist dello spike.

#### SEC-3 — PIN o password del cervello
- **Obiettivo:** al primo avvio il cervello chiede due PIN (**band** e **admin**), salvati con hash in
  `brain/config.json` (in `.gitignore`). Il PIN band serve per entrare (app, stream, invio notifiche e
  immagini); dopo il primo inserimento il dispositivo riceve un token di sessione. Il PIN admin protegge
  `/admin`, upload e diagnostica. Dopo 5 tentativi errati: blocco di 60 s.
  **Limite dichiarato:** su HTTP in chiaro il PIN si può intercettare sulla LAN. Protegge dall'uso
  improprio casuale, non da un attaccante già presente sulla rete.
- **Dipende da:** — **P1 · M · 0 €**
- **Accettazione:** senza PIN `/admin/upload` risponde 401; blocco dopo 5 errori; il PIN non compare mai
  in repo o log.
- **Test:** `node:test` + `http` sugli endpoint (401/200/blocco).

#### BRN-1 — Riconnessione automatica
- **Stato:** C9. **Obiettivo:** indicatore di stato del cervello (verde/giallo/rosso) in modalità palco;
  eventi SSE con `id:` e **reinvio** degli ultimi 20 eventi (60 s) tramite `Last-Event-ID`; watchdog lato
  client (nessun keepalive per 35 s → riconnessione); riconnessione immediata quando l'app torna in
  primo piano (`visibilitychange`); le notifiche più vecchie di 2 minuti non aprono popup.
- **Dipende da:** — **P0 · M · 0 €**
- **Accettazione:** al riavvio del cervello i client si riconnettono in **≤ 5 s**; una notifica inviata
  durante 10 s di Wi-Fi assente arriva alla riconnessione; nessun popup doppio.
- **Test:** `node:test` sul reinvio; Playwright con il cervello fermato e riavviato.

#### BRN-3 — Verifica compatibilità versioni
- **Obiettivo:** `GET /live/health` → `{appVersion, schemaVersion, brainVersion, libraryStamp}`; il client
  confronta e mostra il banner "aggiorna" se la pagina in memoria è vecchia; il cervello rifiuta una
  `library.json` con uno schema che non conosce; `/admin` mostra versione e commit.
- **Dipende da:** PR-4. **P1 · S · 0 €**
- **Accettazione:** dopo l'aggiornamento del cervello, un client aperto mostra il banner entro 30 s;
  l'upload di uno schema troppo nuovo viene rifiutato con un messaggio chiaro.
- **Test:** `node:test` su `/health`; unit sul confronto.

#### BRN-6 — Diagnostica del server e della rete
- **Obiettivo:** `/diag` (PIN admin): uptime, versione Node, IP, **client connessi** (nome, versione,
  ultimo contatto, latenza), eventi inviati, memoria, libreria; nell'app, pulsante **"Test rete"**
  (10 ping a `/live/ping` e prova di consegna SSE con eco); log a rotazione sul cervello.
  Nota: con l'isolamento dei client attivo, anche il cervello (che è un client Wi-Fi) diventa
  irraggiungibile, e la diagnostica lo deve dire chiaramente.
- **Dipende da:** SEC-3, PR-6. **P1 · M · 0 €**
- **Accettazione:** al soundcheck l'admin vede tutti gli iPad con versione e latenza (< 100 ms in
  condizioni normali) e individua un problema in meno di 1 minuto.
- **Test:** `node:test` sugli endpoint; prova manuale.

#### BRN-2 — Continuità operativa in caso di guasto del cervello
- **Stato:** C5. **Obiettivo, a livelli:**
  1. una volta caricata, l'app palco non ha più bisogno del cervello per **visualizzare** (tutto in
     IndexedDB) e avvisa "non chiudere l'app";
  2. **Piano B**: l'app https installata (offline con service worker, libreria sincronizzata a casa) con
     una guida rapida per passarci;
  3. **cervello di riserva**: un secondo dispositivo con **lo stesso IP fisso** e la stessa libreria.
     Stessa origine vuol dire stesso archivio sugli iPad;
  4. **riavvio automatico** del processo (`cervello.sh` in un ciclo con attesa, oppure termux-services)
     e power bank;
  5. eventuale P2P di riserva, solo se lo spike della Parte B passa.
- **Dipende da:** BRN-1, BRN-3, BRN-6, SYN-1. **P0 · M · 0–60 €**
- **Accettazione:** esercitazione "cervello spento a metà brano": nessun iPad perde il brano a schermo;
  band di nuovo operativa in **< 2 minuti** seguendo la procedura; un crash di Node riparte in ≤ 3 s.
- **Test:** esercitazione manuale con checklist; script che termina il processo.

#### BRN-4 — Sincronizzazione incrementale libreria LAN
- **Stato:** download completo di `library.json` e sostituzione totale (C4).
- **Obiettivo:** `/library/manifest` (shareId → firma, allegati → sha256), `/library/song/<shareId>`,
  `/library/att/<id>`; il client scarica **solo ciò che è cambiato** e fa il merge con le regole di
  SYN-3, senza sostituire tutto. Le modifiche locali restano; un brano sparito dal manifest va nel cestino.
- **Dipende da:** PR-4, PR-5, SYN-3b, SEC-2. **P1 · M–L · 0 €**
- **Accettazione:** un secondo caricamento con 1 brano cambiato trasferisce **< 5 %** dei byte del
  caricamento completo; le modifiche locali non vengono cancellate; prima apertura con 200 brani e 100 PDF
  senza errori.
- **Test:** `node:test` sul manifest; Playwright che misura i byte.

#### BRN-5 — Connessione al cervello mediante QR
- **Obiettivo:** il cervello stampa all'avvio un QR nel terminale e `/admin` mostra un QR grande
  (riusa `vendor/qrcode.js`) con `http://IP:8080/#t=<token band>`. Il QR della fotocamera iOS apre
  **Safari**, non la web app già installata: serve soprattutto per il **primo ingresso** e per
  "Aggiungi a Home"; l'IP fisso mantiene valida l'icona.
- **Dipende da:** SEC-3. **P2 · S · 0 €**
- **Accettazione:** un nuovo musicista arriva da zero all'app palco sulla Home in **< 2 minuti** senza
  digitare IP o PIN.
- **Test:** prova manuale su iPad; unit sul contenuto del QR.

### Fase 3 — Controllo live

#### LIV-1 — Apertura con conferma
- **Stato:** il popup c'è già ed è persistente ("Apri" / ✕).
- **Obiettivo:** se chi riceve è **in esecuzione o sta scorrendo**, compare un **banner compatto** in alto
  e non un overlay a tutto schermo; più richieste ravvicinate → resta l'ultima, con "(2 richieste)";
  **conferme di lettura** al mittente ("visto da 3/4").
- **Dipende da:** BRN-1, PR-6 (conferme). **P1 · S–M · 0 €**
- **Accettazione:** con "segui leader" spento, nulla cambia sullo schermo di chi riceve senza un suo
  tocco; durante l'esecuzione il banner copre al massimo il 15 % dell'altezza; il mittente vede le conferme.
- **Test:** Playwright con due contesti (mittente/ricevente) su cervello e su emulatore.

#### LIV-2 — Modalità segui leader disattivabile
- **Obiettivo:** interruttore per dispositivo **"Segui il leader"**, sempre raggiungibile nella barra
  della modalità palco. Se acceso, il brano si apre da solo nella propria vista di ruolo dopo un conto alla
  rovescia di 3 s con "Annulla". Opzione "solo tra un brano e l'altro" (mai mentre l'autoscroll è attivo).
  **Spento di default.**
- **Dipende da:** LIV-1, PR-7 (oppure, in mancanza: chi invia è il leader), PR-6. **P1 · M · 0 €**
- **Accettazione:** con l'interruttore acceso i follower aprono entro 1 s + conto alla rovescia;
  l'impostazione persiste; con "Annulla" non cambia nulla.
- **Test:** Playwright con due contesti.

#### VIS-3 — Pedale Bluetooth configurabile
- **Stato:** tasti fissi, solo in esecuzione (C10).
- **Obiettivo:** in Impostazioni → **Pedale**, modalità "impara" (premi il pedale → cattura `key`/`code`)
  per ogni azione: pagina avanti/indietro, brano successivo/precedente in scaletta, autoscroll on/off,
  velocità ±. Profili predefiniti (frecce, PageUp/Down, spazio/invio) e attivo anche nella vista brano.
  Ignorato quando il cursore è in un campo di testo. Nota iPadOS: il pedale si comporta da tastiera e
  nasconde quella a schermo.
- **Dipende da:** — **P1 · M · 0 €**
- **Accettazione:** qualsiasi pedale si configura in < 30 s; la mappatura persiste; nessuna interferenza
  con la digitazione.
- **Test:** unit sulla mappatura; Playwright con eventi tastiera sintetici; prova con un pedale reale.

#### STA-1 — Conteggio esecuzioni per brano
- **Obiettivo:** un'esecuzione conta quando il brano resta ≥ 60 s in esecuzione/scaletta (una volta per
  apertura). Contatore per dispositivo (G-counter `{deviceId: n}`) + `lastPlayedAt`; nel merge vince il
  massimo per dispositivo. In libreria: "suonato 12 volte · ultima 03/12", ordinamento "meno suonati".
  Scritture raggruppate al sync, mai una per esecuzione.
- **Dipende da:** PR-6, PR-4, SYN-3a. **P2 · M · 0 €**
- **Accettazione:** un'esecuzione = +1; due dispositivi offline sommano senza perdite; nessuna scrittura
  Firestore aggiuntiva per esecuzione.
- **Test:** unit sul merge del G-counter; e2e.

### Fase 4 — Il leggio di ogni musicista

#### LIB-1 — Ruoli strumentali specifici
- **Obiettivo:** elenco di strumenti (Voce, Cori, Chitarra, Basso, Tastiere, Batteria, Sax, Tromba,
  Trombone, Fiati, Archi…), ciascuno con una famiglia (cantante/musicista) per compatibilità. Il ruolo del
  dispositivo diventa uno strumento; gli allegati scelgono il ruolo dall'elenco. Ordine di ricerca:
  **strumento esatto → famiglia → musicista generico → accordi**. Migrazione dei ruoli testuali esistenti.
- **Dipende da:** PR-4. **P1 · M · 0 €** (utile soprattutto per i **sostituti** dal vivo)
- **Accettazione:** il bassista apre un brano → parte del basso; se manca → accordi; i vecchi allegati
  restano associati.
- **Test:** unit sulla risoluzione a cascata e sulla migrazione.

#### LIB-2 — Ruoli strumentali personalizzati
- **Obiettivo:** ruoli definiti dall'admin in `/config/roles` (lettura membri, scrittura admin) e
  distribuiti anche in modalità palco tramite la libreria; i ruoli hanno un **id** e un'etichetta, così
  rinominarli non rompe gli allegati.
- **Dipende da:** LIB-1, SEC-4. **P2 · S–M · 0 €**
- **Accettazione:** l'admin aggiunge "Fisarmonica" → compare su tutti i dispositivi dopo il sync e sul
  palco.
- **Test:** test regole; unit.

#### VIS-1 — Memorizzazione zoom per brano
- **Obiettivo:** il pinch salva la dimensione **per brano e per dispositivo** (`songZoom[shareId]`), con
  "torna al predefinito"; nella scaletta continua ogni blocco usa la sua dimensione; zoom dei PDF per
  allegato.
- **Dipende da:** — **P2 · S · 0 €**
- **Accettazione:** riaprendo il brano la dimensione è la stessa; gli altri brani restano sul predefinito.
- **Test:** unit; Playwright.

#### VIS-2 — Preferenze di visualizzazione per musicista
- **Obiettivo:** profili di visualizzazione per dispositivo/ruolo: tema, dimensioni, colore accordi,
  **accordi visibili sì/no** (cantante solo testo), PDF adattato alla larghezza o alla pagina, velocità
  predefinita dell'autoscroll. Inclusi nel backup.
- **Dipende da:** LIB-1, VIS-1. **P2 · M · 0 €**
- **Accettazione:** cambiando profilo cambiano tutte le preferenze insieme; persistono ed entrano nel backup.
- **Test:** unit; Playwright.

### Fase 5 — Sync unificata e integrazioni

#### SYN-3 — Gestione conflitti *(parte b: completa)*
- **Obiettivo:** merge a 3 vie per campo (base = ultima versione sincronizzata); per il testo un merge a
  righe (diff3); quello che non si fonde da solo va in **Impostazioni → Conflitti (N)**: tieni la mia /
  tieni il cloud / unisci a mano.
- **Dipende da:** SYN-3a, PR-2, PR-5, DEV-2. **P1 · L · 0 €**
- **Accettazione:** i casi della matrice DEV-2 si risolvono senza perdite; i conflitti sono visibili e
  risolvibili in ≤ 3 tocchi.
- **Test:** DEV-2 esteso; unit diff3.

#### SYN-2 — Sincronizzazione modifiche effettuate dal vivo
- **Stato:** C4.
- **Obiettivo:** le modifiche in modalità palco (con PIN editor) vanno al cervello come **registro delle
  modifiche** (snapshot + `baseSig`, persistito su disco) e si propagano subito agli altri iPad palco.
  Dopo la serata: **variante 1** (senza credenziali sul cervello) l'admin scarica "Modifiche della serata"
  da `/admin` e le importa nell'app online con la revisione dei conflitti; **variante 2** il cervello
  carica da solo su Firebase quando ha internet (richiede PR-8).
- **Dipende da:** SYN-3b, BRN-4, SEC-3, PR-4, PR-5, SYN-1. **P1 · L · 0 €**
- **Accettazione:** una modifica su un iPad palco arriva agli altri in ≤ 5 s, resiste al riavvio del
  cervello e dopo la serata arriva su Firebase **senza perdite silenziose**.
- **Test:** `node:test` sul registro; Playwright con due contesti sul cervello + emulatore.

#### EXT-3 — Cloudflare Workers per API protette
- **Obiettivo:** un unico Worker `offsong-api` con le rotte `/r2/*`, `/mb/*`, `/ai/*` e `/errors`
  (tunnel Sentry). Verifica il **Firebase ID token** (JWKS Google in cache) e l'appartenenza leggendo
  `/members/{email}` via Firestore REST **con il token dell'utente**, quindi senza service account.
  Le chiavi vanno solo nei *secret* del Worker, mai nel repo.
- **Dipende da:** DEV-1, PR-11, PR-9. **P2 · M · 0 €**
- **Accettazione:** senza un token di membro valido → 401; nessun segreto nel repo; latenza < 300 ms
  dall'Europa.
- **Test:** test con wrangler/miniflare (dipendenza di sviluppo) in CI.

#### SYN-6 — Cloudflare R2 per gli allegati
- **Stato:** C8.
- **Obiettivo:** allegati su R2 tramite URL firmati dal Worker; in Firestore solo i metadati
  (`r2Key`, `sha256`, `size`); cache in IndexedDB per l'offline (invariata); migrazione graduale dei
  blocchi esistenti; bucket separati test/prod.
- **Dipende da:** EXT-3, SEC-4, DEV-1, PR-11. **P2 · L · 0 € entro le soglie** (verificare l'obbligo
  della carta)
- **Accettazione:** un allegato nuovo va su R2 ed è leggibile solo dai membri; le letture Firestore del
  primo sync calano di almeno l'80 % su librerie con PDF; la visione offline è identica.
- **Test:** unit sul Worker; e2e upload/download; 401 senza autorizzazione.

#### SYN-5 — Backup su Google Drive
- **Obiettivo, in due passi:**
  1. **senza OAuth** (gratis e subito): esportazione con `navigator.share(file)` → "Salva su Drive" dal
     foglio di condivisione dell'iPad (la base esiste già);
  2. **automatico** via Drive API con scope `drive.file` quando si è online. Nota: in una web app
     installata su iOS i popup OAuth sono problematici, e un'app in modalità "test" ha limiti di utenti e
     scadenza del consenso.
- **Dipende da:** SYN-4, PR-11, PR-9. **P2 · S (passo 1) / L (passo 2) · 0 €**
- **Accettazione:** passo 1, file su Drive in ≤ 3 tocchi; passo 2, backup settimanale automatico e
  ripristinabile.
- **Test:** prova manuale su iPad; unit con API simulata.

#### EXT-5 — Sentry per diagnostica errori rispettosa della privacy
- **Obiettivo:** **disattivato di default** (opt-in); nessun dato personale (`beforeSend` toglie email,
  titoli e testi; IP non memorizzato); a palco si è offline, quindi gli errori vanno **in coda locale** e
  partono al ritorno della rete; leggerezza: invece dell'SDK completo un mini-reporter che invia
  *envelope* via il tunnel del Worker, oppure caricamento differito dell'SDK solo dopo il consenso; anche
  il cervello riporta i suoi errori.
- **Dipende da:** PR-9, EXT-3 (tunnel), DEV-1 (ambiente come tag). **P2 · M · 0 €** (piano gratuito, limite
  mensile)
- **Accettazione:** un errore provocato compare in Sentry entro 1 minuto (online) o dopo la riconnessione,
  senza email né IP; nulla viene inviato senza consenso.
- **Test:** errore indotto; ispezione del payload alla ricerca di dati personali.

### Fase 6 — Intelligenza e metadati (opzionale)

**Principio:** prima **regole locali, offline e gratuite**; l'AI online è un'aggiunta facoltativa via
Worker, con consenso, e **mai** necessaria per suonare o modificare.

#### AI-4 — Smart Editor: controllo contenuti ChordPro
- **Obiettivo:** linter offline con correzioni rapide: parentesi sbilanciate, accordi non riconosciuti,
  accordi italiani rimasti, direttive con errori di battitura, sezioni vuote, righe solo-accordi mal
  formate, tonalità dichiarata incoerente con quella stimata, righe vuote ripetute.
- **Dipende da:** PR-1, PR-13. **P2 · M · 0 €**
- **Accettazione:** ≥ 10 regole; < 50 ms su un brano di 200 righe; zero falsi positivi sul corpus della
  libreria attuale.
- **Test:** unit sul corpus.

#### AI-1 — Smart Import: riconoscimento e formattazione contenuti
- **Obiettivo:** riconoscimento della fonte (UG, testo semplice, ChordPro, OnSong), titolo e artista dalle
  prime righe, sezioni multilingua, rimozione delle tablature, rilevamento "Capo N"; validazione con AI-4;
  AI online facoltativa come ultima risorsa.
- **Dipende da:** AI-4, PR-13; EXT-3 + PR-9 solo per l'AI. **P2 · M (locale) / L (AI) · 0 €**
- **Accettazione:** su un corpus di 20 testi incollati reali, ≥ 90 % corretti senza ritocchi manuali.
- **Test:** unit sul corpus (fixture brevi o scritte ad hoc, per rispetto del copyright).

#### EXT-4 — MusicBrainz per metadati musicali
- **Obiettivo:** "Completa metadati" su richiesta e online: artista canonico, anno, generi/tag; via
  proxy nel Worker (rispetto di ~1 req/s, cache, User-Agent identificativo); ogni proposta richiede
  conferma.
- **Dipende da:** EXT-3, PR-9. **P3 · S–M · 0 €**
- **Accettazione:** completa ≥ 70 % della libreria con conferma; mai più di 1 req/s.
- **Test:** unit con API simulata; test di contratto sul formato della risposta.

#### AI-2 — Smart Tag: classificazione automatica
- **Obiettivo:** euristiche locali (lingua da parole frequenti IT/EN/ES/FR, andamento da BPM) + generi da
  EXT-4; sono **suggerimenti** da accettare, mai applicati in silenzio.
- **Dipende da:** EXT-4 (facoltativo). **P3 · M · 0 €**
- **Accettazione:** lingua corretta ≥ 85 % sulla libreria; accetta/rifiuta per ogni suggerimento.
- **Test:** unit.

#### AI-3 — Smart Repertoire: suggerimenti nuovi brani
- **Obiettivo:** parte locale (brani simili per tag/scalette, "meno suonati" da STA-1) + parte online
  facoltativa: suggerimenti di brani nuovi con motivazione. Richiede una fonte di similarità (PR-12).
  Invia solo titoli e artisti, con consenso.
- **Dipende da:** STA-1, EXT-4, EXT-3, PR-9, PR-12. **P3 · L · 0 €** (quote gratuite)
- **Accettazione:** 10 suggerimenti motivati; nessun dato personale inviato; opt-in.
- **Test:** unit sul punteggio locale; API simulata.

---

## Parte F — Istruzioni per l'agente di sviluppo

### Regole di ingaggio
1. **Vincoli:** offline-first; funzioni fondamentali gratuite; iPadOS Safari e web app della Home come
   piattaforma di riferimento; **niente framework né bundler a runtime** (DEV-5); cervello a zero
   dipendenze.
2. **Branch:** lavora su `claude/onsong-lightweight-alternative-gj4xme`, finché PR-3 non definisce un ramo
   stabile. Non aprire PR se non richiesto.
3. **Versioni:** a ogni rilascio aumenta **insieme** `APP_VERSION` (`docs/app.js`) e `CACHE` (`docs/sw.js`).
   Un rollback avanza comunque la `CACHE`.
4. **Mai committare:** `docs/library.json`, `brain/www/library.json`, `brain/config.json`, segreti,
   password, token. La config Firebase client e l'email admin non sono segreti.
5. **Lingua:** interfaccia e messaggi in **italiano**; commenti in italiano come nel codice esistente.
6. **Service worker:** `/live/` e `library.json` (e le future `/library/*`) restano **solo rete**.
7. **Regole Firebase:** ogni modifica a `firebase/*.rules` va con i test SEC-4 e una nota "da ripubblicare
   in Console".
8. **Dati:** prima di ogni operazione distruttiva o migrazione → snapshot (SYN-4, quando c'è).

### Controlli minimi prima di ogni commit (finché la CI non esiste)
```
node --check --input-type=module < docs/app.js
node --check --input-type=module < docs/sync.js
node --check --input-type=module < docs/db.js
node --check --input-type=module < docs/chordpro.js
node --check docs/sw.js
node --check brain/server.js
grep -q "APP_VERSION = '$V'" docs/app.js && grep -q "offsong-$V" docs/sw.js   # V = versione
```

### Definition of Done (per ogni intervento)
- [ ] Criteri di accettazione della scheda soddisfatti e verificati (scrivi **come**).
- [ ] Test indicati nella scheda aggiunti o eseguiti; se un test non si può ancora automatizzare, lo
      dichiari e lasci una checklist manuale.
- [ ] Nessuna regressione offline (l'app https si apre senza rete).
- [ ] Versione aumentata se cambia `docs/`.
- [ ] `GUIDA.md` / `FEATURES.md` aggiornati se cambia il comportamento visibile.
- [ ] Nessun nuovo pacchetto runtime; budget DEV-5 rispettato.

### Ordine di esecuzione consigliato
```
Fase 0:  SYN-3a → SEC-1 → SYN-7 → SYN-4 → SEC-2 → DEV-5 → DEV-3
Fase 1:  [PR-1, PR-2, PR-3 se approvati] → DEV-1 → EXT-2 → SEC-4 → DEV-2 → EXT-1 → DEV-4
Fase 2:  SYN-1 (spike, anche P2P) → BRN-1 → SEC-3 → BRN-3 → BRN-6 → BRN-2 → [PR-4, PR-5] → BRN-4 → BRN-5
Fase 3:  LIV-1 → LIV-2 → VIS-3 → STA-1
Fase 4:  LIB-1 → LIB-2 → VIS-1 → VIS-2
Fase 5:  SYN-3b → SYN-2 → EXT-3 → SYN-6 → SYN-5 → EXT-5
Fase 6:  AI-4 → AI-1 → EXT-4 → AI-2 → AI-3
```
I prerequisiti tra parentesi quadre (Parte C) **non** sono approvati: chiedi conferma prima di farli.

### Formato del resoconto atteso dall'agente
Per ogni intervento chiuso: ID, cosa è cambiato (file), come sono stati verificati i criteri, test
eseguiti con esito, eventuali limiti o punti da verificare sul campo (iPad reali, mixer, cervello).
