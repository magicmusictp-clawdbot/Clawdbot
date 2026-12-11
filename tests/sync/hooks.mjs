// Hook di caricamento per i test della sync (solo Node, mai nell'app).
// 1) Gli import dell'SDK Firebase da CDN vengono serviti dal Firestore finto in ./mock/.
// 2) "Dispositivi" separati: un modulo caricato con ?dev=X propaga ?dev=X ai suoi import
//    relativi, così ogni dispositivo ha la sua copia di sync.js/db.js (e il suo IndexedDB).
const MOCK = new URL('./mock/', import.meta.url);
export async function resolve(spec, ctx, next){
  const m = /^https:\/\/www\.gstatic\.com\/firebasejs\/[^/]+\/(firebase-[a-z]+)\.js$/.exec(spec);
  if (m) return { url: new URL(m[1] + '.mjs', MOCK).href, shortCircuit: true };
  const r = await next(spec, ctx);
  const parent = ctx.parentURL ? new URL(ctx.parentURL) : null;
  const dev = parent && parent.searchParams.get('dev');
  if (dev && (spec.startsWith('./') || spec.startsWith('../')) && r.url.startsWith('file:')){
    const u = new URL(r.url); u.searchParams.set('dev', dev);
    return { ...r, url: u.href };
  }
  return r;
}
