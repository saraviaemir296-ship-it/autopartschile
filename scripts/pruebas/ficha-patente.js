// Prueba SV-0340: la ficha de repuesto permite consultar compatibilidad escribiendo la patente o el VIN.
// Uso: node scripts/pruebas/ficha-patente.js   (no necesita servidor: arma la ficha con la función y datos simulados)
//  - Sin patente: el enlace pide foto del padrón (funciona sin JavaScript).
//  - Con patente: el mensaje lleva pieza, código y patente, y además la referencia (Ref W-<código>) del sitio.
//  - Con 17 caracteres se trata como VIN. Un valor corto no se manda como patente.
//  - Pieza vendida: no muestra el cuadro.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const RAIZ = path.join(__dirname, '..', '..');

const pieza = (extra) => Object.assign({
  id: 1, sku: 'SX4-CAJA-07', name: 'Caja de cambios mecánica Suzuki SX4', slug: 'caja-prueba', description: 'Caja revisada.',
  brand: 'Suzuki', category: 'Transmisión', vehicle_compatibility: null, price_sale: 294990, stock: 2,
  images: [], oem_number: null, warranty: null, part_status: 'desmontada', vehiculo_id: null, updated_at: '2026-12-20',
}, extra || {});

async function ficha(row) {
  global.fetch = async (u) => ({ ok: true, json: async () => (String(u).includes('products?select=id,sku') ? [row] : []) });
  delete require.cache[require.resolve('../../netlify/functions/repuesto.js')];
  const { handler } = require('../../netlify/functions/repuesto.js');
  const r = await handler({ path: '/repuesto/' + row.slug, headers: {} });
  return r.body;
}

(async () => {
  const html = await ficha(pieza());
  const vendida = await ficha(pieza({ stock: 0, part_status: 'vendida' }));
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/repuesto/caja-prueba') return r.fulfill({ status: 200, contentType: 'text/html', body: html });
    // Archivos del sitio (styles.css, cart.js, íconos) desde el repo, para medir el ancho con los estilos reales.
    const local = u.hostname === 'sitio.test' && path.join(RAIZ, path.normalize(u.pathname));
    if (local && local.startsWith(RAIZ) && fs.existsSync(local) && fs.statSync(local).isFile()) {
      const tipo = { '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml' }[path.extname(local)] || 'application/octet-stream';
      return r.fulfill({ status: 200, contentType: tipo, body: fs.readFileSync(local) });
    }
    return r.fulfill({ status: 200, body: '' });
  });
  await p.goto('http://sitio.test/repuesto/caja-prueba', { waitUntil: 'load' });
  await p.waitForTimeout(300);

  const clic = () => p.evaluate(() => {
    const a = document.getElementById('rpPatGo');
    const stop = (e) => e.preventDefault();
    document.addEventListener('click', stop);
    a.click();
    document.removeEventListener('click', stop);
    return decodeURIComponent(a.getAttribute('href'));
  });
  const sinPatente = await clic();
  await p.fill('#rpPatIn', 'abcd-12');
  const conPatente = await clic();
  await p.fill('#rpPatIn', '');
  await p.fill('#rpPatIn', 'JS3TD62V0A4100001');
  const conVin = await clic();
  await p.fill('#rpPatIn', 'ab1');
  const corta = await clic();
  // Ancho de celular: el cuadro no debe provocar scroll horizontal.
  await p.setViewportSize({ width: 360, height: 800 });
  await p.waitForTimeout(200);
  const ancho = await p.evaluate(() => {
    const w = document.getElementById('rpPat').getBoundingClientRect();
    const anchos = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 5).map((e) => e.tagName + '.' + e.className);
    return { doc: document.documentElement.scrollWidth, vw: window.innerWidth, cuadroDerecha: w.right, anchos };
  });
  const scrollH = ancho.cuadroDerecha > ancho.vw + 1;
  await b.close();

  const chequeos = {
    sin_patente_pide_padron: /foto del padr[oó]n/.test(sinPatente) && !/Mi patente/.test(sinPatente),
    con_patente_en_mensaje: /Mi patente es ABCD12\./.test(conPatente),
    con_patente_trae_pieza_y_codigo: /Caja de cambios mecánica Suzuki SX4 \(código SX4-CAJA-07\)/.test(conPatente),
    con_patente_trae_ref_web: /\(Ref W-SX4-CAJA-07\)/.test(conPatente),
    ref_una_sola_vez: conPatente.split('Ref ').length - 1 === 1,
    vin_17_como_vin: /Mi VIN es JS3TD62V0A4100001\./.test(conVin),
    valor_corto_no_se_envia: !/Mi patente|Mi VIN/.test(corta),
    vendida_sin_cuadro: !/id="rpPat"/.test(vendida),
    trato_usted: /Escriba su patente/.test(html) && !/Escribe tu/.test(html),
    cuadro_cabe_en_celular: !scrollH,
  };
  const fallas = Object.entries(chequeos).filter(([, v]) => !v).map(([k]) => k);
  console.log(JSON.stringify({ chequeos, fallas, conPatente, ancho }, null, 1));
  if (fallas.length) process.exit(1);
  console.log(`OK ${Object.keys(chequeos).length}/${Object.keys(chequeos).length}`);
})();
