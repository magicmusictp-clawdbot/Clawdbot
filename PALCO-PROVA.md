# OFFsong — Banco di prova della modalità palco

Il **DUO** (Soundcraft Ui12 + router ADB Fastweb) fa da banco di prova. Quando tutto
funziona lì, la stessa configurazione si copia sulla **band** (Ui24R + router della band).
Il DUO usa da 1 a 3 iPad: si configura comunque come la band, con il cervello.

Su questa rete non c'è internet: Firebase e lo staging non c'entrano. Si prova il
**cervello** (`brain/`) e la 🔔 tra gli iPad.

---

## 1. Schema degli indirizzi (uguale per DUO e band)

Stessi indirizzi su entrambe le reti: gli iPad e il cervello usano gli stessi numeri e
l'indirizzo da aprire sugli iPad è sempre lo stesso.

| Indirizzo | Dispositivo | DUO | Band |
|---|---|---|---|
| 192.168.1.1 | router | ADB Fastweb | router della band |
| 192.168.1.10 | mixer (via cavo LAN) | Soundcraft Ui12 | Soundcraft Ui24R (porta "ETHERNET") |
| 192.168.1.20 | iPad 1 | ✔ già impostato | |
| 192.168.1.21 | iPad 2 | | |
| 192.168.1.22 | iPad 3 | | |
| **192.168.1.30** | **cervello: Realme 6i** | | |

Per tutti: subnet `255.255.255.0` (su Android "lunghezza prefisso" `24`), router/gateway
`192.168.1.1`, DNS `192.168.1.1`. Il DHCP del router resta spento: ogni dispositivo ha il
suo indirizzo fisso.

- **Mixer:** `http://192.168.1.10`
- **OFFsong in modalità palco:** `http://192.168.1.30:8080`
- **Pannello del cervello:** `http://192.168.1.30:8080/admin`

> Su iPad e Android l'indirizzo fisso vale **per una rete Wi-Fi**: sulla rete della band va
> reimpostato, a meno che il router della band non abbia **stesso nome Wi-Fi, stessa
> password e stessa sicurezza (WPA2)**. In quel caso i dispositivi la trattano come la
> stessa rete e non c'è niente da rifare. Da decidere al momento dell'adattamento.

## 2. Preparazione (una volta, a casa, CON internet)

### Router ADB (DUO)
- [ ] Wi-Fi `UI12-LIVE`, WPA2, WPS spento, canale fisso **1**.
- [ ] Se c'è la banda 5 GHz, attivarla: gli iPad la usano se disponibile.
- [ ] Rete normale, **non** "ospite/guest" (la rete ospite isola i dispositivi tra loro).

### Mixer Ui12
- [ ] IP fisso `192.168.1.10`, cavo su una porta **LAN** del router (non WAN).
- [ ] Hotspot Wi-Fi interno del Ui12: spento se il firmware lo permette, altrimenti sul
      canale **11** (lontano dal router).

