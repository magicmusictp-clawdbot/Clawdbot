# Clawdbot — Accordi & Scalette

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

## Prossime fasi
- Fase 2: import diretto da file OnSong/ChordPro, condivisione **AirDrop**, **QR code**
- Fase 3: "Console" (editing da browser su Mac/PC), suggerimenti **AI** per il repertorio
- Fase 4: rifiniture (metronomo, tracce audio, PDF) secondo necessità

## Struttura
```
docs/                → la PWA (servita da GitHub Pages)
  index.html         → shell
  app.js             → logica e viste
  chordpro.js        → motore ChordPro (parsing, trasposizione, auto-formato)
  db.js              → archivio locale (IndexedDB) + backup/ripristino
  styles.css         → temi e layout
  sw.js              → service worker (offline)
  manifest.webmanifest, icons/
```

## Sviluppo locale
Serve i file di `docs/` con un qualsiasi server statico, es.:
```
cd docs && python3 -m http.server 8000
```
e apri `http://localhost:8000`.
