/* Config pubblica Firebase (client-side, non segreta).
   La sicurezza è nelle regole Firestore/Storage, non qui. */
export const firebaseConfig = {
  apiKey: "AIzaSyDXddEnAWY6B_HZRkY_34T41LafdjSOP6Q",
  authDomain: "offsong-9afbc.firebaseapp.com",
  projectId: "offsong-9afbc",
  storageBucket: "offsong-9afbc.firebasestorage.app",
  messagingSenderId: "446288659969",
  appId: "1:446288659969:web:062a0dddb03bc5e5982200"
};
// Versione SDK Firebase caricata (da CDN gstatic, solo quando online).
export const FIREBASE_VERSION = "10.12.5";

// Account admin (master). NON è segreto: è solo un identificativo. La sicurezza
// vera è nelle regole Firestore. L'admin è riconosciuto SOLO per email: un UID
// può appartenere alla persona sbagliata, quindi non lo usiamo più.
export const ADMIN_UID = "";
export const ADMIN_EMAIL = "magicmusictp@gmail.com";
