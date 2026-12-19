// Prueba del Centro de Mando (/admin/equipo-ia.html) con Supabase simulado.
// Verifica: ventas desde la caja (no $0 de v_ventas), gráficos, acciones rápidas, colores por área, escritorios con botones,
// ficha del agente, filtro de aprobaciones por agente, sin agentes de Grúas, sin errores JS y sin scroll horizontal en celular.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u-prueba', role: 'authenticated', exp: 4102444800 })}.firma`;
const SESION = { access_token: JWT, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: { id: 'u-prueba', aud: 'authenticated', role: 'authenticated' } };
const AGENTES = [
  { codigo: 'catalogador', nombre: 'Catalogador', emoji: '🏷️', area: 'Publicación', construido: true, programacion: 'diario', rol: 'Pide el N° de parte', orden: 1 },
  { codigo: 'finanzas', nombre: 'Finanzas', emoji: '💰', area: 'Administración · Finanzas', construido: true, programacion: 'diario', rol: 'Lee la caja', orden: 2 },
  { codigo: 'recepcionista', nombre: 'Recepcionista', emoji: '🎧', area: 'Ventas', construido: true, programacion: 'por mensaje', rol: 'Atiende', orden: 3 },
  { codigo: 'cotizador_grua', nombre: 'Cotizador de grúa', emoji: '🚛', area: 'Grúas', construido: true, programacion: 'aparte', rol: 'Grúas', orden: 4 },
  { codigo: 'seo_geo', nombre: 'SEO / GEO', emoji: '🔍', area: 'Marketing · Buscadores', construido: false, programacion: 'pendiente', rol: 'SEO', orden: 5 },
];
const D = {
  generado_at: '2026-12-18T14:00:00Z',
  kpis: { ventas_hoy: { total: 0, n: 0 }, ventas_semana: { total: 0, n: 0 }, ventas_mes: { total: 0, n: 0 }, leads_por_etapa: { nuevo: 3, cotizado: 2 }, tasa_cierre_90d: {}, piezas_disponibles: 1000, piezas_sin_publicar: 10, piezas_precio_pendiente: 0, piezas_publicables: 5, valor_stock: 1000000, dias_promedio_venta: { dias: 9, n: 3 }, aprobaciones_pendientes: 3 },
  finanzas: { ventas_mes: 3638500, ventas_n: 32, gastos_mes: 1124653, gastos_n: 15, compras_autos_mes: 1325000, compras_autos_n: 2, disponible: 2434975, disponible_detalle: { bank: 888365, cash: 835610, wallet: 711000 }, por_cobrar: 430000, obligaciones: [], dias_sin_registrar: 1, ultimo_registro: '2026-12-17' },
  ads: [], cron: [], leads: [], inventario: [], oportunidades: [], errores_recientes: [],
  equipo: [{ agente: 'catalogador', tareas_hoy: 4, errores_7d: 0, esperando_aprobacion: 2 }, { agente: 'finanzas', tareas_hoy: 2, errores_7d: 1, esperando_aprobacion: 1 }, { agente: 'cotizador_grua', tareas_hoy: 9, errores_7d: 0, esperando_aprobacion: 0 }],
  aprobaciones: [
    { tipo: 'tarea', id: 1, agente: 'catalogador', accion: 'revisar_numero_parte', propuesta: 'Leer N° de la pieza 1', desde: '2026-12-18T10:00:00Z' },
    { tipo: 'tarea', id: 2, agente: 'catalogador', accion: 'revisar_numero_parte', propuesta: 'Leer N° de la pieza 2', desde: '2026-12-18T10:00:00Z' },
    { tipo: 'tarea', id: 3, agente: 'finanzas', accion: 'marcar_vendida', propuesta: 'Marcar vendida la pieza 3', desde: '2026-12-18T10:00:00Z' },
  ],
};
const AVISOS = [
  { id: 104, titulo: '🚦 2 en rojo', texto: 'WhatsApp sin mensajes hace 9 días', url: '/admin/index.html', created_at: '2026-12-18T13:30:00Z' },
  { id: 103, titulo: '🚦 2 en rojo', texto: 'WhatsApp sin mensajes hace 9 días', url: '/admin/index.html', created_at: '2026-12-18T12:30:00Z' },
  { id: 102, titulo: '🚦 2 en rojo', texto: 'WhatsApp sin mensajes hace 9 días', url: '/admin/index.html', created_at: '2026-12-18T11:30:00Z' },
  { id: 101, titulo: '<img src=x onerror="window.__xss=1">Cierre del día', texto: 'Ventas registradas', url: 'https://malo.example/x', created_at: '2026-12-18T02:00:00Z' },
];
const VR = { mes_total: 3538500, meta: 13000000, hoy_total: 0, hoy_n: 0, ayer_total: 820000, ayer_n: 3, falta: 9461500, por_dia: 860000, dias_restantes: 11, pendientes_n: 0 };
function json(r, body, extra = {}) { return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...extra }, body: JSON.stringify(body) }); }
async function escenario(b, ancho) {
  const p = await b.newPage({ viewport: { width: ancho, height: 900 } });
  const errores = [];
  p.on('pageerror', (e) => errores.push(e.message));
  await p.route('**/*', async (r) => {
    const u = new URL(r.request().url()); const m = r.request().method();
    if (u.hostname.endsWith('supabase.co')) {
      if (m === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      const ruta = u.pathname;
      if (ruta.startsWith('/auth/')) return json(r, SESION.user);
      if (ruta === '/rest/v1/admins') return json(r, { user_id: 'u-prueba' });
      if (ruta === '/rest/v1/rpc/dashboard_equipo_ia') return json(r, D);
      if (ruta === '/rest/v1/rpc/ventas_resumen') return json(r, VR);
      if (ruta === '/rest/v1/rpc/dashboard_sistema') return r.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"code":"PGRST202"}' });
      if (ruta === '/rest/v1/rpc/dashboard_wa') return json(r, { auditoria: null, oportunidades: [], dudosos: [], ultimos: [] });
      if (ruta === '/rest/v1/rpc/dossier_al_dia') return json(r, '# DOSSIER prueba');
      if (ruta === '/rest/v1/agentes') return json(r, AGENTES);
      if (ruta === '/rest/v1/avisos') return json(r, AVISOS);
      if (ruta === '/rest/v1/conocimiento_agentes') return json(r, [{ clave: 'k', titulo: 'Regla del N° de parte', contenido: 'No inventar números OEM.', agentes: ['catalogador'], fuente: 'skill' }]);
      if (ruta === '/rest/v1/agente_tareas') return json(r, [{ id: 9, agente: 'catalogador', accion: 'revisar_numero_parte', resultado: 'ok', estado_aprobacion: 'pendiente', propuesta: 'Leer N°', created_at: '2026-12-18T10:00:00Z' }]);
      return json(r, []);
    }
    return r.continue();
  });
  await p.addInitScript((s) => { localStorage.setItem('sb-zlyforhywunqhitrdreo-auth-token', JSON.stringify(s)); localStorage.removeItem('cm_tab'); }, SESION);
  await p.goto(BASE + '/admin/equipo-ia.html', { waitUntil: 'networkidle' });
  await p.waitForTimeout(700);
  const r = {};
  r.kpis = await p.$eval('#kpis', (e) => e.innerText);
  r.graficos = await p.$eval('#graficos', (e) => e.innerText);
  r.nGraficos = await p.$$eval('#graficos .ch', (l) => l.length);
  r.rapidas = await p.$$eval('#rapidas button', (l) => l.length);
  await p.click('#tabs button[data-t="oficina"]');
  await p.waitForTimeout(300);
  r.desks = await p.$$eval('#office .desk', (l) => l.map((d) => d.querySelector('.nm').textContent));
  r.colorDesk = await p.$eval('#office .desk[data-ag="catalogador"]', (d) => getComputedStyle(d).borderTopColor);
  r.botonesDesk = await p.$$eval('#office .desk[data-ag="catalogador"] button', (l) => l.map((b) => b.className));
  await p.click('#office .desk[data-ag="catalogador"] .nm');
  await p.waitForTimeout(400);
  r.ficha = await p.$eval('#dw', (e) => e.innerText);
  r.fichaVisible = await p.$eval('#drawer', (e) => !e.hidden);
  await p.click('#dw [data-rev]');
  await p.waitForTimeout(300);
  r.tabAprob = await p.$eval('#s-aprob', (e) => e.classList.contains('on'));
  r.cardsFiltradas = await p.$$eval('#aprob .card.ag', (l) => l.length);
  r.chipOn = await p.$eval('#chipsAprob .chip.on', (e) => e.textContent);
  r.btnAprobar = await p.$eval('#aprob button[data-dec="aprobada"]', (e) => getComputedStyle(e).backgroundColor);
  // El botón 🏢 Oficina del Dashboard enlaza a /admin/equipo-ia.html#oficina: debe abrir esa pestaña directo.
  await p.goto(BASE + '/admin/equipo-ia.html?desde=dashboard#oficina', { waitUntil: 'networkidle' }); // otra URL: obliga a recargar
  await p.waitForTimeout(700);
  r.oficinaPorLink = await p.$eval('#tabs button[data-t="oficina"]', (b) => b.classList.contains('on'));
  r.desksPorLink = await p.$$eval('#office .desk', (l) => l.length);
  // Bandeja de avisos: contador de no leídos, repetidos agrupados, marcar leído persiste, sin HTML inyectado ni links externos.
  r.badgeAvisos = await p.$eval('#nAvisos', (e) => (e.hidden ? '' : e.textContent));
  await p.click('#tabs button[data-t="avisos"]');
  await p.waitForTimeout(300);
  r.tabAvisos = await p.$eval('#s-avisos', (e) => e.classList.contains('on'));
  r.avisosCards = await p.$$eval('#avisos .aviso', (l) => l.length);
  r.avisosNuevos = await p.$$eval('#avisos .aviso.nuevo', (l) => l.length);
  r.avisosTexto = await p.$eval('#avisos', (e) => e.innerText);
  r.avisosRep = await p.$$eval('#avisos .rep', (l) => l.map((x) => x.textContent));
  r.avisosLinks = await p.$$eval('#avisos a.ir', (l) => l.map((a) => a.getAttribute('href')));
  r.xss = await p.evaluate(() => window.__xss === 1 || !!document.querySelector('#avisos img'));
  await p.click('#avLeer');
  await p.waitForTimeout(200);
  r.badgeTrasLeer = await p.$eval('#nAvisos', (e) => e.hidden);
  r.nuevosTrasLeer = await p.$$eval('#avisos .aviso.nuevo', (l) => l.length);
  await p.goto(BASE + '/admin/equipo-ia.html?r=2#avisos', { waitUntil: 'networkidle' });
  await p.waitForTimeout(700);
  r.avisosPorLink = await p.$eval('#tabs button[data-t="avisos"]', (b) => b.classList.contains('on'));
  r.badgeTrasRecargar = await p.$eval('#nAvisos', (e) => e.hidden);
  await p.click('#avNuevos');
  await p.waitForTimeout(150);
  r.soloNuevosVacio = await p.$eval('#avisos', (e) => e.innerText.includes('No hay avisos sin leer'));
  r.scrollX = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  if (process.env.SHOT) { await p.click('#tabs button[data-t="resumen"]'); await p.waitForTimeout(200); await p.screenshot({ path: `${process.env.SHOT}/cm-resumen-${ancho}.png`, fullPage: true }); await p.click('#tabs button[data-t="oficina"]'); await p.waitForTimeout(300); await p.screenshot({ path: `${process.env.SHOT}/cm-oficina-${ancho}.png`, fullPage: false }); }
  await p.close();
  return { ...r, errores };
}
(async () => {
  const b = await chromium.launch();
  const A = await escenario(b, 1200), B = await escenario(b, 390);
  await b.close();
  const c = {
    sin_errores_js: !A.errores.length && !B.errores.length,
    ventas_mes_caja: A.kpis.includes('$3.638.500') && A.kpis.includes('Ventas mes (caja)'),
    ventas_ayer_caja: A.kpis.includes('$820.000'),
    graficos: A.nGraficos >= 4 && A.graficos.includes('Meta del mes') && A.graficos.includes('$3.538.500') && A.graficos.includes('Plata disponible'),
    acciones_rapidas: A.rapidas >= 8,
    sin_gruas: !A.desks.some((n) => /gr[uú]a/i.test(n)) && A.desks.length === 4,
    oficina_por_link: A.oficinaPorLink === true && A.desksPorLink === 4,
    color_area: A.colorDesk === 'rgb(152, 135, 239)',
    botones_escritorio: A.botonesDesk.some((c) => c.includes('ok')) && A.botonesDesk.some((c) => c.includes('blue')),
    ficha_agente: A.fichaVisible && A.ficha.includes('Catalogador') && A.ficha.includes('Regla del N° de parte') && A.ficha.includes('Revisar sus 2'),
    filtro_aprob: A.tabAprob && A.cardsFiltradas === 2 && A.chipOn.includes('Catalogador'),
    aprobar_verde: A.btnAprobar === 'rgb(22, 163, 74)',
    movil_sin_scroll: !B.scrollX,
    avisos_contador: A.badgeAvisos === '4',
    avisos_agrupados: A.tabAvisos && A.avisosCards === 2 && A.avisosNuevos === 2 && A.avisosRep.length === 1 && A.avisosRep[0] === '×3',
    avisos_sin_html: !A.xss && A.avisosTexto.includes('<img src=x') && A.avisosLinks.length === 1 && A.avisosLinks[0] === '/admin/index.html',
    avisos_marcar_leido: A.badgeTrasLeer && A.nuevosTrasLeer === 0 && A.avisosPorLink && A.badgeTrasRecargar && A.soloNuevosVacio,
  };
  const f = Object.entries(c).filter(([, v]) => !v).map(([k]) => k);
  console.log(JSON.stringify({ c, f, errores: [A.errores, B.errores] }, null, 1));
  if (f.length) { console.log(JSON.stringify({ A, B }, null, 1)); process.exit(1); }
  console.log(`OK ${Object.keys(c).length}/${Object.keys(c).length}`);
})();
