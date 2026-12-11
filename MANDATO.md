# OFFsong — Roadmap tecnica e funzionale

**Versione specifica:** 1.0 · **Data:** 12 dicembre 2026 · **Direzione:** Performance Live / Offline First / Zero Subscription

## 0. Mandato per l'agente di sviluppo

Implementare esclusivamente i 39 interventi selezionati nel backlog numerato e condurre lo studio OFFsong Direct, richiesto esplicitamente dal proprietario. Non attivare servizi fatturabili, non introdurre abbonamenti, non aggiungere feature non selezionate senza approvazione. Le attività di collaudo e i controlli strettamente necessari ai 39 interventi ne costituiscono criteri tecnici, non nuove feature autonome. Le dipendenze esterne al perimetro sono elencate al §8 e devono essere sottoposte al proprietario.

Baseline: `revisionabilitaappoffsong.md`, §§1–17. Il documento dichiara PWA vanilla JS, IndexedDB, Firestore/Auth, SSE/Node su LAN, ruoli cantante/musicista, import OnSong/ChordPro, backup JSON e notifiche online e locali. Non è stato esaminato il repository né eseguito il codice; verificare baseline, branch, schema, regole realmente pubblicate e versione effettiva prima di modificare. Il branch indicato è `claude/onsong-lightweight-alternative-gj4xme`; non modificare `main` senza autorizzazione. Non riportare credenziali o contenuti musicali nei log/repository.

### Vincoli non negoziabili

- PWA HTTPS già installata su iPad deve mostrare libreria, testi, allegati scaricati e consentire navigazione a rete assente. Nessuna registrazione obbligatoria per il solo uso locale.
- Funzioni essenziali, notifiche LAN e importazione devono restare senza abbonamenti; budget ricorrente autorizzato: EUR 0. Il tempo di sviluppo non è un costo di servizio. Nessun upgrade, carta di pagamento o adesione pay-as-you-go senza consenso esplicito.
- Conservare JavaScript a moduli ES, niente framework runtime/build obbligatorio. Dipendenze di test ammesse solo come strumenti di sviluppo, con versioni fissate.
- Mantenere compatibilità con backup esistenti, `shareId`, allegati, ChordPro, pedali tastiera, notifiche esistenti. Non rimuovere Brain prima del collaudo Direct.
- Separare feature offline, online facoltative e sperimentali. Gli errori cloud non devono bloccare la lettura del brano.

## 1. Fasi, dipendenze e gate

| Fase | Obiettivo | ID | Stima indicativa giorni-persona | Gate |
|---|---|---|---|---|
| F0 | Baseline, ambienti, CI, sicurezza, recuperabilità | 01–06, 08–10 | 4–7 | Test regole verdi, backup recuperabile, rollback provato |
| F1 | Esperimento Direct sul mixer e continuità live | 07, 11–15 | 4–8 | Decisione GO/NO-GO su hardware reale; fallback Brain intatto |
| F2 | Sync sicuro e resilienza dei dati | 16–20 | 6–12 | Nessuna perdita su conflitti, retry o cambio origine |
| F3 | Controlli live e personalizzazione | 21–28 | 4–7 | Regressione iPad/pedale/ruoli superata |
| F4 | Servizi opzionali, senza fatturazione automatica | 29–33 | 4–8 | Verifica condizioni, privacy, quote; bloccare ciò che richiede billing non approvato |
| F5 | Automazioni musicali locali e release | 34–39 | 4–8 | Risultati revisionabili, test completi, release stabile |

Stima complessiva: 26–50 giorni-persona, non una scadenza né un preventivo; esclude attese di approvazione, hardware e verifiche degli account esterni. F1 può partire in parallelo con F0 su ambiente isolato. Se Direct fallisce, F2–F5 rimangono validi. Priorità P0 = sicurezza/continuità; P1 = valore live; P2 = opzionale; P3 = sperimentale. Complessità B/M/A = bassa/media/alta. Gli ID sono stabili e ciascuno corrisponde a un intervento selezionato, salvo lo studio Direct esplicitamente richiesto, assorbito in ID07. I gate sono condizioni di avanzamento, non date.

## 2. Backlog dei 39 interventi

