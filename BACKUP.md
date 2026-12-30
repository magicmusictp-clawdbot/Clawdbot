# OFFsong — Backup e ripristino rapido

Questo file dice **cosa salvare, dove, quando** e **come ripartire in fretta** se qualcosa
si rompe. Le procedure di ripristino (§4) sono ordinate per gravità e ognuna dice quanto
tempo serve. Tienine una copia stampata o in PDF fuori dall'iPad.

Regola generale: **3 copie, in 2 posti diversi, di cui 1 fuori casa** (per esempio iPad +
iCloud Drive + Google Drive o Mac).

---

## 1. Cosa salvare e dove

| Cosa | Dove sta già | Copia di sicurezza | Quando |
|---|---|---|---|
| **Codice dell'app e del cervello** | GitHub, ramo `claude/onsong-lightweight-alternative-gj4xme` (repo pubblico) | Il clone sul Realme (`aggiorna`) e Cloudflare Pages, che conserva ogni pubblicazione | Automatico: un commit a ogni release e almeno ogni 24 ore di lavoro (§2) |
| **Libreria** (brani, repertori, scalette, spartiti) | iPad di ognuno + database della band (Firebase) | File **Esporta backup** dall'iPad dell'admin, in `OFFsong-Backup` (vedi sotto) | Ogni settimana, **prima di ogni serata** e **prima di ogni modifica alle regole** |
| **Libreria sul cervello** | `library.json` sul Realme | È già una copia: si scarica da `http://192.168.1.30:8080/library.json` | — |
| **Regole Firebase** | `firebase/firestore.rules` nel repo + cronologia in Console | Il repo stesso | A ogni modifica (le pubblichi tu in Console) |
| **Elenco membri ed editor** (email) | Firebase, pannello admin dell'app | Nota privata o gestore di password, **mai nel repo** (sono dati personali) | A ogni nuovo membro |
| **Password del cervello** | Solo come hash sul Realme (`brain/config.json`) | La password nel tuo gestore di password | Quando la imposti |
| **Rete e mixer del palco** | `PALCO-PROVA.md` (indirizzi, impostazioni) | Il repo stesso; per il mixer, l'esportazione di show/snapshot del Ui | A ogni cambio |
| **Configurazione Firebase e Cloudflare** | `docs/firebase-config.js`; pannelli Firebase e Cloudflare | Il repo; le impostazioni dei pannelli sono descritte in `firebase/SETUP.md` | — |

### La cartella `OFFsong-Backup`
- Sull'iPad dell'admin: app **File** → **iCloud Drive** → crea la cartella `OFFsong-Backup`.
- Ogni backup: Impostazioni → **Esporta backup** → salva il file `offsong-backup-AAAA-MM-GG.json`
  nella cartella.
- Copia la cartella anche su un secondo posto (Google Drive, Mac o chiavetta) almeno una volta
  al mese.
- **Quanti tenerne:** gli ultimi 7, più uno per ogni mese. Gli altri si possono cancellare.
- Prima di una serata salva anche l'**Esporta elenco brani** (file piccolo): serve a
  controllare in fretta cosa c'era.

> In arrivo (F0-5): copie automatiche dentro l'app, con verifica e rotazione. Fino ad
> allora il backup della libreria è manuale.

## 2. Commit e release

- **Ogni release** dell'app (versione nuova, es. v44) ha il suo commit, con la versione nel
  titolo: `… (v44)`. Vale anche per gli agenti di sviluppo (regola in `CLAUDE.md`).
- **Ogni 24 ore di lavoro al massimo**: anche se il lavoro non è finito, va in un commit con
  titolo `WIP: …` e viene inviato su GitHub. Niente resta solo nel computer di lavoro.
- A ogni release si aggiorna il **registro qui sotto**: è l'elenco dei punti a cui si può
  tornare.

### Registro delle release (punti di ripristino)

Per trovare il commit di una versione: `git log --oneline --grep="(v43)"`.

