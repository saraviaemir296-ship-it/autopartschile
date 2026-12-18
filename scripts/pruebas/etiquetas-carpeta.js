// Sección "Etiquetas de este vehículo" en admin/carpeta.html, con datos falsos (sin Supabase).
// Uso: python3 -m http.server 8771 (raíz del repo) y BASE=http://localhost:8771 node scripts/pruebas/etiquetas-carpeta.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8771';
const fake = `
const V = {id:49,codigo:'EXPL221',marca:'Peugeot',modelo:'Expert',motor:'2.0 HDi',anio_desde:2021,anio_hasta:2021,images:[]};
const P = [
 {id:1,sku:'T-001',name:'Turbo',part_status:'desmontada',stock:1,price_sale:null,precio_estado:'pendiente',ubicacion_fisica:null,images:[],is_active:false},
 {id:2,sku:'T-002',name:'Caja',part_status:'desmontada',stock:1,price_sale:500000,precio_estado:'fijado',ubicacion_fisica:'B3',images:['x'],is_active:true},
 {id:3,sku:'T-003',name:'Capot',part_status:'en_vehiculo',stock:1,price_sale:null,precio_estado:'pendiente',ubicacion_fisica:null,images:[],is_active:false},
 {id:4,sku:'T-004',name:'Foco',part_status:'vendida',stock:0,price_sale:90000,precio_estado:'fijado',ubicacion_fisica:null,images:['x'],is_active:false},
 {id:5,sku:'T-005',name:'Espejo',part_status:'en_vehiculo',stock:1,price_sale:null,precio_estado:'pendiente',ubicacion_fisica:null,images:[],is_active:false}];
function q(t){ const r = t==='vehiculos'?V : t==='v_inventario_vehiculo'?{piezas_disponibles:4}: t==='products'?P : [];
  const o = {select(){return o},eq(){return o},is(){return o},order(){return o},in(){return o},limit(){return Promise.resolve({data:[],error:null})},
    range(){return Promise.resolve({data:r,error:null})},maybeSingle(){return Promise.resolve({data:r,error:null})},then(res){return Promise.resolve({data:[],error:null}).then(res)}}; return o; }
export const supabase = {from:q, rpc(){return Promise.resolve({data:true})}};
export async function requireStaff(){return {}}
export const money = (n) => '$' + n;`;
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage(); let f = 0;
  const ok = (c, m) => { console.log((c ? 'OK  ' : 'FALLA ') + m); if (!c) f++; };
  await pg.route('**/admin/admin-common.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
  pg.on('pageerror', e => ok(false, 'error JS: ' + e.message));
  await pg.goto(BASE + '/admin/carpeta.html?id=49#etq');
  await pg.waitForSelector('#etqBtns a');
  const txt = await pg.$$eval('#etqBtns > *', e => e.map(x => x.textContent));
  ok(JSON.stringify(txt) === JSON.stringify(['Todas las disponibles (4)', 'Desmontadas (2)', 'Desmontadas sin estante (1)', 'Siguen en el auto (2)', 'Seleccionadas (0)']), 'botones: ' + txt.join(' | '));
  ok(await pg.$$eval('#filas .sel', e => e.length) === 4, 'casillas solo en piezas no vendidas');
  await pg.click('#filas .sel[data-id="3"]'); await pg.click('#filas .sel[data-id="5"]');
  const href = await pg.$eval('#etqBtns a:last-child', a => a.getAttribute('href'));
  ok(/ids=3,5$/.test(href) && /fmt=s6040/.test(href), 'seleccionadas → ' + href);
  await pg.selectOption('#etqFmt', 's10050');
  ok((await pg.$eval('#etqBtns a', a => a.getAttribute('href'))).includes('fmt=s10050'), 'cambia el formato en los enlaces');
  // La página de etiquetas respeta ids y fmt
  const pe = await b.newPage();
  await pe.route('**/admin/admin-common.js', r => r.fulfill({ contentType: 'application/javascript', body: `
const rows=[1,2,3,5].map(i=>({id:i,sku:'T-00'+i,name:'Pieza '+i,category:'X',vehiculo_id:49,is_active:false,images:[],vehiculos:{marca:'Peugeot',modelo:'Expert'}}));
const o={select(){return o},is(){return o},not(){return o},order(){return o},range(){return Promise.resolve({data:rows,error:null})}};
export const supabase={from(){return o}}; export async function requireStaff(){return {}}` }));
  await pe.goto(BASE + '/admin/etiquetas.html?fmt=s10050&ids=3,5');
  await pe.waitForSelector('.lb');
  ok(await pe.$$eval('.lb', e => e.length) === 2, 'etiquetas.html imprime solo las 2 elegidas');
  ok(await pe.$eval('#fmt', s => s.value) === 's10050', 'etiquetas.html toma el formato de la URL');
  await b.close(); console.log(f ? f + ' falla(s)' : 'OK todo'); process.exit(f ? 1 : 0);
})();
