// Guardián en vivo: revisa el sitio publicado y los cobros cada hora.
const SITE = process.env.SITE || 'https://desarmaduriasaravia.cl';
const fails = [];
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'FALLA') + ' ' + msg); if (!ok) fails.push(msg); };
async function get(u, opt) { try { const t0 = Date.now(); const r = await fetch(u, Object.assign({ redirect: 'follow', headers: { 'user-agent': 'SaraviaGuardian/1.0' } }, opt)); return { s: r.status, t: Date.now() - t0, b: opt && opt.method === 'OPTIONS' ? '' : await r.text() }; } catch (e) { return { s: 0, t: 0, b: String(e) }; } }
(async () => {
  for (const u of ['/', '/catalogo', '/checkout', '/sitemap.xml']) {
    const r = await get(SITE + u);
    check(r.s === 200, `${u} → ${r.s} (${r.t} ms)`);
    if (r.s === 200 && r.t > 8000) check(false, `${u} demora ${r.t} ms`);
  }
  const sm = await get(SITE + '/sitemap.xml');
  const ficha = (sm.b.match(/<loc>([^<]*\/repuesto\/[^<]+)<\/loc>/) || [])[1];
  if (ficha) { const r = await get(ficha); check(r.s === 200 && /Comprar ahora/i.test(r.b), 'una ficha real carga con "Comprar ahora"'); }
  const old = await get('https://autopartschile.cl/', { redirect: 'manual' });
  check([200, 301, 302, 308].includes(old.s), `autopartschile.cl responde (${old.s})`);
  for (const f of ['webpay-create-transaction', 'mp-create-preference']) {
    const r = await get('https://zlyforhywunqhitrdreo.supabase.co/functions/v1/' + f, { method: 'OPTIONS', headers: { origin: SITE, 'access-control-request-method': 'POST' } });
    check(r.s >= 200 && r.s < 300, `cobro ${f} vivo (${r.s})`);
  }
  if (fails.length) { console.error('\n' + fails.length + ' problema(s) en el sitio publicado'); process.exit(1); }
})();
