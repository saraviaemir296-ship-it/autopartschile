// Buscador de compatibilidad (SV-0345): el vendedor escribe el auto ("Celerio 2014 1.0") y ve qué piezas hay.
// Lógica pura, sin red: se usa en /admin/compatibilidad.html y en scripts/pruebas/compat-buscar.js.
// Solo usa datos que ya están en la base (nombre, compatibilidad, vehículo de origen). No inventa compatibilidades:
// lo que no se puede asegurar por año o motor queda como "Confirmar", nunca como "Sirve".

const MARCAS = ['suzuki', 'chevrolet', 'hyundai', 'kia', 'audi', 'peugeot', 'jeep', 'nissan', 'toyota', 'mazda', 'ford',
  'citroen', 'renault', 'mitsubishi', 'subaru', 'volkswagen', 'vw', 'honda', 'fiat', 'chery', 'mg', 'dodge', 'chrysler', 'maruti'];
const RELLENO = ['de', 'del', 'la', 'el', 'año', 'ano', 'motor', 'cc', 'modelo', 'para', 'y', 'auto', 'mi'];

export const norm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const esAnio = (t) => /^(19[89]\d|20[0-4]\d)$/.test(t);
const esCilindrada = (t) => /^\d\.\d$/.test(t);
// Códigos de motor: K10B, M16A, K12M, G13B, J20A, F8D... (no confunde modelos como SX4, A4 o K10).
const esCodigoMotor = (t) => /^[a-z]{1,2}\d{1,2}[a-z]{1,2}\d?$/.test(t);

export function parseConsulta(texto) {
  const toks = norm(texto).replace(/(\d),(\d)/g, '$1.$2').split(/[\s,;/()]+/).filter(Boolean);
  const q = { anio: null, cilindrada: null, codigo: null, marcas: [], modelo: [] };
  for (const t of toks) {
    if (esAnio(t)) q.anio = Number(t);
    else if (esCilindrada(t)) q.cilindrada = t;
    else if (esCodigoMotor(t)) q.codigo = t;
    else if (MARCAS.includes(t)) q.marcas.push(t);
    else if (!RELLENO.includes(t)) q.modelo.push(t);
  }
  return q;
}

// Años desde un texto: "2008-2014" -> [2008, 2014]; "2012" -> [2012, 2012]. Toma el primer rango que encuentra.
export function aniosDe(texto) {
  const s = norm(texto);
  const r = s.match(/\b(19[89]\d|20[0-4]\d)\s*(?:-|–|a|al)\s*(19[89]\d|20[0-4]\d)\b/);
  if (r) return [Number(r[1]), Number(r[2])];
  const u = s.match(/\b(19[89]\d|20[0-4]\d)\b/);
  return u ? [Number(u[1]), Number(u[1])] : null;
}

function motorDe(texto) {
  const s = norm(texto).replace(/(\d),(\d)/g, '$1.$2');
  const cil = (s.match(/\b\d\.\d\b/g) || []);
  const cod = (s.split(/[\s,;/()]+/).filter(esCodigoMotor));
  return { cil, cod };
}

// p: fila de products (name, vehicle_compatibility, ...) con p.vehiculo = fila de vehiculos o null.
// Devuelve null si no es del modelo buscado; si lo es: { estado: 'sirve'|'confirmar'|'fuera', motivo }.
export function evaluar(p, q, piezaTexto) {
  if (!q.modelo.length && !q.marcas.length) return null;
  const comp = p.vehicle_compatibility && typeof p.vehicle_compatibility === 'object' && !Array.isArray(p.vehicle_compatibility) ? p.vehicle_compatibility : {};
  const v = p.vehiculo || null;
  const nombre = norm(p.name);

  if (piezaTexto) {
    const pz = norm(piezaTexto).split(/\s+/).filter((t) => t && !RELLENO.includes(t));
    if (!pz.every((t) => nombre.includes(t))) return null;
  }

  // Fuentes del modelo: el principal (nombre + compatibilidad + vehículo de origen) y cada "también sirve para".
  const principal = [p.name, comp.make, comp.model, comp.engine, comp.years, v && v.marca, v && v.modelo, v && v.motor].filter(Boolean).join(' ');
  const also = Array.isArray(comp.also) ? comp.also.filter((x) => typeof x === 'string') : [];
  const calza = (txt) => q.modelo.every((t) => norm(txt).includes(t));
  let fuente = null;
  if (q.modelo.length) {
    if (calza(principal)) fuente = 'principal';
    else { const a = also.find(calza); if (a) fuente = a; }
    if (!fuente) return null;
  } else fuente = 'principal';

  // Marca: solo filtra si la pieza tiene marca conocida.
  const marcaPieza = norm((fuente === 'principal' ? (comp.make || (v && v.marca) || '') : fuente));
  if (q.marcas.length && marcaPieza && !q.marcas.some((m) => marcaPieza.includes(m) || (m === 'vw' && marcaPieza.includes('volkswagen')))) return null;

  // Años: rango real del vehículo o de la compatibilidad; si no hay, el del nombre.
  let rango = null;
  if (fuente !== 'principal') rango = aniosDe(fuente);
  else if (v && v.anio_desde) rango = [v.anio_desde, v.anio_hasta || v.anio_desde];
  if (fuente === 'principal' && comp.years) { const r = aniosDe(comp.years); if (r && (!rango || r[1] - r[0] > rango[1] - rango[0])) rango = r; }
  if (!rango) rango = aniosDe(p.name);

  let estado = 'sirve';
  const motivos = [];
  if (q.anio) {
    if (!rango) { estado = 'confirmar'; motivos.push('sin año en la ficha'); }
    else if (rango[0] === rango[1]) {
      if (rango[0] !== q.anio) { estado = 'confirmar'; motivos.push('viene de un auto ' + rango[0]); }
    } else if (q.anio < rango[0] || q.anio > rango[1]) { estado = 'fuera'; motivos.push('ficha dice ' + rango[0] + '-' + rango[1]); }
  }

  // Motor: solo baja a "Confirmar" si la pieza declara un motor distinto. Sin motor en la ficha no se castiga
  // (carrocería, vidrios o tapicería no dependen del motor).
  if (q.cilindrada || q.codigo) {
    const m = motorDe(fuente === 'principal' ? [p.name, comp.engine, v && v.motor].filter(Boolean).join(' ') : fuente);
    const choca = (q.cilindrada && m.cil.length && !m.cil.includes(q.cilindrada)) || (q.codigo && m.cod.length && !m.cod.includes(q.codigo));
    if (choca && estado === 'sirve') { estado = 'confirmar'; }
    if (choca) motivos.push('motor de la ficha: ' + [...m.cil, ...m.cod.map((c) => c.toUpperCase())].join(' '));
  }
  if (fuente !== 'principal') motivos.push('compatible según ficha: ' + fuente);
  return { estado, motivo: motivos.join(' · ') };
}

export function buscar(productos, texto, piezaTexto) {
  const q = parseConsulta(texto);
  const out = { q, sirve: [], confirmar: [], fuera: [] };
  for (const p of productos) {
    const r = evaluar(p, q, piezaTexto);
    if (r) out[r.estado].push({ p, motivo: r.motivo });
  }
  const orden = (a, b) => (Number(b.p.price_sale) || 0) - (Number(a.p.price_sale) || 0);
  out.sirve.sort(orden); out.confirmar.sort(orden); out.fuera.sort(orden);
  return out;
}
