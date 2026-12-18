// E2E de los links de anuncios Meta (SV-0236): abre cada link con utm de docs/anuncios/anuncios-meta.md
// en un iPhone emulado, llega a una ficha, agrega al carrito y entra al checkout. NUNCA paga.
// Es de solo lectura: corta toda petición que no sea GET/HEAD/OPTIONS y toda analítica (GA, Meta),
// para no ensuciar búsquedas, carritos ni métricas reales.
// Uso: node scripts/e2e/anuncios_links_e2e.js [BASE]
//   BASE por defecto https://desarmaduriasaravia.cl; para probar un Deploy Preview pase su URL.
// Si existe la variable SHOTS=<carpeta>, guarda una captura del checkout de cada link.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = process.cwd();
const PROD = 'https://desarmaduriasaravia.cl';
const BASE = (process.argv[2] || PROD).replace(/\/$/, '');
const SHOTS = process.env.SHOTS || '';
const SB = 'https://zlyforhywunqhitrdreo.supabase.co';
const KEY = (fs.readFileSync(path.join(ROOT, 'js/apc-store.js'), 'utf8').match(/var KEY = '([^']+)'/) || [])[1];
const ANALITICA = /google-analytics|googletagmanager|doubleclick|facebook\.(com|net)|connect\.facebook|clarity\.ms|hotjar/;

const doc = fs.readFileSync(path.join(ROOT, 'docs/anuncios/anuncios-meta.md'), 'utf8');
const links = [...new Set([...doc.matchAll(/`(https:\/\/desarmaduriasaravia\.cl\/[^`\s]*utm_source=meta[^`\s]*)`/g)].map((m) => m[1]))];

let fallas = 0, total = 0;
const avisos = [];
function check(cond, msg) { total++; if (!cond) { fallas++; console.log('  FALLA: ' + msg); } return cond; }
const clp = (n) => '$' + Math.round(n).toLocaleString('es-CL').replace(/,/g, '.');

async function precioBD(slug) {
  const r = await fetch(SB + '/rest/v1/products?select=sku,price_sale,stock,is_active,deleted_at,part_status&slug=eq.' + encodeURIComponent(slug),
    { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
  const j = await r.json();
  return Array.isArray(j) && j[0] ? j[0] : null;
}

(async () => {
  if (!links.length) { console.log('No se encontraron links con utm en anuncios-meta.md'); process.exit(1); }
  console.log(`Base: ${BASE} · ${links.length} links`);
  const browser = await chromium.launch();
  for (const original of links) {
    const url = original.replace(PROD, BASE);
    const camp = new URL(original).searchParams.get('utm_campaign');
    const nombre = new URL(original).pathname + ' [' + camp + ']';
    console.log('\n' + nombre);
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    const page = await ctx.newPage();
    const errores = [];
    page.on('pageerror', (e) => errores.push(String(e.message || e).slice(0, 160)));
    await page.route('**/*', (route) => {
      const q = route.request();
      if (ANALITICA.test(q.url())) return route.abort();
      if (!['GET', 'HEAD', 'OPTIONS'].includes(q.method())) return route.abort();
      return route.continue();
    });

    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => ({ status: () => 0, err: e }));
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    check(resp.status() === 200, `HTTP ${resp.status()} al abrir ${url}`);
    check(new URL(page.url()).searchParams.get('utm_campaign') === camp, `se perdió utm_campaign (quedó ${page.url()})`);
    const ancho = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(ancho <= 1, `la página se desborda ${ancho}px a lo ancho en el celular`);

    // Llegar a una ficha de repuesto: directo, o desde el primer resultado del catálogo.
    const ruta = new URL(page.url()).pathname;
    if (ruta.startsWith('/catalogo')) {
      const n = await page.locator('.apc-card').count().catch(() => 0);
      if (check(n > 0, 'el catálogo no muestra resultados')) {
        console.log(`  catálogo: ${n} resultados`);
        await page.locator('.apc-card .apc-btn-red').first().click();
        await page.waitForLoadState('domcontentloaded');
        await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
      }
    } else if (!ruta.startsWith('/repuesto/')) {
      // Portada o vehículos en desarme: basta con que cargue y muestre contenido.
      const txt = await page.locator('main, body').first().innerText().catch(() => '');
      check(txt.length > 200, 'la página carga casi vacía');
      console.log(`  ${ruta}: carga OK (${txt.length} caracteres)`);
      await ctx.close();
      continue;
    }

    const fichaUrl = new URL(page.url());
    if (!check(fichaUrl.pathname.startsWith('/repuesto/'), `no se llegó a una ficha (quedó en ${fichaUrl.pathname})`)) { await ctx.close(); continue; }
    const slug = decodeURIComponent(fichaUrl.pathname.slice('/repuesto/'.length));
    const bd = await precioBD(slug);
    if (check(bd, `la ficha ${slug} no existe en la base`)) {
      const vivo = bd.is_active && !bd.deleted_at && bd.stock > 0;
      check(vivo, `la pieza ${slug} ya no está a la venta (stock ${bd.stock}, ${bd.part_status})`);
      const visible = await page.locator('#rpSticky b').first().innerText().catch(() => '');
      check(visible.includes(clp(Number(bd.price_sale))), `precio en pantalla "${visible.split('\n')[0]}" ≠ base ${clp(Number(bd.price_sale))}`);
      console.log(`  ficha: ${slug} · ${clp(Number(bd.price_sale))} · stock ${bd.stock} · ${bd.part_status}`);

      const add = page.locator('#rpAdd');
      if (await add.isVisible().catch(() => false)) {
        await add.click();
        await page.waitForTimeout(400);
        const enCarro = await page.evaluate((s) => !!(window.apcCart && window.apcCart.get().some((x) => x.sku === s)), bd.sku);
        check(enCarro, 'el botón "Agregar al carrito" no dejó la pieza en el carro');
      } else {
        avisos.push(`${nombre}: la ficha no muestra "Agregar al carrito" (pieza ${bd.part_status}); el cliente solo puede consultar por WhatsApp`);
        console.log('  aviso: sin botón "Agregar al carrito" visible');
        await ctx.close();
        continue;
      }

      await page.goto(BASE + '/checkout', { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
      const cuerpo = await page.locator('body').innerText();
      check(cuerpo.includes(clp(Number(bd.price_sale))), 'el checkout no muestra el precio de la pieza');
      const wp = page.locator('#co-pay-webpay-btn');
      const wpOk = await wp.isVisible().catch(() => false);
      check(wpOk, 'el botón de Webpay no se ve en el checkout');
      const anchoCo = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(anchoCo <= 1, `el checkout se desborda ${anchoCo}px a lo ancho`);
      if (SHOTS) {
        fs.mkdirSync(SHOTS, { recursive: true });
        await page.screenshot({ path: path.join(SHOTS, (camp || 'link') + '-' + slug.slice(0, 40) + '.png'), fullPage: true });
      }
      console.log(`  checkout: precio OK, Webpay ${wpOk ? 'visible' : 'NO visible'} (no se pagó)`);
    }
    if (errores.length) avisos.push(`${nombre}: errores de JavaScript: ${[...new Set(errores)].join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  if (avisos.length) { console.log('\nAvisos:'); avisos.forEach((a) => console.log('  - ' + a)); }
  console.log(`\n${total - fallas}/${total} comprobaciones OK`);
  process.exit(fallas ? 1 : 0);
})();
