// Prueba SV-0345: pantalla /admin/compatibilidad.html con el inventario real (solo lectura).
// Uso: node scripts/build-public.js && node scripts/pruebas/compatibilidad-panel.js
// Simula la sesión de un empleado (is_staff = true, is_admin = false) y sirve las piezas reales leídas con la clave
// pública; no escribe nada en la base. Revisa: carga, grupos, mensaje para el cliente, celular sin scroll lateral.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const RAIZ = path.join(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist');
const SB = 'https://zlyforhywunqhitrdreo.supabase.co';
const KEY = fs.readFileSync(path.join(RAIZ, 'admin/admin-common.js'), 'utf8').match(/eyJ[^']+/)[0];

(async () => {
  const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };
  const prods = [];
  for (let d = 0; ; d += 1000) {
    const r = await fetch(SB + '/rest/v1/products?select=id,sku,name,slug,price_sale,stock,images,part_status,vehicle_compatibility,oem_number,vehiculo_id&is_active=eq.true&deleted_at=is.null&stock=gt.0&part_status=not.in.(vendida,no_disponible)&order=id', { headers: { ...H, Range: `${d}-${d + 999}` } });
    const j = await r.json(); prods.push(...j.map((p) => ({ ...p, ubicacion_fisica: null }))); if (j.length < 1000) break;
  }
  const vehs = await (await fetch(SB + '/rest/v1/vehiculos?select=id,marca,modelo,motor,anio_desde,anio_hasta', { headers: H })).json();

  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const escrituras = [];
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u-prueba', role: 'authenticated', exp: 4102444800 })}.firma`;
  const SESION = { access_token: JWT, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: { id: 'u-prueba', aud: 'authenticated', role: 'authenticated' } };
  await p.addInitScript((s) => { localStorage.setItem('sb-zlyforhywunqhitrdreo-auth-token', JSON.stringify(s)); }, SESION);
  // http://panel.test no es origen seguro: se simula el portapapeles para leer lo que se copiaría.
  await p.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copiado = t; return Promise.resolve(); } } }); });
  await p.route('**/*', async (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === 'panel.test') {
      const f = path.join(DIST, path.normalize(u.pathname));
      if (f.startsWith(DIST) && fs.existsSync(f) && fs.statSync(f).isFile()) {
        const tipo = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript' }[path.extname(f)] || 'application/octet-stream';
        return r.fulfill({ status: 200, contentType: tipo, body: fs.readFileSync(f) });
      }
      return r.fulfill({ status: 404, body: '' });
    }
    if (u.hostname.endsWith('supabase.co')) {
      if (r.request().method() !== 'GET' && !u.pathname.includes('/rpc/')) escrituras.push(r.request().method() + ' ' + u.pathname);
      if (u.pathname.startsWith('/auth/')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESION.user) });
      if (u.pathname.endsWith('/rpc/is_staff')) return r.fulfill({ status: 200, contentType: 'application/json', body: 'true' });
      if (u.pathname.endsWith('/rpc/is_admin')) return r.fulfill({ status: 200, contentType: 'application/json', body: 'false' });
      if (u.pathname.endsWith('/rest/v1/vehiculos')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(vehs) });
      if (u.pathname.endsWith('/rest/v1/products')) {
        // supabase-js pide las páginas con offset/limit (o cabecera Range): se respetan los dos.
        const hr = r.request().headers()['range'];
        const off = u.searchParams.has('offset') ? Number(u.searchParams.get('offset')) : hr ? Number(hr.split('-')[0]) : 0;
        const lim = u.searchParams.has('limit') ? Number(u.searchParams.get('limit')) : hr ? Number(hr.split('-')[1]) - off + 1 : 1000;
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(prods.slice(off, off + lim)) });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    return r.fulfill({ status: 200, body: '' });
  });

  await p.goto('http://panel.test/admin/compatibilidad.html', { waitUntil: 'load' });
  await p.waitForFunction(() => /piezas con stock cargadas|No se pudo/.test(document.getElementById('estado').textContent), null, { timeout: 15000 });
  const cargado = await p.textContent('#estado');
  await p.fill('#auto', 'Celerio 2014 1.0');
  await p.click('button[type=submit]');
  const res = await p.evaluate(() => ({
    estado: document.getElementById('estado').textContent,
    sirve: document.querySelectorAll('.g-sirve .it').length,
    conf: document.querySelectorAll('.g-conf .it').length,
    nombresSirve: [...document.querySelectorAll('.g-sirve .it b')].map((x) => x.textContent),
    editar: document.querySelectorAll('a[href*="producto.html?id="]').length,
    scroll: document.documentElement.scrollWidth > innerWidth + 1,
  }));
  await p.click('#copiar');
  const copiado = await p.evaluate(() => window.__copiado || '');
  await p.screenshot({ path: process.argv[2] || path.join(RAIZ, '..', 'compat.png'), fullPage: false });
  await p.fill('#auto', 'Celerio 2014'); await p.fill('#pieza', 'puerta'); await p.click('button[type=submit]');
  const conPieza = await p.evaluate(() => [...document.querySelectorAll('.it b')].map((x) => x.textContent));
  await b.close();

  const chequeos = {
    carga_inventario_real: new RegExp(prods.length + ' piezas').test(cargado),
    encuentra_celerio: res.sirve > 0 && res.nombresSirve.every((n) => /celerio|alto|k10/i.test(n)),
    sin_editar_para_empleado: res.editar === 0,
    mensaje_cliente_usted: /^Para su Celerio 2014 1\.0 tenemos disponible:/.test(copiado) && /¿Cuál le interesa\?/.test(copiado),
    mensaje_sin_precio_cero: !/\$0\b/.test(copiado),
    mensaje_max_10: (copiado.match(/^• /gm) || []).length <= 10 && (res.sirve <= 10 || /piezas más para su auto/.test(copiado)),
    filtro_pieza: conPieza.length > 0 && conPieza.every((n) => /puerta/i.test(n)),
    celular_sin_scroll_lateral: !res.scroll,
    no_escribe_en_base: escrituras.length === 0,
  };
  const fallas = Object.entries(chequeos).filter(([, v]) => !v).map(([k]) => k);
  console.log(JSON.stringify({ fallas, cargado, estado: res.estado, sirve: res.sirve, conf: res.conf, ejemplo: res.nombresSirve.slice(0, 5), copiado: copiado.split('\n').slice(0, 4), escrituras }, null, 1));
  if (fallas.length) process.exit(1);
  console.log(`OK ${Object.keys(chequeos).length}/${Object.keys(chequeos).length}`);
})();
