// Prueba SV-0339: cada clic a WhatsApp desde la web lleva su origen en el mensaje.
// Uso: node scripts/build-public.js && (servidor de dist/ en el puerto 8765) && node scripts/pruebas/whatsapp-ref.js
//  - Página normal: '(Ref W)'.  - Ficha de pieza: '(Ref W-<código>)'.  - Desde anuncio: '(Ref G-...)' / '(Ref M-...)'.
//  - Un segundo clic no repite la referencia.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765';

async function clicWa(p, sel) {
  return p.evaluate((sel) => {
    const a = document.querySelector(sel || 'a[href*="wa.me"]');
    if (!a) return null;
    // Se frena la navegación después de que el script del sitio (fase de captura) arme el link.
    const stop = (e) => e.preventDefault();
    document.addEventListener('click', stop);
    a.click(); a.click();
    document.removeEventListener('click', stop);
    return decodeURIComponent(a.getAttribute('href'));
  }, sel);
}

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.hostname.includes('googletagmanager') || u.hostname.endsWith('supabase.co')) return r.fulfill({ status: 200, body: '' });
    // Ficha simulada: misma estructura que netlify/functions/repuesto.js (data-sku público + cart.js).
    if (u.pathname === '/repuesto/caja-prueba') return r.fulfill({ status: 200, contentType: 'text/html', body:
      '<!doctype html><html><body><button class="apc-fav" data-sku="SX4-CAJA-07">fav</button>' +
      '<a id="wa" href="https://wa.me/56953817335?text=' + encodeURIComponent('Hola, me interesa esta caja') + '">WhatsApp</a>' +
      '<script src="/cart.js?v=20261218a"></script></body></html>' });
    return r.continue();
  });

  await p.goto(BASE + '/repuestos-suzuki-ciaz.html', { waitUntil: 'domcontentloaded' });
  const normal = await clicWa(p);
  await p.goto(BASE + '/repuesto/caja-prueba', { waitUntil: 'domcontentloaded' });
  const ficha = await clicWa(p, '#wa');
  const p2 = await ctx.newPage(); // sesión limpia para el anuncio (la referencia de anuncio se guarda por pestaña)
  await p2.route('**/*', (r) => (/googletagmanager|supabase\.co/.test(r.request().url()) ? r.fulfill({ status: 200, body: '' }) : r.continue()));
  await p2.goto(BASE + '/repuestos-suzuki-ciaz.html?utm_source=google&utm_medium=cpc&utm_campaign=caja', { waitUntil: 'domcontentloaded' });
  const anuncio = await clicWa(p2);
  await b.close();

  const cuenta = (s, t) => (s || '').split(t).length - 1;
  const chequeos = {
    pagina_normal_ref_W: /\(Ref W\)/.test(normal || ''),
    ficha_ref_W_codigo: /\(Ref W-SX4-CAJA-07\)/.test(ficha || ''),
    anuncio_ref_G: /\(Ref G-caja\)/.test(anuncio || '') && !/Ref W/.test(anuncio || ''),
    sin_repetir: cuenta(normal, 'Ref ') === 1 && cuenta(ficha, 'Ref ') === 1 && cuenta(anuncio, 'Ref ') === 1,
    mensaje_original_intacto: /Hola, me interesa esta caja \(Ref W-SX4-CAJA-07\)/.test(ficha || ''),
  };
  const fallas = Object.entries(chequeos).filter(([, v]) => !v).map(([k]) => k);
  console.log(JSON.stringify({ chequeos, fallas, normal, ficha, anuncio }, null, 1));
  if (fallas.length) process.exit(1);
  console.log(`OK ${Object.keys(chequeos).length}/${Object.keys(chequeos).length}`);
})();
