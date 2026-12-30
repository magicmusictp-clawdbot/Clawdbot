# OFFsong — Specifica funzionale (concordata)

App leggera **gratis** e **offline** per gestire testi/accordi e scalette dal vivo,
alternativa a OnSong. Formato: **PWA** installabile su iPad e usabile da browser su Mac/PC.
Priorità dell'utente: **nessun abbonamento**, **funziona offline** (rete del mixer Ui24R, senza internet),
pedale **Bluetooth in modalità tastiera**.

## Modello dati chiave — brano "multi-parte"
Un brano non è un singolo testo, ma un contenitore con:
- metadati: titolo, artista, tonalità, capo, **tag** (genere/lingua/evento…)
- una o più **parti**, ciascuna con:
  - **ruolo/strumento** (es. Voce+accordi, Sax, Basso, Tastiere…)
  - **tipo**: testo ChordPro **oppure** PDF **oppure** immagine
- **BPM** (tempo) per brano
Ogni dispositivo ha un'impostazione **"Il mio ruolo"** (almeno: **Cantante** / **Musicista**):
aprendo un brano mostra automaticamente la parte del proprio ruolo — Cantante → testo/accordi,
Musicista → PDF spartito (con un default, es. accordi, se per quel ruolo non c'è nulla).
Alla **prima apertura di un link/QR condiviso** l'app chiede *"Sei cantante o musicista?"* e imposta
il ruolo (poi modificabile nelle impostazioni). Questo è anche il fondamento della futura "modalità band".

### Libreria collaborativa (si arricchisce coi contributi dei musicisti)
Ogni musicista può allegare **il suo spartito** a un brano, taggato col suo ruolo. Condividendo e
reimportando, i brani si **fondono** (merge) invece di duplicarsi: il repertorio "master" accumula
gli spartiti di tutti i ruoli, così un **musicista sostituto** trova già pronte le risorse del suo ruolo.
Perché la fusione funzioni tra dispositivi, ogni brano ha un **ID condiviso stabile** (match per ID,
in alternativa per titolo+artista, senza duplicati). La riproduzione di brani e spartiti, una volta
scaricati sul dispositivo, **gira sempre offline**. La propagazione *automatica* dei contributi in rete
è parte del "sync" (Fase 3); la versione **manuale via AirDrop/file ottiene lo stesso risultato**.

## Fase 1 — FATTA ✅
- Libreria con ricerca, salvata in locale (IndexedDB)
- Visualizzazione accordi ChordPro, allineati alle sillabe
- Trasposizione (+/- semitoni) e Capo, con tonalità mostrata
- Auto-formattazione "accordi sopra il testo" → ChordPro
- Temi: chiaro, scuro, **Palco** (nero / testo bianco / accordi colorati)
- Scalette: crea, ordina, esegui
- Modalità esecuzione a tutto schermo: **pedale BT (tastiera)** + autoscroll
- **Pulsazione visiva del tempo**: all'apertura di un brano, un tondino batte il **BPM** per ~15s
  (per far partire a tempo anche un batterista sostituto). Campo BPM per brano; tocca per ripetere.
- Backup: esporta/importa file

## Fase 2 — DA FARE (migrazione & organizzazione)
1. ✅ **Brano multi-parte + "Il mio ruolo"** (fondamento modalità band) — accordi + spartiti, schede per scegliere la vista
2. ✅ **Ruolo Cantante/Musicista** — scelta al primo avvio, default accordi vs spartito, modificabile in Impostazioni
   *(la richiesta del ruolo direttamente dal link/QR arriva insieme al QR, punto 7)*
3. ✅ **Tag + ordinamento** libreria (A→Z / artista / recenti; filtri per tag)
4. ✅ **PDF / immagini** come parti di un brano (spartiti scansionati)
5. ✅ **Import da OnSong (ChordPro)** — riconosce sezioni testuali (Intro/Verse/Chorus…), artista da `{subtitle}`,
   accordi "nudi" strumentali, tonalità; importa anche **più file in una volta** (Impostazioni → Importa file ChordPro)
5b. ✅ **Incolla da siti di accordi** (jam session) — editor: *📋 Incolla da appunti* pulisce testo copiato da
   Ultimate Guitar & simili (sezioni tra `[ ]`, accordi sopra il testo). Supporto **import da link** `#import=` per una
   futura **scorciatoia iOS** "Importa in OFFsong" nel menù Condividi.
   > Nota: il bottone nativo "Add To OnSong" dentro il menù Condividi di Safari **non è possibile per una PWA** su iOS;
   > le alternative sono *copia→incolla* (fatto) e la *scorciatoia iOS* (quasi un tap, setup una tantum).
6. ✅ **Condivisione + import-merge (AirDrop/file)**
   - ✅ "＋ Aggiungi il mio spartito" rapido dal brano (chiede il ruolo/strumento, lo allega)
   - ✅ esporta/invia **brano**, **scaletta** o **tutta la libreria** con tutte le parti/spartiti
     (foglio Condividi iOS → AirDrop/File; fallback: scarica un file `.offsong.json`)
   - ✅ import **intelligente** (Impostazioni → *Unisci da un collega*): fonde i brani
     (match per **ID condiviso** o titolo+artista), niente duplicati → arricchisce media/tag/parti; importa anche le scalette
   - ✅ **ID condiviso stabile** (`shareId`) assegnato a ogni brano
7. ✅ **QR code / link** per passare un brano ai colleghi
   - ✅ dal brano: *Condividi → QR* (solo testo/accordi) oppure *Copia link* `#song=`
   - ✅ chi apre il link per la prima volta vede la richiesta *"Sei cantante o musicista?"* (punto 2) e il brano si **fonde** senza duplicare
   - gli **spartiti PDF** non entrano nel QR (troppo grandi): per quelli si usa *Condividi → File (AirDrop)*

## Fase 3 — FATTA ✅ (band, console & palco)
8. ✅ **Modalità band — "🔔 Notifica alla band"** — un membro apre un brano e tocca la
   **campanella 🔔** (in fondo alla riga comandi, tutta a destra; *Reset* resta vicino al “＋”).
   Tutti gli altri ricevono un **popup persistente** che possono annullare con ✕ oppure aprire,
   e il brano si apre **nella loro vista di ruolo** (cantante → testo&accordi, musicista → spartito).
   Due trasporti, automatici:
   - **Online** (internet + login): via **Firebase** (`/live`).
   - **Offline, in modalità palco:** via il **“cervello”** sulla rete locale (realtime, SSE).
   > Nota tecnica confermata: su iOS le web app **non** possono fare notifiche push offline né
   > rete peer-to-peer tra iPad. Soluzione adottata → il **cervello**: un telefono **Android**
   > (o un PC) sulla stessa rete del mixer che serve l'app via `http://…:8080` e rimbalza le
   > notifiche. Niente hub Mac, niente app nativa, niente abbonamento.
8b. ✅ **Il “cervello” di palco** (`brain/server.js`, Node senza dipendenze) — serve l'app in
   locale, rimbalza le 🔔, distribuisce la **libreria** (pagina `/admin`) e inoltra
   **immagini/screenshot** a tutti (pulsante 📷, a schermo intero su ogni iPad: si seguono e si
   improvvisa al volo). Avvio con **un comando** (`cervello`) su Termux. Rete consigliata:
   **router (anche offline) + Ui24R via cavo Ethernet + iPad/cervello sul Wi-Fi del router**.
   Setup completo in `brain/README.md`; panoramica in `GUIDA.md`.
9. ✅ **Console/sync** — le modifiche compaiono **senza passare un file**: sync **cloud
   incrementale** via Firebase (qualunque dispositivo, non solo il Mac), invito-only
   (`/editors`, `/members`, admin per email). Dettagli in `firebase/SETUP.md`.
11. ✅ **Incolla da sito** (jam) — copia da Ultimate Guitar & simili + **“ottimizza accordi”**
   (pulizia e conversione in ChordPro). Lo **scraping automatico** di siti terzi resta escluso
   (fragile e spesso vietato): si usa copia→incolla.

### Extra aggiunti in Fase 3
- ✅ **Enarmonia della tonalità** (v58): Bbm e non A#m, Eb e non D#…; gli accordi seguono il nome.
- ✅ **Abbinamento tollerante dei titoli** negli elenchi di tonalità (v57): accenti, apostrofi,
  punteggiatura e artista scritto diversamente non impediscono l'abbinamento (titolo unico).
- ✅ **Tonalità del repertorio sempre separate** (v56): senza spunta, il Tono cambiato aprendo un brano
  da un repertorio/scaletta vale solo lì; l'elenco principale si cambia dalla libreria o con
  «↦ anche nell'elenco».
- ✅ **Tonalità proprie di un repertorio/scaletta** (v55): con la spunta, il Tono dei brani aperti da
  lì vale solo lì (es. un'altra cantante); l'elenco principale non cambia. Import/export delle
  tonalità del repertorio. Sul cloud: campi `ownKeys`/`tones` del repertorio (scritti con
  `mergeFields`, così un tono tolto sparisce davvero); le regole Firebase non cambiano.
- ✅ **Tonalità di esecuzione da un elenco** (v54): Impostazioni → «Importa BPM e tonalità» legge un
  elenco (titolo, artista, tonalità in cui la suonate) e imposta il **Tono** dei brani, senza toccare
  il testo; la tonalità scritta, se manca, si deduce dagli accordi solo quando è netta. I casi dubbi
  si saltano e compaiono nel riepilogo. In libreria la pillola mostra la tonalità in cui il brano suona.
- ✅ **Repertori e scalette si sincronizzano da soli** (v53) dopo ogni modifica (crea, aggiungi,
  togli, ▲▼, rinomina), con un solo sync a fine raffica; nel «+ Brani» la pillola «✓ aggiunto» è rossa.
  Una modifica fatta mentre il sync carica il repertorio non va più persa (test 15 della suite sync).
- ✅ **Scalette vs Repertori** separati: i **Repertori** restano in ordine alfabetico senza ▲▼;
  le **Scalette** tengono l'ordine di esecuzione (▲▼) e si eseguono con **scorrimento continuo**
  tra i brani (▶ Esegui scaletta), senza uscire/rientrare da ogni brano.
- ✅ **Titolo colorato e col pinch anche nella pagina del brano** (v51); lista ☰ sempre
  scorrevole; aggiornamento dell'app che non riusa mai file vecchi dalla cache del browser.
- ✅ **Lista ☰ fedele al repertorio** (v50): resta quella del repertorio/scaletta d'origine anche in
  FULLpage e dopo modifica/salva; ricerca dentro la lista, con la spunta «Cerca in tutta la libreria».
- ✅ **Lista brani laterale ☰** (v49) nella pagina del brano e in FULLpage: lista del contesto
  (scaletta/repertorio/libreria) + ricerca in tutta la libreria, sempre vuota all'apertura; brani
  fuori elenco inseriti al volo in esecuzione senza toccare scalette e repertori salvati.
- ✅ **Titolo in FULLpage** (v49): giallo su Scuro/Palco, rosso su Chiaro, segue il pinch-to-zoom.
- ✅ **Barra di caricamento della sincronizzazione** (v48): percentuale complessiva e passo in corso
  (brani, spartiti a blocchi, caricamento); i brani compaiono prima che finiscano gli spartiti.
- ✅ **Ritorno alla lista** (v47): uscendo da un brano si torna alla lista d'origine con il brano
  come terza voce visibile, evidenziato.
- ✅ **Inverti tema** (v47): pulsante in cima alle Impostazioni (Scuro/Palco ↔ Chiaro).
- ✅ **Ricerca nei repertori** (v45): nell'elenco dei repertori (per nome o per brano contenuto),
  dentro un repertorio e nel foglio **+ Brani**; stessa regola della libreria (1 lettera = iniziale).
- ✅ **Titoli sempre MAIUSCOLO** (migrazione una tantum + forzatura nell'editor).
- ✅ **Accordi italiani → anglosassoni** al salvataggio (`Do Re Mi` → `A B C`), senza toccare il testo.
- ✅ **Ricerca per iniziale**: 1 sola lettera = iniziale del titolo (escluso l'articolo); da 2 lettere, ricerca normale.

## Fase 4 — DA FARE (opzionale)
10. **Suggerimenti AI** per ampliare il repertorio (non ancora realizzato).

## Escluse per ora (si possono aggiungere dopo)
Metronomo, tracce audio/backing, layout a 2 colonne, diagrammi accordi,
note/pause in scaletta, annotazioni a penna, MIDI verso il mixer, numeri di Nashville.

## Vincoli tecnici onesti
- Installazione offline su iPad: la PWA va caricata **una volta** da un indirizzo **https**
  (GitHub Pages / Netlify), poi "Aggiungi alla schermata Home" → funziona offline per sempre.
- Pedali **solo-MIDI** non supportati dalla web app su iOS (ok quelli in modalità tastiera).
- Distribuire ai colleghi: con la PWA basta un link (vantaggio grande rispetto alla nativa).