Ogni riga è una user story tecnica con dipendenze (ID o gate), costo di servizio e criterio di accettazione/test. Stato iniziale: non verificato/non implementato in questa roadmap. Il costo `0 locale` significa nessuna API a pagamento; `0 quota` è condizionato al piano gratuito; `HOLD` significa nessuna attivazione senza approvazione.

### F0 — Fondamenta e sicurezza

| ID | Intervento | P / compl. | Dip. | Costo | Accettazione e test |
|---|---|---|---|---|---|
| 01 | Separazione ambiente test e produzione | P0/M | — | 0 quota | Progetti/config e dataset sintetici separati; test non possono scrivere in produzione; deploy preview distinto. |
| 02 | Firebase Emulator Suite | P0/B | 01 | 0 locale | Emulatori Auth/Firestore/Storage riproducibili; test senza chiamate alla produzione; eventuali limiti cross-service coperti anche da staging. |
| 03 | Test automatici delle regole Firebase | P0/M | 02 | 0 locale | Matrice anonimo/non membro/membro/editor/admin; test lettura, creazione, modifica, cancellazione e ripristino; regressione su allegati. |
| 04 | Correzione permessi Firebase Storage | P0/M | 03 | 0 per modifica; servizio HOLD | Lettura solo per membri/editor/admin, non semplicemente autenticati; distinguere create/update/delete, negare delete a editor; test URL di download e accesso diretto. |
| 05 | Protezione delle cancellazioni | P0/M | 03 | 0 quota | Solo admin può cancellare/ripristinare; tombstone non aggirabili con vecchie copie offline, editor non può rimettere `deleted:false` su record eliminato; test parent/attachment/chunk. |
| 06 | PIN o password del cervello | P0/M | 01 | 0 locale | Proteggere pagina admin e relative API sul server; password non in JS, hash robusto, sessione breve, limite tentativi, protezione CSRF; upload non autorizzato rifiutato. HTTP LAN non è cifrato: rete WPA2 fidata, nessuna esposizione WAN. |
| 08 | GitHub Actions per test e rilasci | P0/M | 01–03 | 0 quota | CI su PR e branch autorizzato, test obbligatori, segreti protetti; deploy solo dopo gate; nessun runner o storage a pagamento. |
| 09 | Possibilità di rollback a una versione stabile | P0/M | 08 | 0 quota | Artefatto precedente identificabile, ripristino PWA/cache e Brain provato; migrazioni additive compatibili, mai downgrade distruttivo DB. |
| 10 | Backup automatici | P0/M | 01 | 0 locale | Snapshot consistente e checksum, rotazione configurabile (proposta 7 copie giornaliere quando app attiva); export esterno già disponibile mantenuto; restore in area temporanea verificato prima di sostituire dati. Nessuna promessa di job a PWA chiusa. |

### F1 — Direct e continuità palco

| ID | Intervento | P / compl. | Dip. | Costo | Accettazione e test |
|---|---|---|---|---|---|
| 07 | Unificazione libreria online/palco (studio iPadOS e OFFsong Direct) | P0/A | 01 | 0 locale | POC WebRTC su origine HTTPS installata; due poi quattro iPad su Ui24R offline; GO/NO-GO documentato; nessun passaggio obbligatorio a origine HTTP se Direct riesce. |
| 11 | Riconnessione automatica | P0/A | 07 per Direct | 0 locale | SSE reconnect con backoff e replay controllato; WebRTC prova ICE restart quando segnalazione disponibile, altrimenti richiede QR; nessun popup obsoleto; test Wi-Fi off/on. |
| 12 | Continuità operativa in caso di guasto cervello | P0/A | 07,10 | 0 locale | Lettura brani e allegati scaricati senza relay; se origine HTTP non può riaprire a freddo, passaggio esplicito a PWA HTTPS con backup/bridge preparato; test kill server e cold start offline. |
| 13 | Verifica compatibilità versioni | P1/B | 08,07 | 0 locale | Handshake appVersion/protocolVersion/schemaVersion; incompatibilità avvisata senza bloccare lettura; test versione precedente e successiva. |
| 14 | Connessione al cervello mediante QR | P1/M | 06,07 | 0 locale | QR contiene indirizzo LAN/porta o invito Direct temporaneo, non password permanente; validazione origine e conferma; test QR errato, scaduto, multi-frame o scambio file/testo se necessario. |
| 15 | Diagnostica del server e della rete | P1/M | 07,11,13 | 0 locale | Stato trasporto, ultimo heartbeat, riconnessioni, latenza e codici errore; export log sanitizzato, nessun testo o allegato; test AP isolato e server spento. |

