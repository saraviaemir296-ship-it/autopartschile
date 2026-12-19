// Prueba SV-0336: Dashboard del panel (/admin/index.html) con Supabase simulado.
// Uso: node scripts/build-public.js && (servidor de dist/ en el puerto 8765, resuelve URLs sin .html) && node scripts/pruebas/dashboard-admin.js
// Escenario A: con la función dashboard_sistema (migración 20261218e). Escenario B: sin ella (debe avisar y no romper).
// Verifica: secciones con datos, orden de "Lo trabado" por plata, aviso sin migración, sin errores JS, sin scroll horizontal en celular.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765';
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self' https://zlyforhywunqhitrdreo.supabase.co; img-src 'self' data: https://zlyforhywunqhitrdreo.supabase.co; style-src 'self' 'unsafe-inline'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u-prueba', role: 'authenticated', exp: 4102444800 })}.firma`;
const SESION = { access_token: JWT, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: { id: 'u-prueba', aud: 'authenticated', role: 'authenticated' } };
const SISTEMA = {
  automaticas: [
    { nombre: 'webpay-reconcile-5min', activa: true, horario: '*/5 * * * *', ultima: '2026-12-18T13:50:00Z', estado: 'succeeded' },
    { nombre: 'meli-questions-5min', activa: true, horario: '*/5 * * * *', ultima: '2026-12-18T13:50:00Z', estado: 'failed' },
    { nombre: 'precio-mercado-semanal', activa: false, horario: '40 11 * * 1', ultima: '2026-12-07T11:40:00Z', estado: 'succeeded' },
  ],
  pedidos: { ultimo: '2026-11-21T16:01:08Z', d30_creados: 1, d30_completados: 0, d30_cancelados: 0, pendientes: 16 },
  mercadolibre: { conectada: true, preguntas_sin_responder: 2, ultimo_error_precios: { cuando: '2026-12-07T11:40:02Z', error: 'Error: Mercado Libre respondió 403' } },
  aprobaciones: [],
  finanzas: { desde: '2026-12-01', hasta: '2026-12-18', ventas_mes: 3638500, ventas_n: 32, gastos_mes: 434653, gastos_n: 8, compras_autos_mes: 1325000, compras_autos_n: 2, disponible: 4177862, disponible_detalle: { bank: 2388362, cash: 1078500, wallet: 711000 }, por_cobrar: 100000, otras_gastos_mes: 690000, disponible_todas: 2494975, dias_sin_registrar: 1, obligaciones: [{ nombre: 'Arriendo patio', monto: 150000, vence: '2026-12-05', estado: 'pendiente' }] },
  ventas_14d: [...Array(14)].map((_, i) => ({ dia: `2026-12-${String(5 + i).padStart(2, '0')}`, monto: i === 12 ? 880000 : i === 2 ? -15000 : 0, n: i === 12 ? 4 : 0 })),
  ventas_mes_medio: [{ medio: 'transferencia', monto: 2794500, n: 24 }, { medio: 'efectivo', monto: 725000, n: 10 }],
  ventas_mes_sin_auto: { sin_auto: 15, total: 32 },
  autos: [
    { id: 41, auto: 'Audi A4 2006 gris', estado: 'en_desarme', costo: 600000, recuperado: 0, ventas_n: 0, en_web: 181, valor_web: 16030190 },
    { id: 35, auto: 'Suzuki SX4 2010 rojo', estado: 'en_desarme', costo: 600000, recuperado: 1437000, ventas_n: 7, en_web: 16, valor_web: 2450940 },
    { id: 46, auto: 'Suzuki Celerio 2015 mostaza', estado: 'en_desarme', costo: 1000000, recuperado: 140000, ventas_n: 4, en_web: 0, valor_web: 0 },
    { id: 11, auto: 'Suzuki Swift 2005', estado: 'desarmado', costo: null, recuperado: 0, ventas_n: 0, en_web: 4, valor_web: 1494960 },
  ],
  historial: { desde: '2026-10-28', meses: [
    { mes: '2026-10', ventas: 290000, ventas_n: 3, otros: 15000, gastos: 0, autos: 0, autos_n: 0 },
    { mes: '2026-11', ventas: 7907990, ventas_n: 79, otros: 20000, gastos: 974975, autos: 4700000, autos_n: 6 },
    { mes: '2026-12', ventas: 3638500, ventas_n: 32, otros: 0, gastos: 434653, autos: 1325000, autos_n: 2 } ] },
  herramientas: { webpay_ultimo_pago: '2026-11-18T02:49:28Z', webpay_pagos_30d: 0, mp_ultimo_pago: null, mp_pendientes: 16, meli_ultima_publicacion: '2026-12-17T09:47:26Z', meli_publicadas: 134, marketplace_ultima: '2026-12-17T17:34:25Z', grupos_fb_ultima: '2026-12-15T14:36:45Z', google_perfil_ultima: '2026-12-01T23:40:18Z', avisos_7d: 50, avisos_7d_sin_destinatario: 50, ads_ultima_lectura: '2026-11-26T10:57:21Z' },
  antiguedad: { d0: { n: 696, valor: 62812878 }, d60: { n: 118, valor: 7477660 }, d90: { n: 200, valor: 23729989 } },
  chats: { ultimo_entrante: '2026-11-09T14:30:47Z', esperando: 0, esperando_2h: 0 },
};

function json(r, body, extra = {}) { return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...extra }, body: JSON.stringify(body) }); }

async function escenario(b, conFuncion, ancho, conPlata = true) {
  const p = await b.newPage({ viewport: { width: ancho, height: 900 } });
  const errores = [];
  p.on('pageerror', (e) => errores.push(e.message));
  await p.route('**/*', async (r) => {
    const u = new URL(r.request().url()); const m = r.request().method();
    if (u.hostname.endsWith('supabase.co')) {
      if (m === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      const ruta = u.pathname; const q = u.search;
      if (ruta.startsWith('/auth/')) return json(r, SESION.user);
      if (ruta === '/rest/v1/admins') return json(r, { user_id: 'u-prueba' });
      if (ruta === '/rest/v1/rpc/ventas_resumen') return json(r, { mes_total: 1200000, meta: 5000000, ayer_total: 60000, ayer_n: 1, hoy_total: 0, hoy_n: 0, falta: 3800000, por_dia: 380000, dias_restantes: 10, pendientes_n: 0 });
      if (ruta === '/rest/v1/rpc/ventas_equipo_lista') return json(r, [{ estado: 'pago por confirmar: NO ENTREGAR', monto: 60000 }, { estado: 'esperando a Emir', monto: 20000 }, { estado: 'en caja', monto: 90000 }]);
      if (ruta === '/rest/v1/rpc/dashboard_sistema') return conFuncion ? json(r, SISTEMA) : r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.dashboard_sistema' }) });
      if (ruta === '/rest/v1/agente_tareas') return json(r, [...Array(52)].map(() => ({ agente: 'catalogador', accion: 'revisar_numero_parte' })).concat([{ agente: 'redes_sociales', accion: 'proponer_post_desarme' }]));
      if (ruta === '/rest/v1/meli_questions') return json(r, [], { 'content-range': '*/2' });
      if (ruta === '/rest/v1/products') {
        if (q.includes('images')) return json(r, [{ price_sale: 1000000 }, { price_sale: 2000000 }], { 'content-range': '0-1/741' });
        if (q.includes('en_vehiculo')) return json(r, [{ price_sale: 5000000 }], { 'content-range': '0-0/738' });
        if (q.includes('is_active=eq.false')) return json(r, [], { 'content-range': '*/2052' });
        if (q.includes('deleted_at=not.is.null')) return json(r, [], { 'content-range': '*/258' });
        return json(r, [], { 'content-range': '*/1014' });
      }
      return json(r, []);
    }
    if (u.href.startsWith(BASE + '/admin/') && u.pathname.endsWith('.html')) { const resp = await r.fetch(); return r.fulfill({ response: resp, headers: { ...resp.headers(), 'content-security-policy': CSP } }); }
    return r.continue();
  });
  await p.addInitScript((s) => localStorage.setItem('sb-zlyforhywunqhitrdreo-auth-token', JSON.stringify(s)), SESION);
  await p.goto(BASE + '/admin/index.html' + (conPlata ? '?plata=1' : ''), { waitUntil: 'networkidle' });
  await p.waitForTimeout(800);
  // Estado inicial de las secciones plegables y alto de la página tal como llega (antes de abrir nada).
  const inicial = await p.evaluate(() => ({
    cerradas: [...document.querySelectorAll('details.sec:not([open])')].map((d) => d.id),
    alto: document.documentElement.scrollHeight,
    visible: document.body.innerText,
    ocultos: ['#meta', '#caja', '#ventas14', '#s-historial', '#s-autos'].filter((x) => document.querySelector(x) && document.querySelector(x).hidden),
    alertas: [...document.querySelectorAll('details.sec')].filter((d) => d.querySelector('summary .alerta.on')).map((d) => d.id),
    atajos: document.querySelectorAll('#secnav a').length,
    oficina: (document.querySelector('.acc a.morado') || {}).getAttribute?.('href'),
    atajosRojos: document.querySelectorAll('#secnav a.r').length,
  }));
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/dashboard-${conFuncion ? 'A' : 'B'}-${ancho}${conPlata ? '' : '-sinplata'}-cerrado.png`, fullPage: true });
  // Se abren todas, como lo haría quien revisa, para leer los datos.
  await p.evaluate(() => document.querySelectorAll('details.sec').forEach((d) => { d.open = true; }));
  await p.waitForTimeout(100);
  const r = await p.evaluate(() => ({
    url: location.pathname,
    plata: document.querySelector('#plata').innerText,
    meta: document.querySelector('#meta') ? document.querySelector('#meta').innerText : '(sin sección)',
    trabado: [...document.querySelectorAll('#trabado .fila .t')].map((e) => e.textContent),
    trabadoN: [...document.querySelectorAll('#trabado .fila .n')].map((e) => e.innerText.replace(/\s+/g, ' ')),
    sistema: document.querySelector('#sistema').innerText,
    web: document.querySelector('#web').innerText,
    inv: document.querySelector('#inv').innerText,
    caja: document.querySelector('#caja').innerText,
    v14: document.querySelector('#ventas14').innerText,
    barras: document.querySelectorAll('#ventas14 .barras .b').length,
    autos: document.querySelector('#autos').innerText,
    autoPrimero: (document.querySelector('#autos tr:nth-child(2) td') || {}).innerText || '',
    antig: document.querySelector('#antig').innerText,
    hist: document.querySelector('#historial').innerText,
    tools: [...document.querySelectorAll('#tools .tool')].map((t) => ({ c: t.className, x: t.innerText })),
    histCols: document.querySelectorAll('#historial .hist .cols i').length,
    scrollX: document.documentElement.scrollWidth > window.innerWidth + 1,
    tituloAncho: document.querySelector('#trabado .fila .t') ? document.querySelector('#trabado .fila .t').getBoundingClientRect().width : 0,
  }));
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/dashboard-${conFuncion ? 'A' : 'B'}-${ancho}.png`, fullPage: true });
  await p.close();
  return { ...r, inicial, errores };
}

(async () => {
  const b = await chromium.launch();
  const A = await escenario(b, true, 1200);
  const B = await escenario(b, false, 390);
  const M = await escenario(b, true, 390); // celular con datos completos
  const O = await escenario(b, true, 390, false); // como lo ve Emir: sin cifras de plata de la caja
  await b.close();
  const chequeos = {
    A_sin_errores_js: A.errores.length === 0,
    A_no_redirige: A.url === '/admin/index.html' || A.url === '/admin/index' || A.url === '/admin/',
    A_meta: A.meta.includes('$1.200.000'),
    A_por_confirmar: A.plata.includes('$60.000') && /no entregar/i.test(A.plata),
    A_pedidos_pendientes: A.plata.includes('16'),
    A_orden_por_plata: A.trabado[0].startsWith('Piezas publicadas que siguen en el auto') && A.trabado[1].startsWith('Piezas publicadas sin foto'),
    A_valor_publicado: A.trabadoN[0].includes('738') && A.trabadoN[0].includes('$5.000.000') && A.trabadoN[1].includes('$3.000.000'),
    A_numeros_parte: A.trabadoN.some((n) => n.startsWith('52')),
    A_semaforo_falla: A.sistema.includes('meli-questions-5min') && A.sistema.includes('1 tarea automática apagada'),
    A_ultimo_pedido: /Último pedido web/.test(A.sistema),
    A_web_no_medido: /No medido/.test(A.web) && A.web.includes('Pedidos completados'),
    A_inventario: A.inv.includes('1.014') && A.inv.includes('2.052') && A.inv.includes('258'),
    A_caja: A.caja.includes('$3.638.500') && A.caja.includes('$4.177.862') && A.caja.includes('$690.000') && !/fiad/i.test(A.caja) && /Cuenta vencida/.test(A.caja) && A.caja.includes('Arriendo patio'),
    A_ventas14: A.barras === 14 && A.v14.includes('$865.000') && A.v14.includes('transferencia') && A.v14.includes('15 de 32'),
    A_autos_orden_valor_web: A.autoPrimero.startsWith('Audi A4'),
    A_autos_marcas: A.autos.includes('0 en la web') && A.autos.includes('pagado') && A.autos.includes('240%') && /sin dato/.test(A.autos),
    A_historial: A.histCols === 9 && A.hist.includes('$11.836.490') && A.hist.includes('$1.409.628') && A.hist.includes('$6.025.000') && A.hist.includes('28-10-2026') && /noviembre/i.test(A.hist) && A.hist.includes('$10.461.862') && A.hist.includes('$4.436.862'),
    A_herramientas: A.tools.length === 13 && A.tools[0].c.includes(' r') && A.tools.some((t) => /Avisos/.test(t.x) && !/Telegram/.test(t.x) && t.c.includes(' r') && /no llegaron al celular/.test(t.x) && /bandeja/.test(t.x)) && A.tools.some((t) => /Mercado Pago/.test(t.x) && /Nunca se completó/.test(t.x)) && A.tools.some((t) => /WhatsApp/.test(t.x) && t.c.includes(' r')),
    A_antiguedad: A.antig.includes('200') && A.antig.includes('$23.729.989'),
    A_chats_no_medido: A.trabadoN.some((n) => /no medido/.test(n)) && A.trabado.some((t) => t.startsWith('Clientes esperando')),
    B_sin_errores_js: B.errores.length === 0,
    B_aviso_migracion: B.sistema.includes('20261218e'),
    B_plata_sigue: B.plata.includes('$60.000') && /falta aplicar la migración/.test(B.plata),
    B_trabado_sigue: B.trabado.length === 6,
    B_movil_sin_scroll_horizontal: !B.scrollX,
    B_nuevas_no_medido: /no medido/i.test(B.caja) && /no medido/i.test(B.v14) && /no medido/i.test(B.autos) && /no medido/i.test(B.hist) && B.tools.length === 13 && B.tools.some((t) => /No medido/.test(t.x)),
    // 18-dic: en el celular el número va a la derecha del título (fila más baja); el título queda en ~230 px y se lee en 2 líneas. Antes se aplastaba a un hilo.
    B_movil_titulo_ancho: B.tituloAncho > 200,
    // Celular: antes medía 9.224 px (~11 pantallas). Plata y Lo trabado abiertas; el resto plegado y con aviso rojo si adentro hay algo en rojo.
    M_sin_errores_js: M.errores.length === 0,
    M_movil_sin_scroll_horizontal: !M.scrollX,
    M_escritorio_todo_abierto: A.inicial.cerradas.length === 0,
    M_movil_plegadas: ['s-autos', 's-historial', 's-sistema', 's-web', 's-inv', 's-tools', 's-menu'].every((id) => M.inicial.cerradas.includes(id)) && !M.inicial.cerradas.includes('s-plata') && !M.inicial.cerradas.includes('s-trabado'),
    M_movil_alto: M.inicial.alto < 4200,
    M_alertas_rojas: M.inicial.alertas.includes('s-sistema') && M.inicial.alertas.includes('s-tools') && M.inicial.atajosRojos >= 2 && M.inicial.atajos === 9,
    // 18-dic, Emir: "No pongas plata". Sin ?plata=1 no se ve ninguna cifra que salga de la caja.
    O_sin_errores_js: O.errores.length === 0,
    O_secciones_ocultas: O.inicial.ocultos.length === 5,
    O_sin_cifras_caja: ['$3.638.500', '$4.177.862', '$434.653', '$11.836.490', '$1.200.000', '$60.000', '$20.000', '$1.437.000'].every((x) => !O.inicial.visible.includes(x)),
    O_alertas_siguen: /Por resolver/.test(O.inicial.visible) && /no entregar/i.test(O.plata) && O.plata.includes('16') && O.trabado.length === 6,
    // Emir: "No pongas caja ahí": la sección Por resolver no habla de la caja.
    O_sin_caja_en_por_resolver: !/caja/i.test(O.plata) && !/caja/i.test(O.inicial.visible.split('Lo trabado')[0]),
    // En producción Netlify reescribe el link sin .html (pretty URLs): ambas formas abren la misma página.
    O_boton_oficina: /^\/admin\/equipo-ia(\.html)?#oficina$/.test(O.inicial.oficina || ''),
    M_datos_al_abrir: M.hist.includes('$11.836.490') && M.tools.length === 13 && M.sistema.includes('meli-questions-5min'),
  };
  const fallas = Object.entries(chequeos).filter(([, v]) => !v).map(([k]) => k);
  console.log(JSON.stringify({ chequeos, fallas, errores: { A: A.errores, B: B.errores, M: M.errores, O: O.errores }, altoMovil: M.inicial.alto, altoSinPlata: O.inicial.alto }, null, 1));
  if (fallas.length) { console.log('DETALLE', JSON.stringify({ A, B, Ovisible: O.inicial.visible }, null, 1)); process.exit(1); }
  console.log(`OK ${Object.keys(chequeos).length}/${Object.keys(chequeos).length}`);
})();
