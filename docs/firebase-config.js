/* Config pubblica Firebase (client-side, non segreta).
   La sicurezza è nelle regole Firestore/Storage, non qui.
   Quale progetto usare lo decide env.js dall'indirizzo (ID01): il database di
   produzione lo raggiungono solo il sito della band e il cervello in rete locale. */
import { pickEnv } from './env.js';

const PRODUCTION = {
  apiKey: "AIzaSyDXddEnAWY6B_HZRkY_34T41LafdjSOP6Q",
  authDomain: "offsong-9afbc.firebaseapp.com",
  projectId: "offsong-9afbc",
  storageBucket: "offsong-9afbc.firebasestorage.app",
  messagingSenderId: "446288659969",
  appId: "1:446288659969:web:062a0dddb03bc5e5982200"
};

// Progetto di STAGING (piano gratuito, quote separate). Da compilare quando esiste:
// finché è null, le copie di prova (anteprime, localhost) hanno la sync spenta.
const STAGING = null;

// Emulatori locali (firebase emulators:start in tests/): progetto finto "demo-".
const EMULATOR = {
  apiKey: "demo-key", authDomain: "demo-offsong.firebaseapp.com",
  projectId: "demo-offsong", storageBucket: "demo-offsong.appspot.com", appId: "demo-app"
};
export const EMULATOR_HOSTS = { auth: "http://127.0.0.1:9099", firestoreHost: "127.0.0.1", firestorePort: 8180 };

// ?emu=1 su localhost resta valido finché la scheda è aperta.
let emuPref = false;
try { emuPref = sessionStorage.getItem('offsongEmu') === '1'; } catch(e){}
export const ENV = pickEnv(typeof location !== 'undefined' ? location : null, { hasStaging: !!STAGING, emu: emuPref });
if (ENV.name === 'emulator'){ try { sessionStorage.setItem('offsongEmu', '1'); } catch(e){} }

// null = nessun database in questo ambiente (sincronizzazione spenta).
export const firebaseConfig =
  ({ production: PRODUCTION, gig: PRODUCTION, staging: STAGING, emulator: EMULATOR })[ENV.name] || null;
export const ENV_OFF_MESSAGE = 'Copia di prova: sincronizzazione spenta (non può scrivere sul database della band).';
// Versione SDK Firebase caricata (da CDN gstatic, solo quando online).
export const FIREBASE_VERSION = "10.12.5";

// Account admin (master). NON è segreto: è solo un identificativo. La sicurezza
// vera è nelle regole Firestore. L'admin è riconosciuto SOLO per email: un UID
// può appartenere alla persona sbagliata, quindi non lo usiamo più.
export const ADMIN_UID = "";
export const ADMIN_EMAIL = "magicmusictp@gmail.com";
