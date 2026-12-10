# OFFsong — DB online condiviso (Firebase) — Setup

Progetto **dedicato** a OFFsong (separato dal "magic music app").
Obiettivo: archivio online con **auto-sync**, **merge additivo** (non si perde nulla)
e **cancellazioni solo con master password** (admin). Viewer per tutti, editor autorizzati.

## 1. Crea il progetto Firebase
1. Vai su https://console.firebase.google.com → **Aggiungi progetto** → nome **OFFsong**.
2. Analytics: facoltativo (puoi disattivarlo).

## 2. Abilita i servizi (regione europea, scelta **permanente**)
- **Build → Firestore Database → Crea database → modalità Produzione →** regione `eur3` (Europa) o `europe-west8` (Milano).
- **Build → Storage → Inizia → modalità Produzione →** stessa regione.
- **Build → Authentication → Inizia →** abilita **Anonymous** e **Email/Password**.

## 3. Crea l'account ADMIN (= master password)
- **Authentication → Users → Add user**: inserisci una email e una **password** (questa è la *master password*; **non** scriverla in chat).
- Copia lo **User UID** di quell'utente: è una stringa tipo `a1B2c3...`. **Non è segreto.**
  Mandamelo: lo inserisco nelle regole (al posto di `ADMIN_UID`) per darti il diritto esclusivo di cancellare.

## 4. Registra l'app Web e mandami la config
- **Impostazioni progetto (⚙️) → Generali → Le tue app → Web (`</>`)** → registra "OFFsong".
- Copia l'oggetto **firebaseConfig** (apiKey, authDomain, projectId, storageBucket, …).
  **Non è segreto** (è client-side): puoi incollarlo in chat. La sicurezza sta nelle *regole*, non nella config.

## 5. Pubblica le regole
- Incolla `firestore.rules` in **Firestore → Regole** e `storage.rules` in **Storage → Regole**
  (dopo aver sostituito `ADMIN_UID`). Lo facciamo insieme quando mi mandi l'UID.

## Modello dati (riassunto)
- `songs/{shareId}`: { title, artist, key, bpm, capo, tags[], body, updatedAt, updatedBy, deleted:false }
- `songs/{shareId}/attachments/{attId}`: { role, kind, name, mime, storagePath, updatedAt }
- file reali degli allegati su **Storage**: `songs/{shareId}/{fileName}`
- `setlists/{id}`: { name, songIds[], updatedAt, deleted:false }
- `editors/{uid}`: { email } — elenco autorizzati, gestito solo dall'admin

## Come resta offline
L'app continua a funzionare **offline** (IndexedDB locale + cache degli spartiti).
Quando il dispositivo torna **online**, scarica gli aggiornamenti e carica i propri:
**merge additivo**, niente cancellazioni se non dall'admin.
