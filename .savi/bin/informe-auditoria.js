#!/usr/bin/env node
/* Informe de transferencia para auditoría externa (protocolo de cierre de Emir, 16-12-2026).
   Junta una narrativa escrita por la sesión (secciones A, B, E–I) con tablas generadas del backlog real
   (C pendientes, D bloqueadas, G automatizaciones, J estado consolidado), para que las cifras cuadren solas.

   Uso: node .savi/bin/informe-auditoria.js <narrativa.md> [--privado salida_privada.md] [--repo salida_repo.md]
   - En la narrativa, lo que va entre <!--privado--> y <!--/privado--> (cifras financieras) solo sale en la copia privada.
   - La copia del repo nunca lleva esas cifras: el repositorio puede ser público.
   - Línea base: .savi/linea_base.json (se crea la primera vez con las tareas abiertas a esa fecha). */
'use strict';
const fs = require('fs');
const path = require('path');
const BASE = path.join(__dirname, '..');
const leer = (f) => JSON.parse(fs.readFileSync(path.join(BASE, f), 'utf8'));
const TERMINAL = ['completada', 'validada_produccion', 'duplicada', 'reemplazada', 'obsoleta'];
const esc = (s) => String(s == null ? '' : s).replace(/\|/g, '/').replace(/\n/g, ' ');

function lineaBase(todas) {
  const f = path.join(BASE, 'linea_base.json');
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const lb = { creada: new Date().toISOString(), nota: 'Tareas abiertas (no terminales) al crear la línea base. El avance se mide solo sobre estas.',
    ids: todas.filter((t) => !TERMINAL.includes(t.estado)).map((t) => t.id) };
  fs.writeFileSync(f, JSON.stringify(lb, null, 2) + '\n');
  return lb;
}

function tablas() {
  const bl = leer('backlog.json').tareas; const ar = leer('archivo.json').tareas;
  const todas = bl.concat(ar); const porId = new Map(todas.map((t) => [t.id, t]));
  const lb = lineaBase(todas);
  const cuenta = (ts) => ts.reduce((m, t) => ((m[t.estado] = (m[t.estado] || 0) + 1), m), {});
  const fila = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`).join('\n');
  const base = lb.ids.map((id) => porId.get(id)).filter(Boolean);
  const baseCerr = base.filter((t) => TERMINAL.includes(t.estado)).length;
  const nuevas = todas.filter((t) => !lb.ids.includes(t.id) && t.fecha_origen >= lb.creada.slice(0, 10));
  const out = [];
  out.push('## J. Estado consolidado del backlog (generado de .savi/backlog.json y .savi/archivo.json)');
  out.push(`Total de tareas registradas: **${todas.length}** (activas ${bl.length} + cerradas ${ar.length}). Cada tarea tiene un solo estado.\n`);
  out.push('| Estado | Tareas |\n|---|---|\n' + fila(cuenta(todas)));
  out.push(`\nLínea base (creada ${lb.creada.slice(0, 10)}): **${lb.ids.length}** tareas abiertas. Cerradas con evidencia desde entonces: **${baseCerr}** (${lb.ids.length ? Math.round((100 * baseCerr) / lb.ids.length) : 0} %). Tareas nuevas después de la línea base: ${nuevas.length}.`);
  out.push('\nSignificado: `probada` = en la rama con pruebas, no en producción · `pendiente_despliegue` = lista, falta aprobación o despliegue · `requiere_aprobacion` = espera decisión de Emir · `completada`/`validada_produccion` = cerrada con evidencia.');
  const pend = bl.filter((t) => t.estado !== 'bloqueada').sort((a, b) => (a.prioridad + a.id).localeCompare(b.prioridad + b.id));
  out.push(`\n## C. Tareas pendientes (todas las activas no bloqueadas: ${pend.length})`);
  out.push('El porcentaje de avance no se informa por tarea: el backlog no lo mide y no se inventa. Se informa el estado.\n');
  out.push('| ID | Proyecto | Prio | Nivel | Estado | Tarea | Depende de | Próxima acción |\n|---|---|---|---|---|---|---|---|');
  for (const t of pend) out.push(`| ${t.id} | ${t.proyecto} | ${t.prioridad} | ${t.nivel} | ${t.estado} | ${esc(t.titulo)} | ${(t.dependencias || []).join(', ')} | ${esc(t.siguiente_accion)} |`);
  const bloq = bl.filter((t) => t.estado === 'bloqueada');
  out.push(`\n## D. Tareas bloqueadas (${bloq.length})`);
  out.push('| ID | Prio | Tarea | Motivo del bloqueo | Intentos | Próxima acción |\n|---|---|---|---|---|---|');
  for (const t of bloq) out.push(`| ${t.id} | ${t.prioridad} | ${esc(t.titulo)} | ${esc(t.bloqueos)} | ${t.intentos || 0} | ${esc(t.siguiente_accion)} |`);
  const au = leer('automatizaciones.json').items;
  out.push(`\n## G. Automatizaciones y agentes (registro .savi/automatizaciones.json: ${au.length})`);
  out.push('Solo `activa` significa que hay evidencia de una ejecución real exitosa (el validador lo exige). El resto está diseñado, en desarrollo o en pruebas.\n');
  out.push('| ID | Estado | Automatización | Evidencia más reciente | Siguiente |\n|---|---|---|---|---|');
  for (const a of au) out.push(`| ${a.id} | ${a.estado} | ${esc(a.titulo)} | ${esc((a.evidencia || []).slice(-1)[0] || '—')} | ${esc(a.siguiente)} |`);
  return out.join('\n');
}

function main() {
  const args = process.argv.slice(2); const narr = args[0];
  if (!narr) { console.error('Uso: informe-auditoria.js <narrativa.md> [--privado f] [--repo f]'); process.exit(1); }
  const flag = (k) => { const i = args.indexOf(k); return i > 0 ? args[i + 1] : null; };
  const texto = fs.readFileSync(narr, 'utf8');
  const priv = texto.replace(/<!--\/?privado-->\n?/g, '');
  const repo = texto.replace(/<!--privado-->[\s\S]*?<!--\/privado-->\n?/g, '> Cifras financieras: solo en la copia privada entregada al dueño.\n');
  const tab = '\n\n' + tablas() + '\n';
  if (flag('--privado')) fs.writeFileSync(flag('--privado'), priv + tab);
  if (flag('--repo')) fs.writeFileSync(flag('--repo'), repo + tab);
  if (!flag('--privado') && !flag('--repo')) process.stdout.write(repo + tab);
}
if (require.main === module) main();
module.exports = { tablas };