### F2 — Dati e sincronizzazione

| ID | Intervento | P / compl. | Dip. | Costo | Accettazione e test |
|---|---|---|---|---|---|
| 16 | Protezione archivio locale dalla perdita dei dati | P0/M | 10 | 0 locale | `navigator.storage.persist()` se supportato, gestione `QuotaExceededError`, richiesta backup esterno, integrità e recupero dopo eviction simulata; persistenza non garantita da WebKit. |
| 17 | Gestione conflitti sincronizzazione | P0/A | 05,10 | 0 quota | Revisione/baseRevision, outbox idempotente, merge modifiche indipendenti, conflitti espliciti su stesso campo, nessun last-write-wins distruttivo; test editor concorrenti e tombstone. |
| 18 | Sincronizzazione modifiche effettuate dal vivo | P1/A | 07,12,17 | 0 quota | Salvataggio locale prima del trasporto; Direct usa stesso IndexedDB; Brain esporta delta con ID operazioni e import esplicito se origini separate; replay post-live solo editor autorizzato, retry senza duplicati. |
| 19 | Sincronizzazione incrementale libreria LAN | P1/A | 13,17,18 | 0 locale | Manifest con revisione/hash, trasferimento solo record e allegati modificati, chunk verificati e commit atomico; test trasferimento interrotto/ripreso; per Direct avvio con notifiche sole, bulk sync fuori esecuzione. |
| 20 | Test sincronizzazione e conflitti | P0/M | 17–19 | 0 locale | Suite deterministica su offline/retry/crash/duplicati/clock skew/conflitto/tombstone; fixture vecchi backup; nessuna perdita nei test di migrazione. |

### F3 — Esperienza live

| ID | Intervento | P / compl. | Dip. | Costo | Accettazione e test |
|---|---|---|---|---|---|
| 21 | Apertura con conferma | P1/B | 11,13 | 0 locale | Estendere popup esistente, non duplicarlo; nessun cambio senza conferma, rifiuto non modifica vista, no popup del proprio invio; test 2–4 iPad. |
| 22 | Modalità segui leader disattivabile | P1/M | 21 | 0 locale | Toggle locale per sessione/dispositivo; OFF non apre né interrompe brano; ON propone conferma, non apertura automatica non selezionata; test cambio stato e riconnessione. |
| 23 | Ruoli strumentali specifici | P1/M | 17 | 0 locale | Migrare cantante/musicista senza perdita; scelta voce/chitarra/basso/sax/piano/batteria ecc.; selezione allegato corretto con fallback esplicito. |
| 24 | Ruoli strumentali personalizzati | P1/M | 23 | 0 locale | ID ruolo stabile indipendente dall'etichetta; creazione e modifica senza perdere assegnazioni; test import e ruoli omonimi. |
| 25 | Memorizzazione zoom per brano | P1/B | 23 | 0 locale | Persistenza scala per song/parte e dispositivo; riapertura e rotazione; non alterare zoom degli altri membri. |
| 26 | Preferenze visualizzazione per musicista | P1/M | 23,25 | 0 locale | Tema/font/zoom/parte preferita locali e distinti per profilo/ruolo; reset controllato; test due profili. |
| 27 | Pedale Bluetooth configurabile | P1/M | 26 | 0 locale | Acquisizione keydown, mapping avanti/indietro/scroll, ignore repeat se non richiesto, non intercettare editor; test pedale fisico su iPadOS e tastiera esterna. |
| 28 | Conteggio esecuzioni per brano | P2/M | 17,18 | 0 locale | Contare solo conferma esplicita di esecuzione, non semplice apertura o notifica; evento univoco persistente, aggregazione locale senza duplicati; nessuna dashboard o gestione eventi aggiuntiva. |

