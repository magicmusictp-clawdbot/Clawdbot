# OFFsong — Accordi & Scalette

App leggera per gestire **testi con accordi** e **scalette** dal vivo, pensata come
alternativa più semplice e **gratuita** a OnSong. Funziona **offline** su iPad
(e da browser su Mac/PC), senza abbonamenti e senza account.

È una **PWA** (app web installabile): la ospiti gratis su GitHub Pages, la apri
sull'iPad con *Condividi → Aggiungi alla schermata Home* e da lì parte sempre,
anche senza connessione.

## Funziona già (Fase 1)
- 📚 **Libreria** brani con ricerca (titolo/artista), salvata **in locale** sul dispositivo (IndexedDB)
- 🎸 **Visualizzazione accordi** su formato **ChordPro** (`[C]` davanti alla sillaba)
- 🔁 **Trasposizione** (+/- semitoni) e **Capo**, con accordi ricalcolati e tonalità mostrata
- ✨ **Auto-formattazione**: incolli "accordi sopra il testo" e li converte in ChordPro
- 🌙 **Temi**: chiaro, scuro e **Palco** (sfondo nero, testo bianco, accordi colorati) per i live al buio
- 📋 **Scalette** (setlist): crea, ordina, esegui
- ▶️ **Modalità esecuzione** a tutto schermo con **pedale Bluetooth in modalità tastiera**
  (frecce / PageUp-Down / spazio) e **autoscroll**
- 💾 **Backup**: esporta/importa tutta la libreria in un file (da tenere in File o su Google Drive)

## Funziona già (Fase 2)
- 🎼 **Import da OnSong/ChordPro** (anche più file insieme) e **incolla da siti di accordi**
- 🎷 **Brano multi-parte** + **ruolo** Cantante/Musicista (accordi vs spartito di default)
- 🏷️ **Tag + ordinamento**, **PDF/immagini** come spartiti del brano
- 🥁 **Pulsazione visiva del tempo** (BPM) all'apertura del brano
- ⤴ **Condivisione** brano/scaletta/libreria via **AirDrop/File** (con gli spartiti)
- 🔀 **Merge intelligente**: unendo i repertori i brani non si duplicano, si arricchiscono (ID condiviso stabile)
- ⬛ **QR code / link** per passare un brano al volo (jam session)

## Prossime fasi
- Fase 3: "modalità band", "Console" (editing da browser su Mac/PC), suggerimenti **AI** per il repertorio

## Struttura
```
docs/                → la PWA (servita da GitHub Pages)
  index.html         → shell
  app.js             → logica e viste
  chordpro.js        → motore ChordPro (parsing, trasposizione, auto-formato)
  db.js              → archivio locale (IndexedDB) + backup/ripristino + merge
  styles.css         → temi e layout
  sw.js              → service worker (offline)
  vendor/qrcode.js   → generatore QR (MIT, offline)
  manifest.webmanifest, icons/
```

## Sviluppo locale
Serve i file di `docs/` con un qualsiasi server statico, es.:
```
cd docs && python3 -m http.server 8000
```
e apri `http://localhost:8000`.