| Versione | Data | Commit | Cosa cambia |
|---|---|---|---|
| v58 | 2026-12-30 | `PENDING58` | Enarmonia: tonalità sempre col nome abituale (Bbm, non A#m) e accordi coerenti |
| v57 | 2026-12-30 | `0af68c0` | Elenchi di tonalità: titoli abbinati anche con accenti, apostrofi o artista diversi |
| v56 | 2026-12-30 | `5e13127` | Il Tono cambiato in un repertorio/scaletta vale solo lì, sempre (senza spunta); «↦ anche nell'elenco» |
| v55 | 2026-12-30 | `9b7b07d` | Tonalità proprie di un repertorio/scaletta (es. «mary & co»), con import/export delle tonalità |
| v54 | 2026-12-30 | `567b392` | Importa BPM e tonalità: il Tono dei brani si imposta da un elenco di tonalità di esecuzione |
| v53 | 2026-12-29 | `2936528` | Repertori e scalette si sincronizzano da soli dopo ogni modifica; pillola «✓ aggiunto» rossa nel «+ Brani» |
| v52 | 2026-12-24 | `5dcdddb` | Pulsante ☰ più grande e con bordo |
| v51 | 2026-12-24 | `121b22d` | Titolo giallo/rosso e col pinch anche nella pagina del brano; lista ☰ sempre scorrevole; aggiornamento senza file vecchi in cache |
| v50 | 2026-12-24 | `fe25e1b` | Correzione: la lista ☰ resta quella del repertorio d'origine; spunta «Cerca in tutta la libreria» |
| v49 | 2026-12-24 | `c4b0648` | Lista brani laterale ☰ con ricerca in tutta la libreria; titolo FULLpage giallo/rosso e col pinch-to-zoom |
| v48 | 2026-12-23 | `38bbc0e` | Barra di caricamento della sincronizzazione |
| v47 | 2026-12-21 | `c9bb10f` | Pulsante «Inverti tema» in Impostazioni; uscendo da un brano si torna alla lista col brano come terza voce |
| v46 | 2026-12-20 | `e153109` | Icona 🎼 delle Scalette in negativo nei temi Scuro e Palco |
| v45 | 2026-12-19 | `f1d8293` | Casella di ricerca nei repertori, dentro un repertorio e in «+ Brani» |
| v44 | 2026-12-16 | `b1a81f6` | Cestino brani e «Ripristina la band da un backup» per l'admin; BACKUP.md |
| v43 | 2026-12-12 | `530782a` | Elenco brani e importazione BPM |
| v42 | 2026-12-12 | `ab58f33` | Prova e produzione separate per indirizzo, scritta TEST |
| v41 | 2026-12-12 | `52e8bd4` | Pallino del metronomo giallo |
| v40 | 2026-12-12 | `e514b66` | Linguette delle parti, una vista alla volta |
| v39 | 2026-12-12 | `169c747` | Spartito richiamabile in modalità cantante |
| v38 | 2026-12-11 | `4e177ed` | Regole: brani cancellati non resuscitabili, elenco membri riservato |
| v37 | 2026-12-11 | `0ec1aad` | Sincronizzazione a 3 vie, conflitti |
| v36 | 2026-12-11 | `cec1b0a` | Modalità palco: invio immagini alla band |

Altre modifiche senza versione (non cambiano l'app): F0-6 password del cervello
`0c4f00a`; banco di prova `63a77cc`. Prima della v36: `git log`.

## 3. Prima di una serata (5 minuti)

- [ ] iPad dell'admin: sincronizza, poi **Esporta backup** in `OFFsong-Backup`.
- [ ] Carica lo stesso file sul cervello (`/admin`): così il Realme ha la libreria aggiornata.
- [ ] Controlla che tutti gli iPad abbiano la stessa versione (Impostazioni).
- [ ] Il Realme è carico e il cervello parte con `cervello`.

## 4. Ripristino rapido

### A. Una versione nuova dell'app non funziona  ⏱ 2 minuti
1. Cloudflare → **Workers & Pages** → progetto `offsongapp` → **Deployments**.
2. Sulla pubblicazione di produzione precedente (quella che funzionava): menu **⋯** →
   **Rollback to this deployment**. Il sito torna subito alla versione precedente.
3. Sugli iPad: chiudi l'app del tutto e riaprila; in Impostazioni deve comparire la
   versione precedente.
4. Poi, con calma: correzione nel codice e **nuova** versione (es. da v44 si va a v45 anche
   se il contenuto è quello di v43). La versione non torna mai indietro, altrimenti gli iPad
   possono restare sulla copia vecchia.

> Attenzione: Cloudflare pubblica a ogni push sul ramo. Dopo un rollback, il prossimo push
> ripubblica l'ultimo commit: va fatto solo quando la correzione è pronta.

### B. Un brano è stato eliminato per sbaglio  ⏱ 1 minuto
1. iPad dell'**admin**, online: Impostazioni → **♻️ Cestino brani** → **Mostra brani eliminati**.
2. **Ripristina** sul brano: torna a tutta la band al prossimo sync, con testo e spartiti.

> Reimportare un backup **non basta**: il brano tornerebbe solo sull'iPad dell'admin,
> mentre per gli altri resterebbe eliminato. Usa il cestino.
>
> Repertori e scalette eliminati: oggi non c'è un cestino. Ricrea il repertorio (anche con
> lo stesso nome: diventa un repertorio nuovo) e aggiungi i brani, aiutandoti con
> l'**Esporta elenco brani** o con il backup.

### C. Un iPad ha perso la libreria (reset, iPad nuovo, app cancellata)  ⏱ 5 minuti
- **Con internet:** apri `offsongapp.pages.dev`, Impostazioni → attiva la sincronizzazione →
  accedi. La libreria torna dal database della band, spartiti compresi.
- **Senza internet:** Impostazioni → **Importa backup** → scegli il file più recente da
  `OFFsong-Backup` → alla domanda premi **Annulla** (= unisci). **OK** sostituisce tutta la
  libreria: usalo solo su un iPad vuoto.
- **Al palco, senza internet né backup:** apri `http://192.168.1.30:8080`: la libreria arriva
  dal cervello.

### D. La libreria della band è rovinata (molte modifiche sbagliate)  ⏱ 5 minuti
1. iPad dell'**admin**, online: Impostazioni → **🛟 Ripristina la band da un backup** →
   scegli il backup buono da `OFFsong-Backup`.
2. L'app scarica prima una copia dello stato attuale (`offsong-prima-del-ripristino-….json`:
   tienila, serve se hai scelto il file sbagliato), poi riporta testo e dati dei brani e
   l'ordine dei repertori come nel backup, **per tutta la band**.
