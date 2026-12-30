# OFFsong — Guida completa

App **gratuita** e **offline** per gestire testi/accordi, repertori e scalette dal vivo:
alternativa leggera a OnSong, senza abbonamento. È una **PWA** (si installa su iPad e si usa
dal browser su Mac/PC) con sincronizzazione **online opzionale** e una **modalità palco**
che funziona senza internet.

- **Online (installazione / aggiornamenti):** `https://offsongapp.pages.dev`
  (Cloudflare Pages, si aggiorna da solo dal branch di sviluppo)
- **Sync online (invito):** Firebase, progetto `offsong-9afbc` (Firestore + Auth)
- **Admin:** `magicmusictp@gmail.com`
- **Versione app:** indicata accanto a “Impostazioni” (es. `v36`). Ad ogni rilascio si
  allineano `APP_VERSION` (in `docs/app.js`) e `CACHE` (in `docs/sw.js`).

---

## 1. Ruoli: Cantante / Musicista
Ogni dispositivo ha **“Il mio ruolo”**. Aprendo un brano mostra automaticamente la **tua** vista:
- **Cantante →** testo & accordi (in alto)
- **Musicista →** primo spartito/allegato (PDF o immagine)

Alla prima apertura di un **link/QR** condiviso l'app chiede *“Sei cantante o musicista?”*
(poi modificabile in Impostazioni). È la base della “modalità band”.

## 2. Il brano (multi-parte)
Un brano è un contenitore con:
- metadati: **titolo** (sempre MAIUSCOLO), artista, tonalità, capo, **BPM**, **tag**
- una o più **parti**, ciascuna con un **ruolo/strumento** e un tipo:
  testo **ChordPro**, **PDF** o **immagine**

**Titoli sempre maiuscoli:** i titoli esistenti sono stati convertiti una volta sola e la
casella del titolo nell'editor forza il MAIUSCOLO durante la digitazione.

**Lista brani laterale ☰** (pagina del brano e FULLpage, anche nella scaletta in esecuzione;
il pulsante è in alto a destra, grande e con il bordo):
apre a destra la lista in cui stai lavorando — la scaletta o il repertorio da cui hai aperto il
brano (anche in FULLpage, dopo una modifica o dopo aver scelto altri brani dal pannello), oppure
la libreria come la stavi guardando — con il brano attuale evidenziato. I brani aggiunti al volo
in esecuzione sono in fondo, segnati ＋.
La casella in alto cerca **dentro quella lista**; spunta **«Cerca in tutta la libreria»** per
cercare ovunque. All'apertura la casella è **sempre vuota** e la spunta tolta (se rientri nella
casella con del testo, è già selezionato: scrivi e riparte da capo). Tocca un brano per aprirlo;
si chiude con ✕, toccando fuori o con Esc.
- In **FULLpage** un brano fuori elenco (es. una richiesta) entra subito dopo quello attuale:
  «‹ Prec» ti riporta dov'eri. Nella **scaletta in esecuzione** entra dopo il brano a schermo,
  segnato «fuori scaletta». La scaletta e i repertori salvati **non cambiano**.

**Titolo del brano** (pagina normale **e** FULLpage): giallo nel tema Scuro e Palco, rosso nel
Chiaro, e cresce o si rimpicciolisce insieme al testo con il **pinch-to-zoom** (si può pizzicare
anche sopra il titolo).

La lista del pannello ☰ **scorre sempre col dito**, qualunque sia il contenuto (lista o risultati
della ricerca), senza trascinare la pagina sotto.

## 3. Libreria e ricerca
- Ordinamento A→Z / artista / recenti; filtri per **tag**.
- **Ricerca intelligente:**
  - **1 sola lettera = iniziale** → mostra tutti i brani la cui **prima lettera del titolo**
    corrisponde, **escludendo l'articolo** (il/lo/la/i/gli/le/un/uno/una/l'/un').
    Es.: `F` elenca tutti i titoli che iniziano per F.
  - **da 2 lettere in poi** → ricerca normale nel testo.
- **Uscendo da un brano** (freccia *back*) torni alla **lista da cui l'hai aperto** — libreria,
  repertorio o scaletta, con la stessa ricerca — e il brano appena lasciato è la **terza voce**
  visibile, evidenziato per un attimo. Se è tra i primi due dell'elenco, o se l'elenco intero sta
  nello schermo, la lista resta ferma e il brano è solo evidenziato.
