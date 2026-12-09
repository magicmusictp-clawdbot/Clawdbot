# Clawdbot — Specifica funzionale (concordata)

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
5. **Import da OnSong** — *priorità per migrare le canzoni esistenti* (serve file di esempio) — DA FARE
6. **Condivisione AirDrop** di brano/scaletta (con tutte le parti) — DA FARE
7. **QR code** per passare uno show/scaletta ai colleghi — DA FARE

## Fase 3 — DA FARE (band, console & AI)
8. **Modalità band** — "apri lo stesso brano su tutti, ciascuno nel suo formato".
   Trasporto da decidere tra:
   - QR / codice brano (manuale, gratis, offline)
   - Hub sul MacBook (automatico; Mac in rete + setup)
   - App nativa iOS (popup automatico perfetto; ~90€/anno)
   > Nota tecnica: su iOS le app **web** non possono fare notifiche push offline né
   > rete peer-to-peer; per il popup automatico servirebbe l'hub sul Mac o l'app nativa.
9. **Console/sync** Mac ↔ iPad (far comparire le modifiche senza passare un file)
10. **Suggerimenti AI** per ampliare il repertorio
11. **Incolla da URL** (lo scraping automatico di siti terzi è escluso: fragile e spesso vietato)

## Escluse per ora (si possono aggiungere dopo)
Metronomo, tracce audio/backing, layout a 2 colonne, diagrammi accordi,
note/pause in scaletta, annotazioni a penna, MIDI verso il mixer, numeri di Nashville.

## Vincoli tecnici onesti
- Installazione offline su iPad: la PWA va caricata **una volta** da un indirizzo **https**
  (GitHub Pages / Netlify), poi "Aggiungi alla schermata Home" → funziona offline per sempre.
- Pedali **solo-MIDI** non supportati dalla web app su iOS (ok quelli in modalità tastiera).
- Distribuire ai colleghi: con la PWA basta un link (vantaggio grande rispetto alla nativa).