3. Gli altri iPad ricevono la versione ripristinata al loro prossimo sync.
4. Il riepilogo dice se mancano brani: sono quelli eliminati nel frattempo → cestino (B).

> **Non usare «Importa backup» per questo**: riporta i brani solo sull'iPad dell'admin,
> mentre il database della band resta rovinato, senza alcun avviso. (Verificato nei test:
> è il motivo per cui esiste il ripristino della band.)

### E. Le regole Firebase bloccano qualcosa dopo una pubblicazione  ⏱ 2 minuti
1. Console Firebase → **Firestore Database** → **Regole**.
2. Nella cronologia a sinistra apri la versione precedente, copia il testo, incollalo e
   **Pubblica**.
3. I dati non sono toccati dalle regole: torna tutto come prima.

### F. Il cervello non funziona al palco  ⏱ 1 minuto per ripartire, 15 per un telefono nuovo
- **Subito:** gli iPad usano l'app installata da `offsongapp.pages.dev`, che funziona anche
  senza internet. Manca solo la 🔔 tra iPad: si chiama il brano a voce.
- **Cervello bloccato:** in Termux Ctrl+C, poi `cervello`. Gli iPad si ricollegano da soli.
- **Password dimenticata:** cervello fermo, poi `cd ~/Clawdbot/brain && node server.js --password`.
- **Telefono perso o rotto:** su un altro Android segui la preparazione in
  `PALCO-PROVA.md` §2 (Termux, clone, password, IP `192.168.1.30`), poi carica il backup
  della libreria da `/admin`.

### G. GitHub non è raggiungibile o il repo è danneggiato
- Il sito continua a funzionare: Cloudflare serve l'ultima pubblicazione.
- Il codice ha altre copie: il clone sul Realme e ogni computer che l'ha scaricato.
- Da una copia: `git push` su un repo nuovo, poi collegalo a Cloudflare Pages.

### H. Il progetto Firebase è perso  ⏱ 1 ora
1. Crea un progetto nuovo (piano gratuito) seguendo `firebase/SETUP.md`.
2. Pubblica le regole di `firebase/firestore.rules`.
3. Aggiorna `docs/firebase-config.js` con la nuova configurazione e pubblica una versione nuova.
4. Riaggiungi membri ed editor dall'elenco salvato (§1).
5. Admin: importa il backup più recente e **Carica la mia libreria**.