- **Inverti tema:** in Impostazioni il primo pulsante passa al volo da Scuro (o Palco) a Chiaro e
  ritorno; la riga *Tema* sotto resta per scegliere direttamente Chiaro / Scuro / Palco.

## 4. Accordi, trasposizione, tempo
- Accordi **ChordPro** allineati alle sillabe; righi solo-accordi (intro) resi come gli accordi inline.
- **Trasposizione** (+/- semitoni) e **Capo**, con la tonalità mostrata.
- **Enarmonia** (v58): la tonalità ha sempre il suo **nome abituale** — maggiori C Db D Eb E F F# G
  Ab A Bb B, minori Cm C#m Dm Ebm Em Fm F#m Gm G#m Am Bbm Bm — e gli accordi la seguono (in Bbm si
  leggono Bbm, Ebm, non A#m, D#m). Se il testo è scritto nell'enarmonico (es. A#m), si vede
  riscritto anche senza trasporre. Gli accordi «presi in prestito» (Bb in La minore, D/F# in Fa)
  restano come scritti.
- **Pulsazione del tempo:** all'apertura un tondino batte il **BPM** per ~15s (parte a tempo
  anche un sostituto). Campo BPM per brano; tocca per ripetere.
- **Pinch-to-zoom** a due dita per la dimensione del testo (anche gesto nativo iOS).
- **Tonalità da un elenco** (v54): Impostazioni → **«⬇︎ Importa BPM e tonalità»** con un file
  elenco (titolo, artista, `playKey` = tonalità in cui la suonate; anche `Lam`, `Sib`, `Fa#m`).
  L'app imposta il **Tono** di ogni brano (tonalità di esecuzione − tonalità scritta), il testo
  non cambia e il Tono si sincronizza a tutti. Se la tonalità scritta manca la deduce dagli
  accordi, ma solo se è netta; i casi dubbi (incerta, maggiore/minore diversi, titoli doppi,
  non trovati) **si saltano** e sono elencati nel riepilogo, che compare **prima** di applicare.
  In libreria la pillola della tonalità mostra quella in cui il brano **suona**.

## 5. Importare un brano
- **Da OnSong (ChordPro):** riconosce sezioni (Intro/Verse/Chorus…), artista da `{subtitle}`,
  accordi strumentali, tonalità. Importa anche **più file** insieme (Impostazioni → Importa file).
- **Da siti di accordi (es. Ultimate Guitar):** copia il testo, incollalo nell'editor e usa
  **“ottimizza accordi”** → pulisce e converte “accordi sopra il testo” in ChordPro.
- **Accordi italiani → anglosassoni:** se scrivi `Do Re Mi…`, al salvataggio vengono convertiti
  in `A B C…`. La conversione tocca **solo** gli accordi, **mai** le parole del testo
  (es. “la mia casa” resta testo).
- **Link / QR:** dal brano *Condividi → QR* (solo testo/accordi) o *Copia link* `#song=`.
  Chi apre il link si vede chiedere il ruolo e il brano si **fonde** senza duplicare.
  Gli **spartiti PDF** non entrano nel QR (troppo grandi): per quelli *Condividi → File (AirDrop)*.

## 6. Repertori e Scalette (sono due cose diverse)
- **Repertori** 📚 — raccolte di brani tenute **in ordine alfabetico**, **senza** frecce ▲▼
  (solo i tag, come la lista brani normale). Servono a organizzare, non a scalettare.
- **Scalette** 🎼 — l'**ordine di esecuzione** della serata: riordini con ▲▼ e premi
  **▶ Esegui scaletta**. In esecuzione scorri **di continuo** attraverso tutti i brani,
  uno dopo l'altro, **senza uscire e rientrare** da ogni brano.