### F4 — Servizi opzionali

| ID | Intervento | P / compl. | Dip. | Costo | Accettazione e test |
|---|---|---|---|---|---|
| 29 | Monitoraggio quote Firebase | P0/M | 01 | 0 quota | Console come fonte reale; contatori client soltanto stime, gestione quota/429 e stop retry aggressivi; nessun job cloud a pagamento; simulazione quota esaurita. |
| 30 | Backup su Google Drive | P2/M | 10,16 | 0 quota | OAuth `drive.file`, consenso utente, upload backup verificabile, token scaduto chiede gesto; offline accoda; revoca, quota e ripristino testati. Non promettere sync con app chiusa. |
| 31 | Cloudflare Workers per API protette | P2/A | 01,03,29 | 0 quota | Worker Free opzionale; verifica token Firebase firma/issuer/audience/scadenza e autorizzazione membership lato server; CORS allowlist non sostituisce auth; rate limit, nessun segreto client, fallimento API non blocca PWA. |
| 32 | Cloudflare R2 per gli allegati | P2/A | 31,04,17 | HOLD | Studio/adapter locale simulato, bucket privato, hash, metadati Firestore, URL firmati brevi o proxy autorizzato; migrazione verificata reversibile. Non attivare R2 senza approvazione billing. |
| 33 | Sentry per diagnostica rispettosa della privacy | P2/M | 01,15 | 0 quota | Opt-in, piano free senza overage, sanitizzazione email/token/SDP/IP dove configurabile e contenuti; no replay, no PII, errori sintetici verificati; log locale come fallback. |

### F5 — Smart tools e release

| ID | Intervento | P / compl. | Dip. | Costo | Accettazione e test |
|---|---|---|---|---|---|
| 34 | MusicBrainz per metadati musicali | P2/M | 31 opzionale | 0 solo uso consentito; HOLD se commerciale | Ricerca titolo/artista, MBID, cache, max 1 richiesta/s media, identificazione client conforme; risultati ambigui chiedono conferma. Valutare licenza/uso professionale prima dell'API. |
| 35 | Smart Import: riconoscimento e formattazione | P1/M | 01 | 0 locale | Parser euristico su file/testo già fornito, preview diff e undo; preserva parole, sezioni, slash chords; fixture OnSong e accordi italiani. |
| 36 | Smart Tag: classificazione automatica | P2/M | 23,35 | 0 locale | Proposte da metadati/tag esistenti e regole locali, nessuna scrittura senza conferma; test tag errati, mancanti, duplicati. |
| 37 | Smart Repertoire: suggerimenti nuovi brani | P2/M | 34 opzionale,36 | 0 locale / quota | Suggerire titoli non presenti da catalogo locale fornito o fonte consentita, motivazione per genere/artista, dedup; non scaricare testi o accordi protetti; modalità offline funziona con catalogo disponibile. |
| 38 | Smart Editor: controllo ChordPro | P1/M | 35 | 0 locale | Lint di parentesi, direttive, accordi non riconosciuti, sezioni; suggerimenti con preview/undo; non riscrivere automaticamente il testo. |
| 39 | Mantenimento architettura leggera senza framework non necessari | P0/B | trasversale | 0 locale | Review ogni PR: moduli ES, nessun framework obbligatorio, dipendenze motivate; test cache offline e regressione performance; documentazione architettura aggiornata. |

## 3. OFFsong Direct — studio tecnico obbligatorio (ID07)

### Ipotesi e limiti

Un access point non è un server di messaggistica: mette i dispositivi sulla stessa LAN, ma non offre alla PWA un servizio WebSocket/SSE arbitrario. WebRTC DataChannel può scambiare dati direttamente tra browser, ma richiede scambio SDP/ICE iniziale e connettività tra client. Il manuale non prova che l'hotspot consenta il traffico peer-to-peer/mDNS necessario. Harman dichiara fino a 5 client con hotspot interno e 10 client del mixer usando router esterno [S1]. Non modificare firmware del mixer, non usare parametri audio come canale clandestino, non esporre servizi a WAN.