### I. Caso limite: iPad azzerati E sito o database spariti
Si riparte dalla **capsula trimestrale**: procedura in §6.

## 5. Prova del ripristino

Un backup che non si è mai provato non è un backup. **Una volta al mese** (5 minuti):
- [ ] Su un iPad di prova o su `localhost`: **Importa backup** dell'ultimo file → i brani ci
      sono, con gli spartiti.
- [ ] Annota qui sotto data ed esito.

| Data | File provato | Esito |
|---|---|---|
| | | |

## 6. Capsula trimestrale (copia straordinaria congelata)

Una volta ogni tre mesi (a gennaio, aprile, luglio, ottobre) si congela **tutto**: codice
dell'app e del cervello, libreria con gli spartiti, procedure. Serve per il caso limite: iPad
azzerati, e insieme sito, GitHub o database non disponibili. Dalla capsula si riparte con un
qualsiasi computer o il Realme, anche **senza internet**.

### Cosa contiene
| Pezzo | Chi lo fa | Dove |
|---|---|---|
| Commit del trimestre, con il **link dello ZIP per commit** (non cambia più) | l'agente di sviluppo | GitHub |
| `capsula/AAAA-Qn.md`: versione, commit e impronta SHA-256 di ogni file | l'agente (`node tools/capsula.mjs`) | nel repo |
| **ZIP del codice** del segnaposto (link nel file della capsula) | tu, dall'iPad | cartella della capsula |
| **Esporta backup** completo (brani, repertori, spartiti) | tu, iPad dell'admin dopo un sync | cartella della capsula |
| Screenshot di "Membri attuali" | tu | cartella della capsula |
| Questo file in PDF (dalla pagina GitHub: Condividi → Stampa → salva PDF) | tu | cartella della capsula |

### Come si fa (15 minuti)
1. Chiedi all'agente: **«crea la capsula del trimestre»**. Esegue i test, crea
   `capsula/AAAA-Qn.md`, scarica lo ZIP da GitHub per controllarlo e ti dà il link.
2. Sull'iPad, app **File** → iCloud Drive → `OFFsong-Backup` → crea la cartella
   `OFFsong-Capsula-AAAA-Qn`.
3. Salvaci: lo ZIP del codice (apri il link, scarica), l'**Esporta backup** dell'iPad
   dell'admin (dopo un sync completo), lo screenshot dei membri e il PDF di questo file.
4. Copia la cartella **anche fuori da iCloud**: chiavetta USB, Mac o Google Drive.
5. Tieni le capsule degli **ultimi 4 trimestri** (un anno).
6. Facoltativo: segnaposto con nome su GitHub (l'agente non può crearlo da questo ambiente).
   Su github.com, nel repo → **Releases** → **Draft a new release** → scrivi il nome
   `capsula-AAAA-Qn` → **Target**: il commit indicato nel file della capsula → **Publish**.

### Ripristino dal caso limite (⏱ 30–60 minuti)
1. **Rimetti in piedi l'app senza internet:** su un computer o sul Realme estrai lo ZIP ed
   esegui `node brain/server.js` dentro la cartella estratta (serve solo Node.js). L'app è
   subito disponibile in rete locale all'indirizzo che il programma stampa.
2. **Controlla che la copia sia integra** (facoltativo, consigliato):
   `node tools/capsula.mjs --verifica capsula/AAAA-Qn.md .` dentro la cartella estratta.
3. **Libreria:** imposta la password del cervello (`node brain/server.js --password`), carica il
   backup della capsula da `/admin`; oppure su ogni iPad **Importa backup** (su un iPad vuoto
   va bene **OK** = sostituisci).
4. **Con internet, con calma:** se il sito non c'è più, ripubblica la cartella `docs/` su
   Cloudflare Pages; se il database non c'è più, procedura H con il backup della capsula;
   se GitHub non c'è più, carica lo ZIP su un repo nuovo (procedura G).

### Registro delle capsule
| Trimestre | Commit (ZIP) | Versione app | Cartella salvata (iCloud + seconda copia) | Prova di ripristino |
|---|---|---|---|---|
| 2026-Q4 | `fa5b5ce` | v44 | iCloud: cartella creata e ZIP salvato (16/12). Mancano: backup libreria, screenshot membri, PDF di BACKUP.md, seconda copia | ZIP da GitHub verificato (68/68) e avvio dell'app dalla copia estratta: OK, 16/12/2026 |