- **Ricerca nei repertori** 🔎 — nella schermata *Repertori* scrivi il nome di un repertorio
  **oppure di un brano/artista**: vedi quali repertori lo contengono («contiene …») e,
  aprendolo, la ricerca ti porta già al brano. Dentro un repertorio la casella filtra i suoi
  brani (1 lettera = iniziale, come in libreria). Anche **+ Brani** ha la sua casella di ricerca.
  Le scalette non hanno la casella (sono corte e lì conta l'ordine ▲▼).
- **+ Brani** — tocca un brano per metterlo nel repertorio/scaletta: la pillola diventa
  **rossa** con «✓ aggiunto»; toccala di nuovo per toglierlo (torna grigia «+ aggiungi»).
- **Tonalità del repertorio/scaletta** (v55, dalla v56 sempre attive) — aprendo un brano **da un
  repertorio o da una scaletta** (pagina, FULLpage, scaletta in esecuzione), «Tono» cambia la
  tonalità **solo lì** (accanto a «Tono» compare il nome della lista): l'elenco principale **non
  cambia**. Utile per chi canta in tonalità diverse (es. «mary & co»). *Reset* torna alla tonalità
  dell'elenco principale. Per cambiare anche quella: apri il brano dalla **libreria** e usa «Tono»,
  oppure, dal repertorio, **«↦ anche nell'elenco»** (compare quando le due tonalità sono diverse).
  Nella lista le pillole **rosse** sono le tonalità impostate lì. **«⬇︎ Importa tonalità»** le
  imposta tutte da un elenco (stesso formato e stesse regole di «Importa BPM e tonalità»);
  **«⬆︎ Esporta elenco»** dà l'elenco della lista con le tonalità attuali. Si sincronizzano a tutti.
  Negli elenchi i titoli si abbinano anche se scritti in modo diverso (v57): accenti, apostrofi,
  punteggiatura e «&» non contano, e se l'artista non coincide basta il titolo, purché unico.
- **Sincronizzazione automatica** (v53) — se sei editor (o admin) e online, ogni modifica a un
  repertorio o a una scaletta (crearla, aggiungere/togliere brani, ▲▼, rinominarla) parte da sola
  verso il cloud un paio di secondi dopo l'ultimo tocco: puoi aggiungere brani a raffica, parte un
  solo sync alla fine. Gli altri la ricevono al loro sync successivo (apertura dell'app o
  «↻ Sincronizza ora»).

## 7. 🔔 Notifica alla band (la funzione chiave)
Un membro apre un brano e tocca la **campanella 🔔** (in fondo alla riga dei comandi, **tutta a destra**;
*Reset* resta vicino al “＋”). Tutti gli altri ricevono un **popup persistente** che possono:
- **annullare con ✕**, oppure
- **aprire il brano** — ma **nella loro vista di ruolo** (cantante → testo&accordi,
  musicista → primo spartito).

Due trasporti, automatici a seconda di dove sei:
- **Online** (connessi a internet, loggati): via **Firebase** (`/live`).
- **Offline, in modalità palco:** via il **“cervello”** sulla rete locale (realtime, SSE).

## 8. Modalità palco — “il cervello” (offline, senza internet)
Una PWA su iPad **non** può mandare notifiche offline da iPad a iPad (limiti di iOS). La soluzione
è un piccolo **relay** sulla rete locale — il **cervello** — un **telefono Android** (o un PC)
collegato alla **stessa rete del mixer**. Il cervello:
1. **serve l'app** in locale → gli iPad aprono `http://<ip-del-cervello>:8080`;
2. **rimbalza le notifiche 🔔** tra i dispositivi, in tempo reale;
3. **distribuisce la libreria** (caricata dall'admin su `/admin`);
4. **inoltra immagini/screenshot** a tutti (vedi §9).

L'app capisce da sola di essere “in modalità palco” quando è aperta via `http://…` (non `localhost`):
in quel caso usa il cervello e **non** Firebase.

### Rete consigliata (a prova di isolamento)
Il mixer **Soundcraft Ui24R** ha una porta **Ethernet**: non ci si fida del suo access point interno
(l'isolamento tra client non è documentato). Topologia scelta:

```
Router (es. Vodafone RHG3006, anche OFFLINE)  ──Wi-Fi──  iPad + cervello
        │
        └── cavo Ethernet ──  Soundcraft Ui24R  (porta "ETHERNET", non "ETHERNET 2")
```

Tutti sul **Wi-Fi del router** (non sulla rete “guest”). Il mixer **via cavo** è più affidabile
del suo Wi-Fi. Non serve alcuna connessione a internet.

### Avvio sul telefono Android (Termux) — una volta
1. Installa **Termux** (da F-Droid).
2. In Termux:
   ```
   pkg install -y nodejs git
   git clone --depth 1 -b claude/onsong-lightweight-alternative-gj4xme https://github.com/magicmusictp-clawdbot/Clawdbot
   cd Clawdbot/brain
   ```
3. Avvio con **un solo comando** (alias già pronti nel `brain/README.md`): `cervello`
   (tiene sveglio il telefono e avvia il server). Per aggiornare l'app quando **c'è** internet: `aggiorna`.

Dettagli completi in **`brain/README.md`**. All'avvio il cervello stampa gli indirizzi da aprire
sugli iPad e il link `/admin` per caricare la libreria (file di backup `.offsong.json`).

## 9. 📷 Immagine/screenshot a tutta la band (solo modalità palco)
In modalità palco appare in basso a destra un pulsante **📷**. Chi guida tocca, sceglie
**Scatta foto** o **Libreria foto** (dove stanno anche gli screenshot iOS), e l'immagine compare
**a schermo intero su tutti gli iPad** — per seguire e improvvisare al volo. Si chiude con **✕**.
L'app rimpicciolisce la foto prima di inviarla (velocissimo sulla LAN). Il cervello tiene solo le
ultime immagini in memoria: **niente** finisce su disco o nel database. Fuori dalla modalità palco
il pulsante non compare (per non consumare quota Firebase con le immagini).

## 10. Come le modifiche arrivano al database (sync online)
- Il salvataggio è sempre **prima in locale** (IndexedDB): funzioni anche offline.
- Quando sei **online e loggato come editor**, la modifica viene **sincronizzata** su Firebase:
  da sola quando salvi un brano o modifichi un repertorio/una scaletta (v53), all'apertura
  dell'app, al ritorno online, oppure con **«↻ Sincronizza ora»** in Impostazioni.
  Il sync è **incrementale** (manda solo ciò che è cambiato) per restare nella quota gratuita.
- **Barra di caricamento:** se il sync dura più di un attimo, in basso a destra compare una barra
  con la percentuale complessiva e il passo in corso: *1/3 Scarico brani e repertori*,
  *2/3 Scarico spartiti e immagini* (contati a blocchi: sono la parte lenta), *3/3 Carico le
  modifiche* (solo per chi è editor; per chi legge soltanto i passi sono 2). A fine lavoro diventa
  verde con «Sincronizzazione completata» e sparisce. I brani compaiono in libreria già alla fine
  del passo 1, mentre gli spartiti finiscono di scaricarsi. In FULLpage la barra non si vede.
- **Invito:** solo gli indirizzi presenti in `/editors` (possono scrivere) e `/members` (leggono)
  accedono; l'admin è per email. Vedi **`firebase/SETUP.md`** e `firebase/firestore.rules`.
- **Quota Firebase esaurita (piano gratuito):** le modifiche restano salve in locale e si caricano
  più tardi; la quota si azzera **verso mezzanotte Pacific** (≈ le 9:00 in Italia). Un banner rosso
  in console Firebase segnala il superamento.
- **Serata con SIM (scenario):** se ti colleghi temporaneamente a internet (iPad con SIM), ti rilogghi
  e aggiungi un brano **nell'app normale (online)**, quello **viene sincronizzato** e **resta** nel
  database. Attenzione: i brani aggiunti dentro la **modalità palco** (via cervello) **non** vanno al
  database — quella è una copia locale per la serata. Per renderli permanenti, inseriscili nell'app
  online.

> ⚠️ Dopo aver modificato `firebase/firestore.rules` vanno **ripubblicate** dalla Console Firebase.

---

## Struttura del progetto
```
docs/                 ← l'app (servita statica, niente build)
  index.html, app.js, chordpro.js, styles.css, sw.js, manifest…
  library.json        ← contenuti utente a runtime (NON versionato)
brain/                ← il "cervello" di palco
  server.js           ← relay Node senza dipendenze (app + 🔔 + immagini + /admin)
  cervello.sh         ← avvio con un comando
  README.md           ← setup rete + Termux
  www/library.json    ← libreria servita dal cervello (NON versionato)
firebase/
  firestore.rules     ← regole di accesso (invito)
  SETUP.md            ← come configurare Firebase
GUIDA.md              ← questo documento
FEATURES.md           ← specifica funzionale storica (fasi 1–3)
README.md             ← panoramica breve
```

## Note per lo sviluppo
- **Branch di sviluppo:** `claude/onsong-lightweight-alternative-gj4xme` (push solo qui).
- **Versioni:** ad ogni rilascio bumpa insieme `APP_VERSION` (`docs/app.js`) e `CACHE` (`docs/sw.js`).
- Il **service worker** è cache-first con aggiornamento in background; `/live/` e `library.json`
  sono **sempre** presi dalla rete (mai dalla cache).
- Niente passo di build: vanilla JS a moduli ES.
