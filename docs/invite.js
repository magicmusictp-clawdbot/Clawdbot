/* invite.js — landing "Richiedi un invito".
   Pagina PUBBLICA e separata dall'app: non legge né mostra alcun brano.
   Fa un login anonimo (consentito solo per questo) e scrive UNA richiesta
   in /invite_requests, che solo l'admin può leggere. */
import { firebaseConfig, FIREBASE_VERSION as V, ENV, EMULATOR_HOSTS, ENV_OFF_MESSAGE } from './firebase-config.js';

const form = document.getElementById('form');
const err  = document.getElementById('err');
const btn  = document.getElementById('send');
const card = document.getElementById('card');
if (ENV.test){                                     // copia di prova: si vede subito
  const tag = document.createElement('div'); tag.className = 'envbadge'; tag.textContent = ENV.label;
  document.body.prepend(tag);
}

let _fb = null;
async function fb(){
  if (_fb) return _fb;
  const base = `https://www.gstatic.com/firebasejs/${V}`;
  const [app, auth, fs] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
    import(`${base}/firebase-firestore.js`)
  ]);
  if (!firebaseConfig) throw new Error(ENV_OFF_MESSAGE);
  const application = app.initializeApp(firebaseConfig);
  _fb = { auth, fs, authInst: auth.getAuth(application), dbInst: fs.getFirestore(application) };
  if (ENV.name === 'emulator'){
    auth.connectAuthEmulator(_fb.authInst, EMULATOR_HOSTS.auth, { disableWarnings: true });
    fs.connectFirestoreEmulator(_fb.dbInst, EMULATOR_HOSTS.firestoreHost, EMULATOR_HOSTS.firestorePort);
  }
  return _fb;
}

function validEmail(e){ return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  err.textContent = '';
  const name  = document.getElementById('name').value.trim();
  const email = document.getElementById('email').value.trim();
  const note  = document.getElementById('note').value.trim().slice(0, 500);
  if (!name){ err.textContent = 'Inserisci il tuo nome.'; return; }
  if (!validEmail(email)){ err.textContent = 'Inserisci un indirizzo email valido.'; return; }

  btn.disabled = true; btn.textContent = 'Invio…';
  try {
    const { auth, fs, authInst, dbInst } = await fb();
    if (!authInst.currentUser){ await auth.signInAnonymously(authInst); }
    await fs.addDoc(fs.collection(dbInst, 'invite_requests'), {
      name, email, note,
      ua: (navigator.userAgent || '').slice(0, 180),
      createdAt: fs.serverTimestamp()
    });
    card.innerHTML = `<div class="ok">
        <div class="big">✅</div>
        <h1 style="font-size:20px">Richiesta inviata!</h1>
        <p class="hint" style="text-align:center">Grazie ${name.replace(/[<>&]/g,'')}. L'amministratore
        riceverà la tua richiesta e ti invierà l'invito via email a <b>${email.replace(/[<>&]/g,'')}</b>.</p>
      </div>`;
  } catch(e){
    btn.disabled = false; btn.textContent = "Richiedi l'invito";
    err.textContent = firebaseConfig ? 'Invio non riuscito (' + (e.code || e.message) + '). Riprova tra poco.' : ENV_OFF_MESSAGE;
  }
});
