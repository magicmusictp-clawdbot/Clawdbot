// L'utente collegato si imposta dai test con globalThis.__fsUser (es. l'admin).
export function getAuth(){ return { get currentUser(){ return globalThis.__fsUser || null; } }; }
export function onAuthStateChanged(_auth, cb){
  if (globalThis.__fsUser) queueMicrotask(() => cb(globalThis.__fsUser));   // accesso simulato
  return () => {};
}
export function connectAuthEmulator(){}
