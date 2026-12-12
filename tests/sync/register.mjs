import { register } from 'node:module';
// I test simulano una copia locale con gli emulatori (ID01): mai il database della band.
globalThis.location = { protocol: 'http:', hostname: 'localhost', search: '?emu=1', port: '' };
register('./hooks.mjs', import.meta.url);
const { ENV } = await import('../../docs/firebase-config.js');
if (ENV.name !== 'emulator'){
  console.error(`STOP: i test girano nell'ambiente "${ENV.name}", non sugli emulatori. Nessun test parte.`);
  process.exit(1);
}
