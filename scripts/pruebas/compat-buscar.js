// Prueba SV-0345: lógica del buscador de compatibilidad del panel (admin/compat-buscar.js).
// Uso: node scripts/pruebas/compat-buscar.js
(async () => {
  const { parseConsulta, buscar, aniosDe } = await import('../../admin/compat-buscar.js');
  const vCel = { marca: 'Suzuki', modelo: 'Celerio', motor: '1.0 K10B', anio_desde: 2008, anio_hasta: 2014 };
  const P = [
    { id: 1, name: 'Escape completo Suzuki Celerio 2008-2014', price_sale: 50000, vehicle_compatibility: { make: 'Suzuki', model: 'Celerio', years: '2008-2014' }, vehiculo: vCel },
    { id: 2, name: 'Eje trasero Suzuki Celerio 2008-2013', price_sale: 90000, vehicle_compatibility: { make: 'Suzuki', model: 'Celerio', years: '2008-2013' }, vehiculo: { ...vCel, anio_hasta: 2013 } },
    { id: 3, name: 'Puerta delantera izquierda Suzuki Celerio 1.0 2012', price_sale: 70000, vehicle_compatibility: { make: 'Suzuki', model: 'Celerio', years: '2012', engine: '1.0 K10B' }, vehiculo: { ...vCel, anio_desde: 2012, anio_hasta: 2012 } },
    { id: 4, name: 'Caja de cambios Suzuki Swift 1.2 K12M 2011-2018', price_sale: 594990, vehicle_compatibility: { make: 'Suzuki', model: 'Swift', years: '2011-2018', engine: '1.2 K12M' }, vehiculo: null },
    { id: 5, name: 'Alternador Suzuki Alto 800', price_sale: 40000, vehicle_compatibility: { make: 'Suzuki', model: 'Alto', also: ['Suzuki Celerio 1.0 2009-2014'] }, vehiculo: null },
    { id: 6, name: 'Motor completo Suzuki Celerio 1.2 K12B 2015-2020', price_sale: 750000, vehicle_compatibility: { make: 'Suzuki', model: 'Celerio', years: '2015-2020', engine: '1.2 K12B' }, vehiculo: null },
    { id: 7, name: 'Radiador Celerio', price_sale: 0, vehicle_compatibility: {}, vehiculo: null },
    { id: 8, name: 'Escape Chevrolet Spark Celerio-look 2010-2015', price_sale: 30000, vehicle_compatibility: { make: 'Chevrolet', model: 'Spark' }, vehiculo: null },
  ];
  const ids = (arr) => arr.map((x) => x.p.id).sort((a, b) => a - b).join(',');
  const r = buscar(P, 'Suzuki Celerio 2014 1.0');
  const r2 = buscar(P, 'celerio 2014', 'escape');
  const r3 = buscar(P, 'swift 2015 k12m');
  const r4 = buscar(P, 'celerio 2014 k10b');
  const q = parseConsulta('SX4 2010 1,6 M16A');
  const chequeos = {
    parse_anio_cil_codigo: q.anio === 2010 && q.cilindrada === '1.6' && q.codigo === 'm16a' && q.modelo.join() === 'sx4',
    parse_no_confunde_k10_modelo: parseConsulta('alto k10 2012').modelo.join() === 'alto,k10',
    anios_rango: JSON.stringify(aniosDe('Celerio 2008-2014')) === '[2008,2014]' && JSON.stringify(aniosDe('2012')) === '[2012,2012]',
    sirve_rango_y_also: ids(r.sirve) === '1,5',
    confirmar_auto_donante_otro_anio_y_sin_anio: ids(r.confirmar) === '3,7',
    fuera_rango: ids(r.fuera) === '2,6',
    marca_filtra_otra_marca: ![...r.sirve, ...r.confirmar, ...r.fuera].some((x) => x.p.id === 8),
    filtro_pieza: ids(r2.sirve) === '1,8' && r2.confirmar.length === 0 && r2.fuera.length === 0,
    otro_modelo_no_aparece: ![...r.sirve, ...r.confirmar, ...r.fuera].some((x) => x.p.id === 4),
    swift_codigo_ok: ids(r3.sirve) === '4',
    motor_distinto_confirma: (() => { const x = buscar(P, 'swift 2015 1.4'); return ids(x.confirmar) === '4' && /motor de la ficha/.test(x.confirmar[0].motivo); })(),
    codigo_k10b: ids(r4.sirve) === '1,5,8', // 8 trae 'Celerio' en el nombre y la búsqueda no da marca
    orden_por_precio: r.sirve[0].p.id === 1,
    vacio_no_devuelve_todo: buscar(P, '2014').sirve.length === 0,
  };
  const fallas = Object.entries(chequeos).filter(([, v]) => !v).map(([k]) => k);
  console.log(JSON.stringify({ fallas, sirve: ids(r.sirve), confirmar: ids(r.confirmar), fuera: ids(r.fuera) }));
  if (fallas.length) process.exit(1);
  console.log(`OK ${Object.keys(chequeos).length}/${Object.keys(chequeos).length}`);
})();
