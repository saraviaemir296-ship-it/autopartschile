const { chromium } = require('playwright');
// Prueba de admin/etiquetas.html con datos falsos (sin Supabase): cuenta etiquetas, desbordes y códigos de barras.
// Uso: python3 -m http.server 8771 (en la raíz del repo) y luego BASE=http://localhost:8771 node scripts/pruebas/etiquetas.js [carpeta_capturas]
// Para leer los códigos de las capturas se usó zxing-cpp (Python), fuera del repo.
const SP = process.argv[2] || require('os').tmpdir();
const BASE = process.env.BASE || 'http://localhost:8771';
const fake = `
const rows = [
 {id:2037,sku:'EXPL221-004',name:'Turbo Peugeot Expert 2.0 HDi 2017-2023',slug:'turbo-x',price_sale:null,images:[],category:'Motores y componentes',oem_number:null,foto_limpia:null,vehiculo_id:49,is_active:false,ubicacion_fisica:'B3',vehiculos:{marca:'Peugeot',modelo:'Expert',motor:'2.0 HDi diésel',anio_desde:2021,anio_hasta:2021}},
 {id:1504,sku:'P208PT-002',name:'Computador de motor Valeo V46.11 9811545080 Peugeot 208 1.2 PureTech 82',slug:'ecu',price_sale:279990,images:['a'],category:'Eléctrico y electrónica',oem_number:'9811545080',foto_limpia:true,vehiculo_id:42,is_active:true,ubicacion_fisica:null,vehiculos:{marca:'Peugeot',modelo:'208',motor:'1.2 PureTech 82',anio_desde:2015,anio_hasta:2019}},
 {id:1135,sku:'TRK19BL-CAJA',name:'Caja de cambios mecánica 5 velocidades Chevrolet Tracker 1.8 2019',slug:'caja',price_sale:516990,images:['a'],category:'Cajas de cambio y transmisión',oem_number:null,foto_limpia:true,vehiculo_id:36,is_active:true,ubicacion_fisica:null,vehiculos:{marca:'Chevrolet',modelo:'Tracker',motor:'1.8',anio_desde:2019,anio_hasta:2019}}];
const q = {select(){return q},is(){return q},not(){return q},order(){return q},range(){return Promise.resolve({data:rows,error:null})}};
export const supabase = {from(){return q}};
export async function requireStaff(){return {}}`;
(async () => {
  const b = await chromium.launch(); const out = []; let fails = 0;
  for (const [fmt, url] of [['s10050',''],['s6040',''],['s5030',''],['s6040','?id=1504'],['s6040','?sku=TRK19BL-CAJA']]) {
    const pg = await b.newPage({ deviceScaleFactor: +(process.env.DSF||4) });
    await pg.route('**/admin/admin-common.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
    await pg.addInitScript(f => { try { localStorage.setItem('etq_fmt', f); } catch {} }, fmt);
    await pg.goto(BASE + '/admin/etiquetas.html' + url);
    await pg.waitForSelector('.lb');
    const n = await pg.$$eval('.lb', e => e.length);
    const over = await pg.$$eval('.lb', ls => ls.map(l => l.scrollHeight > l.clientHeight + 1 || l.scrollWidth > l.clientWidth + 1));
    const bcs = await pg.$$('.lb .bc');
    const shot = `${SP}/etq-${fmt}${url ? '-solo' : ''}.png`;
    await (await pg.$('.lb')).screenshot({ path: shot });
    out.push({ fmt, url, n, desbordes: over.filter(Boolean).length, barras: bcs.length, shot });
    await pg.close();
  }
  console.log(JSON.stringify(out, null, 1)); await b.close();
  const esperado = [3, 3, 3, 1, 1];
  out.forEach((o, i) => { if (o.n !== esperado[i] || o.desbordes || o.barras !== o.n) { fails++; console.error('FALLA', o); } });
  console.log(fails ? fails + ' falla(s)' : 'OK 5/5'); process.exit(fails ? 1 : 0);
})();
