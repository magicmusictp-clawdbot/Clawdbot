# OFFsong — "Cervello" di palco (notifiche band offline)

Piccolo programma che fa funzionare la **🔔 Notifica alla band** *dal vivo, senza
internet*, su una rete locale (es. in un locale senza campo).

Gira su un **vecchio telefono Android** (con Termux) o su un **PC/portatile**
collegato alla stessa rete del mixer. Fa tre cose:

1. serve l'app OFFsong in locale → `http://<indirizzo-del-cervello>:8080`
2. rimbalza le notifiche 🔔 tra i dispositivi in tempo reale (offline)
3. riceve la libreria dei brani dall'admin e la distribuisce agli iPad

---

## 1) La rete (consigliata: router + mixer via cavo)

Tutti i dispositivi devono **vedersi tra loro**. L'access point interno del Ui24R
potrebbe isolare i dispositivi, quindi la via sicura è:

- Un **router** fa da rete locale, **anche senza internet** (va bene un router
  che avete già). Usa la sua WiFi **normale**, NON la rete "ospite/guest"
  (quella isola i dispositivi).
- Collega il **mixer Ui24R al router via cavo Ethernet** (porta "ETHERNET", non
  "ETHERNET 2"; su una porta LAN del router, non quella WAN/Internet). Il mixer
  cablato è più stabile del suo stesso WiFi.
- **iPad** e **telefono-cervello** si collegano al **WiFi del router**.

> Suggerimento: dai al telefono-cervello un **IP fisso** (nelle impostazioni WiFi
> del telefono, o come "DHCP reservation" sul router), così l'indirizzo da aprire
> sugli iPad non cambia mai.

## 2) Avviare il cervello

### Su Android (Termux)

1. Installa **Termux** (da F-Droid, è la versione aggiornata).
2. Nel terminale:
   ```
   pkg update -y && pkg install -y nodejs git
   git clone --depth 1 -b claude/onsong-lightweight-alternative-gj4xme https://github.com/magicmusictp-clawdbot/Clawdbot
   cd Clawdbot/brain
   termux-wake-lock
   node server.js
   ```
   > Nota: il codice aggiornato è sul ramo
   > `claude/onsong-lightweight-alternative-gj4xme` (NON su `main`), per questo il
   > comando `git clone` usa `-b <ramo>`.
3. Il programma stampa l'indirizzo da aprire, es. `http://192.168.1.50:8080`.
4. Tieni Termux aperto durante la serata. (Per non far spegnere lo schermo/CPU:
   `termux-wake-lock`.)

#### Avvio con un solo comando (consigliato)

Una volta sola, installa gli alias (copia-incolla tutto):
```
echo "alias cervello='bash ~/Clawdbot/brain/cervello.sh'" >> ~/.bashrc
echo "alias aggiorna='cd ~/Clawdbot && git pull'" >> ~/.bashrc
source ~/.bashrc
```
Da allora:
- **ogni serata** digita soltanto:  `cervello`
- per **aggiornare** l'app (a casa, con internet):  `aggiorna`

Senza alias, l'avvio manuale è:
`cd Clawdbot/brain && termux-wake-lock && node server.js`
e l'aggiornamento: `cd Clawdbot && git pull`.

### Su PC/portatile (Windows, Mac, Linux)

1. Installa **Node.js** (nodejs.org).
2. Scarica il progetto, apri una console nella cartella `brain` ed esegui:
   ```
   node server.js
   ```

Per cambiare porta: `PORT=9000 node server.js`.

## 3) Caricare la libreria (una volta, e a ogni aggiornamento dei brani)

1. Nell'app OFFsong normale: **Impostazioni → Esporta backup** (ottieni un file
   `.offsong.json`).
2. Sul cervello apri **`http://<indirizzo>:8080/admin`**, inserisci la **password del
   cervello**, scegli quel file e premi **Carica**.

### Password del pannello /admin (una volta)

Il pannello che carica la libreria è protetto da una password (almeno 6 caratteri),
così chi è sul Wi-Fi del mixer non può sostituire i brani. Sul telefono-cervello, in Termux,
**a cervello fermo**:
```
cd ~/Clawdbot/brain && node server.js --password
```
La password non è nel codice: viene salvata solo come hash in `brain/config.json`, che
resta sul telefono e non va mai nel repository. Per cambiarla, ripeti lo stesso comando.
Se la dimentichi, ripeti il comando: chi ha in mano il telefono può reimpostarla.

- L'accesso scade dopo **15 minuti** di inattività.
- Dopo **5 password sbagliate** da un dispositivo, quel dispositivo aspetta 15 minuti
  (anche con la password giusta).
- La 🔔 e le immagini della band restano libere: la password serve solo per /admin.
3. Fatto: gli iPad scaricheranno la libreria dal cervello al prossimo avvio.

## 4) Sugli iPad, durante la serata

- Apri **`http://<indirizzo-del-cervello>:8080`** (aggiungilo alla schermata Home
  per comodità: diventa "modalità palco").
- La 🔔 **band** ora viaggia **in locale, offline**: chi apre un brano e tocca la
  campanella fa comparire l'avviso sugli altri iPad, che aprono il brano nella
  propria vista (cantante → testo&accordi, musicista → primo spartito).

---

## Note

- **Niente internet richiesto**: tutto resta sulla rete locale.
- A **casa / in prova** (con internet) continuate a usare l'app normale
  `https://offsongapp.pages.dev`: lì la 🔔 funziona via internet, senza cervello.
- `library.json` viene creato a runtime dal comando /admin: **non** è nel
  repository (è grande e contiene i vostri contenuti).
- Il pannello /admin è protetto da password, ma la rete locale è in HTTP (non cifrata):
  usate solo il Wi-Fi WPA2 del mixer e non esponete mai il cervello su internet.
