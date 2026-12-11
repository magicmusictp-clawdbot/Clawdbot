// Contesti di prova per le regole: dall'utente non autenticato all'admin.
// Gira SOLO sugli emulatori (progetto "demo-offsong": non può raggiungere la produzione).
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';

const RULES_DIR = new URL('../../firebase/', import.meta.url);
const FIRESTORE_RULES = readFileSync(new URL('firestore.rules', RULES_DIR), 'utf8');

// L'admin è quello riconosciuto dalle regole: lo leggo da firestore.rules invece di ripeterlo qui.
const m = /token\.email\.lower\(\)\s*==\s*'([^']+)'/.exec(FIRESTORE_RULES);
if (!m) throw new Error('Email admin non trovata in firestore.rules');
export const ADMIN = m[1];
export const MEMBER = 'membro@example.com';
export const EDITOR = 'editor@example.com';
export const STRANGER = 'estraneo@example.com';

export async function makeEnv(){
  return initializeTestEnvironment({
    projectId: 'demo-offsong',
    firestore: { rules: FIRESTORE_RULES },
    storage: process.env.FIREBASE_STORAGE_EMULATOR_HOST
      ? { rules: readFileSync(new URL('storage.rules', RULES_DIR), 'utf8') } : undefined
  });
}
export function contexts(env){
  return {
    unauth:   env.unauthenticatedContext(),
    anon:     env.authenticatedContext('u-anon', { firebase: { sign_in_provider: 'anonymous' } }),
    stranger: env.authenticatedContext('u-str', { email: STRANGER }),
    member:   env.authenticatedContext('u-mem', { email: MEMBER }),
    editor:   env.authenticatedContext('u-edi', { email: EDITOR }),
    admin:    env.authenticatedContext('u-adm', { email: ADMIN })
  };
}