### POC isolato: `docs/direct-poc.html` (nome proposto)

1. Installare su iPad la PWA HTTPS di staging con tutti gli asset del POC, QR writer e scanner locale precaricati; verificare riapertura offline. La camera, se usata, richiede consenso; prevedere copia/testo/file per QR non leggibile. Nessuna CDN a runtime.
2. Su due iPad disattivare dati cellulari e collegarsi esclusivamente all'hotspot Ui24R protetto. Registrare firmware e versioni iPadOS. Conservare il controllo del mixer; non interferire con audio.
3. Creare `new RTCPeerConnection({iceServers: []})`, DataChannel affidabile/ordinato; raccogliere ICE fino a `complete` o timeout esplicito; serializzare SDP con candidati in payload con versione, sessionId, expiry e nonce. Non forzare IP privati aggirando restrizioni del browser.
4. Leader mostra QR offer, peer acquisisce e crea answer; dopo raccolta ICE restituisce QR answer; leader acquisisce. Se SDP non entra in un QR, usare QR multipli numerati con integrità o scambio manuale. Un semplice QR con indirizzo IP non basta. Verificare codice sessione/fingerprint via confronto visivo e accettazione fisica. Pairing solo in fase preparatoria.
5. Inviare `ping`, `pong`, poi evento `song.request` con `shareId`, `eventId`, `sessionId`, sequence, senderId, protocolVersion, expiry. Tutti i peer devono possedere già il brano. Nessuna sincronizzazione di PDF durante il primo POC.
6. Se nessun host ICE utilizzabile/mDNS bloccato/client isolati, registrare il motivo. Non richiedere camera o microfono solo per aggirare policy WebKit. Non aggiungere STUN/TURN internet. Verificare su Safari e PWA home screen. Eventuale permesso rete locale, se richiesto dal sistema, va gestito esplicitamente.
7. Estendere a quattro iPad: topologia a stella con leader e tre DataChannel. Il leader inoltra eventuali richieste degli altri peer, evitando loop; ogni peer accetta/rifiuta le richieste. Se leader cade, i dispositivi leggono locale, nuova sessione esplicita se necessario.
8. Reconnect: distinguere `disconnected`, `failed`, `closed`; backoff breve, heartbeat, tentativo recupero. ICE restart può richiedere nuova offerta/risposta; senza canale di segnalazione disponibile il nuovo QR è obbligatorio. Nessuna promessa di riconnessione automatica universale o push quando app sospesa.

### GO/NO-GO (obiettivi di collaudo, non prestazioni misurate)

- 4 iPad, hotspot mixer, internet/cellulare assenti; altri dispositivi nel limite dichiarato di 5 client.
- 100 notifiche di prova con app in primo piano e schermo attivo: almeno 99% consegnate per destinatario entro 1 s, p95 <= 500 ms, zero duplicati visibili; ACK applicativo per misurare, non nuova UI di conferma ricezione non selezionata.
- Sessione continuativa 2 ore, controllo mixer contemporaneo, nessuna interferenza audio/controllo osservata; annotare condizioni radio reali.
- 10 interruzioni Wi-Fi, sospensione app, spegnimento leader: lettura locale sempre disponibile; stato disconnesso mostrato; recupero entro 10 s quando possibile, altrimenti QR manuale esplicito. Nessuna notifica vecchia riapre brani dopo la riconnessione.
- Pairing di quattro dispositivi in massimo 3 minuti dopo addestramento; verificare QR ripetuti/scaduti, peer non autorizzato, versione incompatibile. Test con pedale fisico.
- GO solo se prove superate su configurazione reale. Se NO-GO, mantenere Brain/SSE; se problema è isolamento o radio, provare router già disponibile come diagnosi, non obbligare acquisto. L'obiettivo mixer-only resta non raggiunto finché non supera le prove. Se vincolo browser insuperabile, valutare app nativa separatamente (non autorizzata).

### Architettura proposta dopo GO