### Realme 6i (cervello)
- [ ] Installa **Termux da F-Droid** (non dal Play Store: è vecchio).
- [ ] In Termux (serve internet, quindi da un'altra rete Wi-Fi o con i dati):
  ```
  pkg update -y && pkg install -y nodejs git
  git clone --depth 1 -b claude/onsong-lightweight-alternative-gj4xme https://github.com/magicmusictp-clawdbot/Clawdbot
  echo "alias cervello='bash ~/Clawdbot/brain/cervello.sh'" >> ~/.bashrc
  echo "alias aggiorna='cd ~/Clawdbot && git pull'" >> ~/.bashrc
  source ~/.bashrc
  ```
- [ ] Password del pannello del cervello (almeno 6 caratteri, non quella del Wi-Fi):
  `cd ~/Clawdbot/brain && node server.js --password`. Annotala in un posto sicuro.
- [ ] Batteria → Termux: **consenti attività in background**, nessuna ottimizzazione.
- [ ] Disattiva il **passaggio automatico ai dati mobili** quando il Wi-Fi non ha internet
      (in alternativa: modalità aereo con il Wi-Fi acceso).
- [ ] Wi-Fi → tieni premuto `UI12-LIVE` → Modifica → Impostazioni IP **Statico**:
      IP `192.168.1.30`, gateway `192.168.1.1`, prefisso `24`, DNS `192.168.1.1`.
- [ ] Se Android chiede "Mantenere la connessione senza internet?": **sì, sempre**.

### iPad (per ognuno)
- [ ] Impostazioni → Wi-Fi → `UI12-LIVE` → (i) → Configura IP: **Manuale**, con l'indirizzo
      dello schema (.20, .21, .22), subnet `255.255.255.0`, router `192.168.1.1`;
      Configura DNS: Manuale, `192.168.1.1`.
- [ ] **Accesso automatico** attivo su `UI12-LIVE`.
- [ ] Solo iPad con SIM: Impostazioni → Cellulare → **Assistenza Wi-Fi** spenta.
- [ ] Annota modello e versione di iPadOS nella tabella risultati (§4).

### Libreria
- [ ] Nell'app normale (`offsongapp.pages.dev`): Impostazioni → **Esporta backup**.
      Tieni il file sull'iPad 1 (in File) per caricarlo sul cervello al punto P3.

## 3. Prove (sul posto, SENZA internet)

Accendi router e mixer, poi il Realme: in Termux digita `cervello`. Il Realme resta
**sotto carica** per tutta la prova. Serve un secondo dispositivo: un altro iPad o un
telefono collegato a `UI12-LIVE` (anche lui con un indirizzo fisso libero, es. `.23`).

| # | Prova | Come | Atteso |
|---|---|---|---|
| P1 | Avvio cervello | `cervello` in Termux | Stampa `http://192.168.1.30:8080` |
| P2 | App dal cervello | iPad 1 apre `http://192.168.1.30:8080` | L'app si carica, **senza** scritta TEST |
| P3 | Libreria | iPad 1 apre `/admin`, inserisce la password, sceglie il backup, **Carica**; poi ricarica l'app | I brani compaiono, con gli spartiti |
| P3b | Password | Dal 2° dispositivo apri `/admin` e sbaglia la password 5 volte | Al 5° errore: "Troppi tentativi"; l'iPad 1 entra comunque |
| P4 | Mixer insieme | iPad 1 apre anche `http://192.168.1.10` | Il mixer risponde mentre OFFsong è aperta |
| P5 | 🔔 band | iPad 1 apre un brano → 🔔 band | Il secondo dispositivo riceve l'avviso e apre il brano |
| P6 | 🔔 al contrario | Dal secondo dispositivo → 🔔 band | iPad 1 riceve |
| P7 | Schermo spento | Blocca il Realme 10 minuti, poi 🔔 | Arriva ancora (prova del risparmio energetico) |
| P8 | iPad in standby | Blocca iPad 1 per 5 minuti, sbloccalo, 🔔 dall'altro | Arriva entro pochi secondi dal risveglio |
| P9 | Router riavviato | Spegni e riaccendi il router, aspetta 2 minuti | Tutto si ricollega da solo; 🔔 funziona |
| P10 | Cervello riavviato | Ctrl+C in Termux, poi `cervello` | Gli iPad si ricollegano senza ricaricare a mano |
| P11 | Tre iPad | Se disponibili: 3 iPad + 🔔 da ognuno | Tutti ricevono |
| P12 | Durata | Lascia tutto acceso 1 ora, poi 🔔 | Arriva; annota la batteria del Realme |
| P13 | Home dell'iPad | Aggiungi `http://192.168.1.30:8080` alla schermata Home e riaprilo da lì | Si apre a tutto schermo |

> Da sapere: l'app aperta da `http://192.168.1.30:8080` è una **copia separata** da quella
> installata da `offsongapp.pages.dev`. Prende i brani dal cervello (P3), non da quelli già
> sull'iPad. Le modifiche fatte lì non tornano nell'app normale.

## 4. Risultati

Data: ____  Versione app (Impostazioni): ____  Versione Android/Termux sul Realme: ____

| Dispositivo | Modello | iPadOS | Indirizzo |
|---|---|---|---|
| iPad 1 | | | 192.168.1.20 |
| iPad 2 | | | |
| iPad 3 | | | |
| 2° dispositivo | | | |

| # | OK / NO | Note (tempi, messaggi d'errore, screenshot) |
|---|---|---|
| P1 | | |
| P2 | | |
| P3 | | |
| P3b | | |
| P4 | | |
| P5 | | |
| P6 | | |
| P7 | | |
| P8 | | |
| P9 | | |
| P10 | | |
| P11 | | |
| P12 | | |
| P13 | | |

Mandami la tabella compilata (anche una foto): ogni NO diventa una correzione.

## 5. Adattamento alla band (dopo che il DUO passa tutte le prove)

| Voce | Band |
|---|---|
| Router | modello: RGH3006 (da confermare), IP `192.168.1.1`, subnet `255.255.255.0` |
| DHCP | spento, come il DUO |
| Wi-Fi | nome ____ (oppure lo stesso del DUO, vedi §1), WPA2, WPS spento, canale fisso |
| Mixer | Ui24R, IP fisso `192.168.1.10`, cavo sulla porta "ETHERNET" (non "ETHERNET 2") |
| Hotspot interno Ui24R | spento o su canale lontano (massimo 5 dispositivi: con il router non serve) |
| Cervello | lo stesso Realme, `192.168.1.30` |
| iPad | `.20`–`.29` secondo lo schema |

Poi si ripetono le prove P1–P13 sulla rete della band, prima di una serata.
