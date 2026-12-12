// Scelta dell'ambiente dall'indirizzo (ID01, F0-3). Un errore qui potrebbe spegnere la
// sincronizzazione alla band o, peggio, far scrivere una copia di prova in produzione.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickEnv } from '../../docs/env.js';

const at = (url, opts) => { const u = new URL(url); return pickEnv({ protocol: u.protocol, hostname: u.hostname, search: u.search }, opts).name; };

test('il sito della band è sempre produzione', () => {
  assert.equal(at('https://offsongapp.pages.dev/'), 'production');
  assert.equal(at('https://offsongapp.pages.dev/?emu=1'), 'production');      // ?emu=1 ignorato
  assert.equal(at('https://OFFSONGAPP.pages.dev/'), 'production');
  assert.equal(at('https://offsongapp.pages.dev/', { hasStaging: true }), 'production');
});
test('il cervello in rete locale resta sul database della band (modalità palco)', () => {
  assert.equal(at('http://192.168.1.20:8080/'), 'gig');
  assert.equal(at('http://10.0.0.5:8080/'), 'gig');
  assert.equal(at('http://172.20.1.2:8080/'), 'gig');
  assert.equal(at('http://cervello.local:8080/'), 'gig');
});
test('anteprime di Cloudflare: mai produzione', () => {
  assert.equal(at('https://abc123.offsongapp.pages.dev/'), 'off');
  assert.equal(at('https://claude-ramo.offsongapp.pages.dev/'), 'off');
  assert.equal(at('https://abc123.offsongapp.pages.dev/', { hasStaging: true }), 'staging');
});
test('indirizzi sconosciuti o ingannevoli: mai produzione', () => {
  for (const u of ['https://offsongapp.pages.dev.evil.com/', 'https://evil.com/', 'http://8.8.8.8:8080/',
                   'http://172.32.0.1:8080/', 'https://192.168.1.20/', 'file:///x/index.html']){
    assert.notEqual(at(u), 'production', u); assert.notEqual(at(u), 'gig', u);
  }
});
test('localhost: emulatori solo se richiesti, altrimenti staging o spenta', () => {
  assert.equal(at('http://localhost:8124/'), 'off');
  assert.equal(at('http://localhost:8124/', { hasStaging: true }), 'staging');
  assert.equal(at('http://localhost:8124/?emu=1'), 'emulator');
  assert.equal(at('http://127.0.0.1:8124/?x=2&emu=1'), 'emulator');
  assert.equal(at('http://localhost:8124/?emu=10'), 'off');
  assert.equal(at('http://localhost:8124/', { emu: true }), 'emulator');           // ricordato nella scheda
  assert.equal(at('https://evil.com/', { emu: true }), 'off');                       // solo su localhost
});
test('la scritta TEST compare solo fuori dalla produzione', () => {
  const l = h => pickEnv({ protocol: 'https:', hostname: h, search: '' });
  assert.equal(l('offsongapp.pages.dev').test, false);
  assert.equal(l('abc.offsongapp.pages.dev').test, true);
  assert.match(l('abc.offsongapp.pages.dev').label, /^TEST/);
});