`LiveTransport` con adapter `FirebaseTransport`, `BrainSseTransport`, `DirectRtcTransport`; selezione esplicita locale, nessun fallback cloud silenzioso durante live. Le notifiche sono effimere, non operazioni di sync. Dedup con eventId, sequence per sessione, scadenza breve, mittente autenticato dalla sessione, limiti payload, ignorare mittente stesso. I dati musicali restano in IndexedDB della PWA HTTPS. Non usare BroadcastChannel per iPad diversi: opera nel contesto della stessa origine sul dispositivo. Il browser non può aprire un server TCP/UDP arbitrario. Non assumere che HTTPS -> HTTP LAN sia sempre ammesso: mixed content, CORS e permessi vanno testati. In caso NO-GO, bridge via export/import delta esplicito e mantenere UI HTTPS pronta offline; due origini non condividono IndexedDB.

## 4. Specifica dati/sync (proposta, adattare allo schema reale)

- Migrazione additiva con `schemaVersion`, `deviceId` pseudonimo locale, `revision` monotona server-side, `baseRevision`, `opId`, `deleted`/tombstone. Non fare affidamento su orologi client per stabilire vincitore. Conservare `shareId` e IDs allegati.
- Outbox IndexedDB nella stessa transazione del salvataggio locale; invio idempotente, ACK solo dopo commit remoto; errori temporanei non cancellano operazioni. Verifica permessi all'invio, non solo al salvataggio.
- Modifiche disgiunte: merge a tre vie su base nota. Stesso campo modificato da due editor: preservare entrambe le versioni e chiedere scelta. Tombstone vince su aggiornamenti ordinari; ripristino admin separato e con revisione. Watermark composto da timestamp server e ID, paginazione stabile; avanzare solo dopo commit locale. Test cambi contemporanei e pagine parziali.
- Allegati: hash SHA-256, dimensione, MIME e stato; manifest incrementale LAN. File incompleto mai esposto come pronto. Backup contiene manifest e tutti i byte necessari, non soltanto URL cloud. Evitare contenuti musicali nei log.
- Preferenze locali: `profileId`, `roleId`, `songId`, `partId`; mantenere fallback generico cantante/musicista. Non inviare impostazioni personali agli altri dispositivi.
- Conteggi: `performanceEventId` per esplicita registrazione; replay idempotente; conteggio locale per dispositivo/profilo, non sommare automaticamente contatori della band senza definizione condivisa di esecuzione.

## 5. Sicurezza e servizi: decisioni economiche

Le regole documentate di Storage consentono `read` a qualunque autenticato e `write` agli editor. Poiché write include delete, la regola separata delete/admin non revoca un allow più ampio. In Firestore l'editor può inoltre riportare `deleted:false` su un tombstone. Correggere e provare regole reali prima del rilascio. Gli URL Firebase con token di download eventualmente già distribuiti possono rimanere accessibili indipendentemente da nuove regole: verificare revoca/migrazione dei token. Non cambiare in produzione prima di backup/test.

| Servizio | Condizioni verificate o da verificare | Decisione |
|---|---|---|
| IndexedDB, Brain, WebRTC, Emulator | nessun canone di servizio | approccio base, dati persistenti non garantiti |
| Firestore Spark | Standard: 50k letture, 20k scritture, 20k cancellazioni/giorno entro quota gratuita [S6] | mantenere se possibile; esaurimento quota non blocca uso locale |
| Firebase Storage | Blaze pay-as-you-go richiesto dal 3 febbraio 2026 [S5]; eventuale free tier dipende dal bucket/regione | non attivare/upgrade; audit piano esistente e disponibilità allegati |
| R2 Standard | 10 GB-mese, 1M operazioni A e 10M B al mese incluse; oltre quota fatturazione [S7]; attivazione richiede profilo billing [S8] | HOLD, prototipo adapter senza bucket; nessuna migrazione distruttiva |
| Workers Free | 100k richieste/giorno [S9], limiti CPU; nessun upgrade | API facoltativa, hard fail locale e rate limiting |
| Google Drive | API/quota standard e spazio del proprio account [S10]; OAuth con gesto quando token scade [S11] | opt-in, backup mentre app attiva e autorizzata |
| GitHub Actions | runner standard repo pubblici gratuiti; repo privati quota secondo piano [S12] | limitare minuti/cache/artifact; niente eccedenze fatturabili |
| MusicBrainz | API gratuita per uso non commerciale, 1 richiesta/s media [S13] | verificare uso professionale; catalogo locale fallback |
| Sentry | Developer free [S14], verificare quota corrente nel pannello e disabilitare overage | solo errori sanitizzati, opzionale |

