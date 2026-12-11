# OFFsong — Documento unico di revisione

> Documento **autosufficiente** per rivedere l'intera app in un solo file: cos'è, cosa fa,
> com'è fatta, come si usa dal vivo e online, e una **checklist di revisione** finale.
> Consolida: `README.md`, `FEATURES.md`, `GUIDA.md`, `brain/README.md`, `firebase/SETUP.md`
> e le regole di sicurezza.

**Indice**
1. [Panoramica](#1-panoramica)
2. [Dove gira e versioni](#2-dove-gira-e-versioni)
3. [Funzionalità complete (stato)](#3-funzionalità-complete-stato)
4. [Modello dati del brano](#4-modello-dati-del-brano)
5. [Ruoli, libreria e ricerca](#5-ruoli-libreria-e-ricerca)
6. [Accordi, trasposizione, tempo](#6-accordi-trasposizione-tempo)
7. [Importare un brano](#7-importare-un-brano)
8. [Repertori e Scalette](#8-repertori-e-scalette)
9. [🔔 Notifica alla band](#9--notifica-alla-band)
10. [Modalità palco — il "cervello"](#10-modalità-palco--il-cervello)
11. [📷 Immagine/screenshot alla band](#11--immaginescreenshot-alla-band)
12. [Sincronizzazione online (Firebase)](#12-sincronizzazione-online-firebase)
13. [Regole di sicurezza (Firestore + Storage)](#13-regole-di-sicurezza-firestore--storage)
14. [Vincoli tecnici onesti](#14-vincoli-tecnici-onesti)
15. [Struttura del progetto](#15-struttura-del-progetto)
16. [Note di sviluppo](#16-note-di-sviluppo)
17. [Checklist di revisione](#17-checklist-di-revisione)

---

## 1. Panoramica
App **gratuita** e **offline** per gestire testi/accordi, repertori e scalette dal vivo:
alternativa leggera a OnSong, **senza abbonamento** e senza account obbligatorio.
È una **PWA** (si installa su iPad, si usa dal browser su Mac/PC), con:
- archivio **locale** (IndexedDB) → funziona sempre offline;
- sync **online opzionale** su invito (Firebase);
- una **modalità palco** che fa funzionare le notifiche band **senza internet** (il "cervello").

Priorità dell'utente: nessun abbonamento, funziona offline (rete del mixer **Soundcraft Ui24R**,
spesso senza campo), pedale **Bluetooth in modalità tastiera**.

## 2. Dove gira e versioni
- **Online (installazione/aggiornamenti):** `https://offsongapp.pages.dev`
  (Cloudflare Pages, deploy automatico dal branch di sviluppo).
- **Sync online:** Firebase, progetto `offsong-9afbc` (Firestore + Auth).
- **Admin:** `magicmusictp@gmail.com` (riconosciuto **per email**, non per UID).
- **Versione app:** mostrata accanto a "Impostazioni" (es. `v36`). Ad ogni rilascio si allineano
  `APP_VERSION` (`docs/app.js`) e `CACHE` (`docs/sw.js`).

> I valori `firebaseConfig` e l'email admin sono **lato client / non segreti**: la sicurezza sta
> nelle **regole**, non nella config. Le password non vanno mai scritte in chat o nel repo.

## 3. Funzionalità complete (stato)

### Fase 1 — FATTA ✅
- 📚 Libreria con ricerca, salvata in locale (IndexedDB)
- 🎸 Accordi **ChordPro** allineati alle sillabe
- 🔁 Trasposizione (+/- semitoni) e **Capo**, con tonalità mostrata
- ✨ Auto-formattazione "accordi sopra il testo" → ChordPro
- 🌙 Temi: chiaro, scuro, **Palco** (nero / testo bianco / accordi colorati)
- 📋 Scalette: crea, ordina, esegui
- ▶️ Esecuzione a tutto schermo: **pedale BT (tastiera)** + autoscroll
- 🥁 **Pulsazione del tempo** (BPM) ~15s all'apertura; tocca per ripetere
- 💾 Backup: esporta/importa file

### Fase 2 — FATTA ✅ (migrazione & organizzazione)
- 🎷 **Brano multi-parte** + **ruolo** Cantante/Musicista (accordi vs spartito di default)
- 🏷️ **Tag + ordinamento** (A→Z / artista / recenti; filtri per tag)
- 🖼️ **PDF/immagini** come parti del brano (spartiti scansionati)
- 🎼 **Import da OnSong (ChordPro)**, anche **più file** insieme
- 📋 **Incolla da siti di accordi** + pulizia ("ottimizza accordi")
- ⤴ **Condivisione** brano/scaletta/libreria via AirDrop/File (con gli spartiti)
- 🔀 **Merge intelligente** (ID condiviso stabile `shareId`, niente duplicati)
- ⬛ **QR code / link** per passare un brano; chi apre un link sceglie il ruolo

### Fase 3 — FATTA ✅ (band, console & palco)
- 🔔 **Notifica alla band** (vedi §9) — online via Firebase, offline via il cervello
- 🧠 **Il "cervello" di palco** (vedi §10) — app locale + 🔔 + libreria `/admin` + immagini 📷
- ☁️ **Console/sync** — sync **cloud incrementale** invito-only (modifiche senza passare file)
- 📋 **Incolla da sito** + "ottimizza accordi" (scraping automatico escluso: fragile/vietato)
- **Extra:** Scalette vs Repertori separati; titoli **MAIUSCOLO**; accordi **italiani→anglosassoni**;
  **ricerca per iniziale** (1 lettera).

### Fase 4 — DA FARE (opzionale)
- 🤖 **Suggerimenti AI** per ampliare il repertorio (non ancora realizzato).

### Escluse per ora
Metronomo, tracce audio/backing, layout a 2 colonne, diagrammi accordi, note/pause in scaletta,
annotazioni a penna, MIDI verso il mixer, numeri di Nashville.

## 4. Modello dati del brano
Un brano è un **contenitore multi-parte**:
- metadati: **titolo** (sempre MAIUSCOLO), artista, tonalità, capo, **BPM**, **tag**, `shareId` (ID stabile);
- una o più **parti**, ciascuna con **ruolo/strumento** e tipo: **ChordPro** / **PDF** / **immagine**.

Libreria **collaborativa**: ogni musicista allega il suo spartito (taggato col ruolo); condividendo
e reimportando i brani si **fondono** (match per `shareId`, in alternativa titolo+artista) invece di
duplicarsi — un sostituto trova già pronte le risorse del suo ruolo.

**Firestore (riassunto):**
```
songs/{shareId}            { title, artist, key, bpm, capo, tags[], body, updatedAt, updatedBy, deleted:false }
songs/{shareId}/attachments/{attId}         { role, kind, name, mime, storagePath, updatedAt }
songs/{shareId}/attachments/{attId}/chunks/{n}   (file base64 a blocchi, dentro Firestore)
setlists/{id}              { name, songIds[], kind, updatedAt, deleted:false }   // kind:'scaletta' per le scalette
editors/{email}            { email }     // autorizzati a scrivere (gestiti dall'admin)
members/{email}            { email }     // autorizzati a leggere (gestiti dall'admin)
live/{id}                  { shareId, title, byName/byEmail, at }   // segnale effimero "Notifica alla band"
```
File reali degli allegati anche su **Storage**: `songs/{shareId}/{fileName}`.

## 5. Ruoli, libreria e ricerca
**Ruolo** per dispositivo ("Il mio ruolo"): aprendo un brano mostra la tua vista
(**Cantante →** testo&accordi; **Musicista →** primo spartito). Alla prima apertura di un link/QR
l'app chiede *"Sei cantante o musicista?"* (poi modificabile in Impostazioni).

**Titoli sempre MAIUSCOLO:** migrazione una tantum sui titoli esistenti + forzatura nell'editor.

**Ricerca intelligente:**
- **1 sola lettera = iniziale** del titolo (escludendo l'articolo: il/lo/la/i/gli/le/un/uno/una/l'/un').
  Es.: `F` → tutti i titoli che iniziano per F.
- **da 2 lettere** → ricerca normale.

Ordinamento A→Z / artista / recenti; filtri per tag.

## 6. Accordi, trasposizione, tempo
- Accordi **ChordPro** allineati alle sillabe; righi solo-accordi (intro) resi come gli accordi inline
  (stesso font/colore, non monospace).
- **Trasposizione** (+/- semitoni) e **Capo**, con tonalità mostrata.
- **BPM**: tondino che batte il tempo ~15s all'apertura (parte a tempo anche un sostituto).
- **Pinch-to-zoom** a due dita (gesto nativo iOS o due dita su Android) per la dimensione del testo.
- Fix tipografico: i righi di solo testo (senza accordi sopra) usano la stessa dimensione degli altri
  (prima alcune righe apparivano più piccole).

## 7. Importare un brano
- **Da OnSong (ChordPro):** riconosce sezioni (Intro/Verse/Chorus…), artista da `{subtitle}`,
  accordi strumentali, tonalità; importa anche **più file** insieme.
- **Da siti di accordi (es. Ultimate Guitar):** copia→incolla nell'editor + **"ottimizza accordi"**
  (pulisce e converte "accordi sopra il testo" in ChordPro).
- **Accordi italiani → anglosassoni:** `Do Re Mi…` → `A B C…` al salvataggio. Converte **solo** gli
  accordi (dentro `[...]`), **mai** le parole (es. "la mia casa" resta testo).
- **Link / QR:** *Condividi → QR* (solo testo/accordi) o *Copia link* `#song=`; i **PDF** non entrano
  nel QR (troppo grandi → *Condividi → File/AirDrop*).

> Nota iOS: il bottone nativo "Add To …" nel menù Condividi **non è possibile per una PWA**;
> alternative: copia→incolla (fatto) e la scorciatoia iOS `#import=` (setup una tantum).

## 8. Repertori e Scalette
Due cose **diverse**:
- **Repertori** 📚 — raccolte tenute **in ordine alfabetico**, **senza** frecce ▲▼ (solo tag).
  Servono a organizzare, non a scalettare.
- **Scalette** 🎼 — **ordine di esecuzione** della serata: riordino con ▲▼ e **▶ Esegui scaletta**.
  In esecuzione si **scorre di continuo** da un brano al successivo, **senza uscire/rientrare**.

## 9. 🔔 Notifica alla band
Un membro apre un brano e tocca la **campanella 🔔** (in fondo alla riga comandi, **tutta a destra**;
*Reset* resta vicino al "＋"). Gli altri ricevono un **popup persistente** → **✕** per annullare,
oppure **apri** → il brano si apre **nella loro vista di ruolo** (cantante → testo&accordi,
musicista → primo spartito). Chi invia non riceve il proprio popup.

Trasporto automatico:
- **Online** (internet + login): via **Firebase** (`/live`).
- **Offline, modalità palco:** via il **cervello** (SSE, realtime, sulla LAN).

## 10. Modalità palco — il "cervello"
Una PWA su iPad **non** può mandare notifiche offline da iPad a iPad (limiti iOS). Soluzione: un
**relay** sulla rete locale — il **cervello** — un **telefono Android** (o un PC) collegato alla
**stessa rete del mixer**. Il cervello:
1. **serve l'app** → gli iPad aprono `http://<ip-cervello>:8080`;
2. **rimbalza le 🔔** in tempo reale (SSE);
3. **distribuisce la libreria** (caricata dall'admin su `/admin`);
4. **inoltra immagini/screenshot** a tutti (§11).

L'app rileva la "modalità palco" quando è aperta via `http://…` (non `localhost`): usa il cervello
e **non** Firebase. È un relay **zero-dipendenze** in Node (`brain/server.js`).

### Rete consigliata (a prova di isolamento)
```
Router (es. Vodafone RHG3006, anche OFFLINE)  ──Wi-Fi──  iPad + cervello
        │
        └── cavo Ethernet ──  Soundcraft Ui24R  (porta "ETHERNET", NON "ETHERNET 2";
                                                  su porta LAN del router, non WAN)
```
Tutti sul **Wi-Fi del router** (non "guest", che isola i dispositivi). Mixer **via cavo** = più
affidabile del suo Wi-Fi. Nessuna connessione a internet richiesta.
Consiglio: **IP fisso** al telefono-cervello (DHCP reservation) così l'indirizzo non cambia mai.

### Avvio sul telefono Android (Termux)
```
pkg update -y && pkg install -y nodejs git
git clone --depth 1 -b claude/onsong-lightweight-alternative-gj4xme https://github.com/magicmusictp-clawdbot/Clawdbot
cd Clawdbot/brain
termux-wake-lock
node server.js
```
Il codice aggiornato è sul ramo `claude/onsong-lightweight-alternative-gj4xme` (NON `main`).

**Avvio con un comando (alias, una volta sola):**
```
echo "alias cervello='bash ~/Clawdbot/brain/cervello.sh'" >> ~/.bashrc
echo "alias aggiorna='cd ~/Clawdbot && git pull'" >> ~/.bashrc
source ~/.bashrc
```
Da allora: **ogni serata** `cervello`; **per aggiornare** (a casa, con internet) `aggiorna`.
Su PC: installa Node.js, poi `node server.js` nella cartella `brain` (porta: `PORT=9000 node server.js`).

### Caricare la libreria sul cervello
1. App normale → **Impostazioni → Esporta backup** (file `.offsong.json`).
2. Cervello → `http://<ip>:8080/admin` → scegli il file → **Carica**.
3. Gli iPad la scaricano al prossimo avvio. `library.json` è creato a runtime e **non** è versionato.
   Il pannello `/admin` non ha password: è pensato per una rete locale fidata.

## 11. 📷 Immagine/screenshot alla band
Solo in modalità palco: pulsante **📷** in basso a destra. Chi guida tocca → **Scatta foto** o
**Libreria foto** (dove stanno anche gli screenshot iOS) → l'immagine compare **a schermo intero su
tutti gli iPad** (si chiude con ✕). L'app rimpicciolisce la foto (max ~1600px) prima dell'invio:
velocissimo sulla LAN. Il cervello tiene solo le **ultime 12** immagini in memoria — **niente** su
disco o nel database. Fuori dalla modalità palco il pulsante non compare (per non consumare quota
Firebase con le immagini).

**Protocollo (per revisione):**
- `POST /live/image` ← `{ dataUrl, byName, from }` (JSON, limite ~24 MB) → broadcast SSE
  `{ kind:'image', id, byName, from, at }`; risponde `{ ok, id }`.
- `GET /live/image/<id>` → byte dell'immagine (`Cache-Control: no-store`), 404 se scaduta.
- Le notifiche brano portano `kind:'song'` per distinguerle lato app.

## 12. Sincronizzazione online (Firebase)
- Salvataggio sempre **prima in locale** (IndexedDB): si lavora anche offline.
- Online e **loggato come editor** → la modifica si **sincronizza** su Firebase. Il sync è
  **incrementale** (manda solo ciò che è cambiato) per restare nella quota gratuita (hash `syncSig`
  per brano/scaletta + `pullWatermark`).
- **Invito-only:** solo le email in `/editors` (scrivono) e `/members` (leggono) accedono ai
  contenuti; l'admin è per email. **Merge additivo**: niente si perde; cancellazioni **solo admin**.
- **Quota esaurita (piano gratuito):** le modifiche restano in locale e si caricano più tardi; la
  quota si azzera **verso mezzanotte Pacific** (≈ 9:00 in Italia). Banner rosso in console Firebase.
- **Serata con SIM:** se vai online (iPad con SIM), ti rilogghi e aggiungi un brano **nell'app
  normale (online)**, quello **viene sincronizzato** e **resta** nel DB. I brani aggiunti dentro la
  **modalità palco** (via cervello) **non** vanno al DB — sono una copia locale della serata.

**Setup Firebase (sintesi):** crea progetto → Firestore + Storage (regione europea, **permanente**:
`eur3` o `europe-west8`) → Authentication (Anonymous + Email/Password) → account **admin** (la
master password **non** va in chat) → registra app Web e usa `firebaseConfig` (non segreto) →
**pubblica le regole** qui sotto. Dopo ogni modifica alle regole, **ripubblicarle** dalla Console.

## 13. Regole di sicurezza (Firestore + Storage)
Admin **solo per email** (un UID può appartenere a un'altra persona). Contenuti leggibili **solo** da
membri invitati; scrittura solo editor; cancellazioni **solo admin**.

**`firebase/firestore.rules`:**
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() { return request.auth != null; }
    function isAdmin() {
      return isSignedIn() && request.auth.token.email != null &&
        request.auth.token.email.lower() == 'magicmusictp@gmail.com';
    }
    function hasEmail() { return isSignedIn() && request.auth.token.email != null; }
    function emailKey() { return request.auth.token.email.lower(); }
    function isEditor() {
      return isAdmin() ||
        (hasEmail() && exists(/databases/$(database)/documents/editors/$(emailKey())));
    }
    function isMember() {
      return isEditor() ||
        (hasEmail() && exists(/databases/$(database)/documents/members/$(emailKey())));
    }
    function notDeleting() { return request.resource.data.get('deleted', false) == false; }

    match /editors/{email} { allow read: if isSignedIn(); allow write: if isAdmin(); }
    match /members/{email} { allow read: if isSignedIn(); allow write: if isAdmin(); }

    match /invite_requests/{reqId} {
      allow create: if isSignedIn()
        && request.resource.data.email is string
        && request.resource.data.email.size() > 3 && request.resource.data.email.size() < 320
        && request.resource.data.keys().hasOnly(['name','email','note','createdAt','ua']);
      allow read, update, delete: if isAdmin();
    }

    match /songs/{shareId} {
      allow read:   if isMember();
      allow create: if isEditor() && notDeleting();
      allow update: if isEditor() && (isAdmin() || notDeleting());
      allow delete: if isAdmin();
      match /attachments/{attId} {
        allow read:   if isMember();
        allow create: if isEditor();
        allow update: if isEditor();
        allow delete: if isAdmin();
        match /chunks/{n} {
          allow read:           if isMember();
          allow create, update: if isEditor();
          allow delete:         if isAdmin();
        }
      }
    }

    match /setlists/{id} {
      allow read:   if isMember();
      allow create: if isEditor() && notDeleting();
      allow update: if isEditor() && (isAdmin() || notDeleting());
      allow delete: if isAdmin();
    }

    match /live/{id} { allow read: if isMember(); allow write: if isMember(); }

    match /{document=**} { allow read, write: if false; }
  }
}
```

**`firebase/storage.rules`:**
```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    function isSignedIn() { return request.auth != null; }
    function hasEmail()   { return isSignedIn() && request.auth.token.email != null; }
    function isAdmin()    { return hasEmail() && request.auth.token.email.lower() == 'magicmusictp@gmail.com'; }
    function isEditor() {
      return isAdmin() ||
        (hasEmail() &&
         firestore.exists(/databases/(default)/documents/editors/$(request.auth.token.email.lower())));
    }
    match /songs/{shareId}/{fileName} {
      allow read:   if isSignedIn();
      allow write:  if isEditor();
      allow delete: if isAdmin();
    }
    match /{allPaths=**} { allow read, write: if false; }
  }
}
```

## 14. Vincoli tecnici onesti
- Installazione offline iPad: la PWA va caricata **una volta** da un indirizzo **https**, poi
  "Aggiungi alla schermata Home" → offline per sempre.
- iOS: le web app **non** fanno notifiche push offline né rete P2P tra iPad → serve il **cervello**.
- Pedali **solo-MIDI** non supportati su iOS (ok quelli in modalità tastiera).
- `/admin` del cervello senza password: solo per rete locale fidata.
- Scraping automatico di siti terzi **escluso** (fragile e spesso vietato): si usa copia→incolla.

## 15. Struttura del progetto
```
docs/                 ← la PWA (servita statica, niente build)
  index.html          ← shell
  app.js              ← logica e viste (APP_VERSION qui)
  chordpro.js         ← motore ChordPro (parsing, trasposizione, italiano→anglo, import)
  db.js               ← archivio locale (IndexedDB) + backup/ripristino + merge
  sync.js             ← sync Firebase + "Notifica alla band" online
  styles.css          ← temi e layout
  sw.js               ← service worker (CACHE qui; /live/ e library.json sempre da rete)
  vendor/qrcode.js    ← generatore QR (MIT, offline)
  manifest.webmanifest, icons/
  library.json        ← contenuti utente a runtime (NON versionato)
brain/                ← il "cervello" di palco
  server.js           ← relay Node senza dipendenze (app + 🔔 + immagini + /admin)
  cervello.sh         ← avvio con un comando (wake-lock + node server.js)
  README.md           ← setup rete + Termux
  www/library.json    ← libreria servita dal cervello (NON versionato)
firebase/
  firestore.rules, storage.rules   ← regole di accesso (invito)
  SETUP.md            ← come configurare Firebase
GUIDA.md              ← guida completa
FEATURES.md           ← specifica funzionale (fasi 1–4)
README.md             ← panoramica breve
revisionabilitaappoffsong.md  ← QUESTO documento (revisione in un unico file)
```

## 16. Note di sviluppo
- **Branch di sviluppo:** `claude/onsong-lightweight-alternative-gj4xme` (push solo qui; `main` è a parte).
- **Versioni:** ad ogni rilascio bumpa insieme `APP_VERSION` (`docs/app.js`) e `CACHE` (`docs/sw.js`).
- **Service worker:** cache-first con aggiornamento in background; `/live/` e `library.json`
  sono **sempre** presi dalla rete (mai dalla cache).
- Niente passo di build: **vanilla JS a moduli ES**.
- **.gitignore:** esclude `docs/library.json` e `brain/www/library.json` (contenuti utente a runtime).
- Sviluppo locale: `cd docs && python3 -m http.server 8000` → `http://localhost:8000`.

## 17. Checklist di revisione
Cosa verificare prima di considerare "a posto":

- [ ] **Versione**: `APP_VERSION` (`docs/app.js`) e `CACHE` (`docs/sw.js`) sono allineati e bumpati.
- [ ] **Offline**: dopo una visita online, l'app riapre senza rete (service worker attivo).
- [ ] **Ruoli**: aprendo un brano, cantante vede testo&accordi, musicista vede il primo spartito.
- [ ] **Ricerca**: 1 lettera = iniziale (senza articolo); 2+ lettere = ricerca normale.
- [ ] **Titoli**: tutti MAIUSCOLO; l'editor forza il maiuscolo durante la digitazione.
- [ ] **Accordi italiani**: `Do/Re/Mi…` salvati diventano `A/B/C…`; le parole non vengono toccate.
- [ ] **Import**: OnSong e copia→incolla da UG + "ottimizza accordi" producono ChordPro corretto.
- [ ] **Repertori**: alfabetici, senza ▲▼. **Scalette**: ordinabili, ▶ Esegui = scorrimento continuo.
- [ ] **🔔 online**: con 2 account loggati, la campanella fa comparire il popup sull'altro e apre
      nella vista di ruolo.
- [ ] **🔔 palco**: con il cervello acceso e iPad su `http://<ip>:8080`, la 🔔 arriva senza internet.
- [ ] **📷 palco**: il pulsante compare solo in modalità palco; l'immagine arriva a schermo intero a tutti.
- [ ] **Firebase**: regole `firestore.rules`/`storage.rules` **pubblicate**; `/live` incluso;
      admin riconosciuto per email; non-membri non leggono i contenuti.
- [ ] **Quota**: a quota esaurita le modifiche restano locali e si caricano dopo il reset (≈ 9:00 IT).
- [ ] **Git**: push solo su `claude/onsong-lightweight-alternative-gj4xme`; `library.json` non committato.