R2: Cloudflare ha annunciato aumento Standard a $0,0185/GB-mese per nuove sottoscrizioni dal 1 gennaio 2027, per esistenti dal 15 marzo 2027; egress diretto gratuito [S15]. Non è un servizio a costo zero garantito. Limiti applicativi e alert non equivalgono a un tetto di spesa assoluto. Con vincolo EUR 0 assoluto lasciare R2 disattivato. Mantenere IndexedDB + backup file, sync testuale Firestore se disponibile; per allegati eventualmente continuare con trasferimento locale/file, o chunks esistenti entro quota solo dopo audit. Nessuna duplicazione a pagamento.

Workers: verificare firma JWT e permessi, non fidarsi di email/ruolo forniti nel body. Le chiavi R2 e segreti backend non entrano nella PWA. Per backup Drive preferire `drive.file`; con token model non si può garantire rinnovo invisibile o upload periodico mentre app chiusa. Nessun servizio OAuth server-side permanente salvo approvazione. Smart tools deterministici, nessuna LLM/API a pagamento; eventuali risultati esterni facoltativi non devono inviare testi/accordi.

## 6. Piano test e rilascio

| Test | Metodo | Gate |
|---|---|---|
| Security rules | Emulator suite + staging per integrazioni non simulate | 03–05 |
| Migrazione | fixture backup vecchio, ruoli generici e allegati; checksum e restore | 09,10,16,23 |
| Offline | iPad reale: modalità aereo con Wi-Fi spento, cold start PWA, brani/PDF, import/edit e pedale | 07,12,16,27 |
| Sync | 2 editor, modifiche concorrenti stesso/diverso campo, delete vs edit, quota, retry e crash | 17–20,29 |
| LAN | 2/4 iPad, Ui24R interno, no internet, 100 messaggi e 2 ore | 07,11–15,19,21–22 |
| UI e pedale | iPadOS reale, rotazione, tastiera, focus editor, zoom, ruoli e conferma | 21–28 |
| Servizi | mock offline, OAuth revoca, quota, token invalidi, sanitizzazione, feature flag OFF | 29–34 |
| Parser | fixture ChordPro/OnSong, slash chord, accordi italiani, parole non alterate | 35–38 |
| Release | tag stabile, backup, preview, CI, rollback verificato, versioni app/cache allineate | 08,09,39 |

Definition of Done per ticket: implementazione + test + esito riproducibile + documentazione + comportamento offline + costo verificato + revisione; nessun ticket marcato concluso senza evidenza. Rilasciare piccoli incrementi; evitare aggiornamenti durante serata (procedura manuale; feature blocco aggiornamenti non selezionata). Test WebKit desktop non sostituisce iPadOS fisico.

## 7. Moduli suggeriti (non prescrivere riscrittura)

- `docs/db.js`, `docs/sync.js`: outbox, migrazioni, revisioni, conflitti e backup.
- `docs/live/transport.js`, `docs/live/direct.js`: interfaccia e POC; preservare SSE/Firebase esistenti.
- `docs/chordpro.js`: lint/import/normalizzazione; `docs/preferences.js`: ruoli e preferenze/pedali.
- `brain/server.js`: PIN, sessioni, diagnostics e manifest LAN; non introdurre framework runtime.
- `firebase/*.rules`, `tests/rules/`, `tests/sync/`, `.github/workflows/`: test e CI.
- `workers/` solo se necessario e approvato per API opzionale; `docs/services/` adapter Drive/MusicBrainz/Sentry/R2 con flag. Percorsi proposti, verificare quelli esistenti prima di creare file.

## 8. Prerequisiti NON selezionati — non implementarli automaticamente

| Prerequisito separato | Motivo / decisione |
|---|---|
| Verifica email o migrazione ad autorizzazioni UID affidabili | Regole basate su email non verificate possono consentire impersonificazione. Richiedere approvazione prima di imporre verifica o migrare ruoli; audit obbligatorio e blocco release cloud se vulnerabile. |
| Protezione elenco membri | Regole attuali permettono lettura agli autenticati. Necessaria per privacy di eventuale rilascio pubblico; non modificare oltre ticket senza consenso. |
| Autenticazione dispositivi LAN su tutte le API Brain | PIN admin non protegge necessariamente `/live` e libreria. POC Direct richiede pairing autenticato come criterio intrinseco; estensione generale Brain richiede approvazione. |
| Validazione allegati e notifiche live globali | Controlli minimi dei nuovi endpoint sono parte della loro sicurezza; revisione globale endpoint esistenti richiede autorizzazione. |
| Revisioni per singola parte e cronologia completa | Merge F2 può usare revisioni e base snapshot interne; UI cronologia/versioni e revisionamento granulare generalizzato non selezionati. |
| Ottimizzazione completa archiviazione allegati | R2 richiederebbe migrazione dei chunks/Storage e pulizia controllata. Nessuna rimozione duplicati senza consenso e backup. |
| Console Band Leader, ruolo persistente con permessi, apertura automatica | Non necessari al popup con conferma; Direct usa coordinatore temporaneo di sessione, non una nuova console o cambio automatico. |
| Blocco aggiornamenti live | Per ora procedura operativa di non aggiornare durante serata; feature UI rimane fuori scope. |
| Esportazione standard ChordPro, multi-band, eventi, dashboard, native app | Non selezionati. Non introdurre implicitamente. |
| Attivazione billing R2/Blaze, piano MusicBrainz commerciale | Incompatibili con zero spesa senza consenso; HOLD. |

## 9. Istruzione finale per l'agente

Primo output: audit repository con elenco file/branch, versioni, piano Firebase/Storage effettivo, rischi, copertura test, backup disponibile, proposta PR F0 e piano POC F1. Segnalare i prerequisiti bloccanti al proprietario. Poi eseguire F0 in staging, POC F1 su hardware con proprietario, registrare GO/NO-GO, e procedere per ticket. Non dichiarare Direct funzionante senza test fisico; non pubblicare regole o deploy di produzione, cancellare allegati o sottoscrivere servizi a pagamento senza consenso. Le stime sono progettuali e non verificate sul codice.

## 10. Riferimenti esterni (verificati il 12 dicembre 2026)

- S1 — Harman, Ui24R Hotspot Clients (24/09/2026): https://help.harmanpro.com/ui24-hotspot-clients
- S2 — WebRTC peer connections: https://webrtc.org/getting-started/peer-connections
- S3 — WebKit, data channel local candidates: https://bugs.webkit.org/show_bug.cgi?id=174500 ; https://webkit.org/blog/7763/a-closer-look-into-webrtc/
- S4 — WebKit storage policy: https://webkit.org/blog/14403/updates-to-storage-policy/
- S5 — Firebase Storage billing changes: https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024
- S6 — Firestore quotas: https://firebase.google.com/docs/firestore/quotas
- S7 — R2 pricing: https://developers.cloudflare.com/r2/pricing/
- S8 — R2 activation/billing: https://developers.cloudflare.com/changelog/post/2026-11-25-activate-pay-as-you-go-cli-mcp/
- S9 — Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- S10 — Drive API quota: https://developers.google.com/workspace/drive/api/guides/quotas ; scope: https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- S11 — Google OAuth token model: https://developers.google.com/identity/oauth2/web/guides/use-token-model
- S12 — GitHub Actions: https://docs.github.com/en/actions/concepts/billing-and-usage
- S13 — MusicBrainz API: https://musicbrainz.org/doc/MusicBrainz_API ; https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting
- S14 — Sentry Developer: https://www.sentry.help/en/articles/16738709-changes-to-legacy-developer-plans-september-2026 ; https://sentry.io/pricing/
- S15 — R2 2027 price change: https://developers.cloudflare.com/changelog/post/2026-12-08-r2-pricing-update/
- S16 — Storage rules core syntax: https://firebase.google.com/docs/storage/security/core-syntax

---
Documento progettuale: nessuna implementazione, configurazione cloud, attivazione billing o prova fisica è stata eseguita.
