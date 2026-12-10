'use strict';
/* SAVI Autonomous Engine — núcleo compartido por la CLI (bin/savi.js) y los hooks.
   Fuente única de verdad: .savi/backlog.json (activas) + .savi/archivo.json (cerradas).
   Sin dependencias externas. Escrituras atómicas (tmp + rename). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const BASE = process.env.SAVI_DIR || path.resolve(__dirname);
const REPO = process.env.SAVI_REPO || path.resolve(BASE, '..');
const RUNTIME = path.join(BASE, '.runtime');

const ESTADOS = ['pendiente', 'parcial', 'implementada_sin_pruebas', 'probada', 'pendiente_despliegue',
  'validada_produccion', 'completada', 'duplicada', 'obsoleta', 'reemplazada', 'bloqueada',
  'requiere_aprobacion', 'requiere_seguimiento'];
const TERMINALES = ['completada', 'validada_produccion', 'duplicada', 'obsoleta', 'reemplazada'];
const EJECUTABLES = ['pendiente', 'parcial', 'implementada_sin_pruebas', 'requiere_seguimiento'];
const DEP_OK = ['probada', 'pendiente_despliegue', 'validada_produccion', 'completada'];
const NIVELES = ['A', 'B', 'C'];
const PRIORIDADES = ['P0', 'P1', 'P2', 'P3'];
const IMPACTO = { alto: 0, medio: 1, bajo: 2 };

function ruta(nombre) { return path.join(BASE, nombre); }
function leerJSON(nombre, defecto) {
  let txt;
  try { txt = fs.readFileSync(ruta(nombre), 'utf8'); } catch (e) {
    if (e.code === 'ENOENT' && defecto !== undefined) return defecto;   // solo si NO existe se usa el valor por defecto
    throw new Error('No se pudo leer ' + nombre + ': ' + e.message);
  }
  // Un archivo corrupto NUNCA se trata como vacío: eso haría que la siguiente escritura borre todas las tareas.
  try { return JSON.parse(txt); } catch (e) { throw new Error(nombre + ' está corrupto (' + e.message + '). Repararlo con git antes de seguir.'); }
}
function escribirJSON(nombre, data) {
  const f = ruta(nombre); const tmp = f + '.' + process.pid + '.tmp';
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, f);
}
function ahora() { return new Date().toISOString(); }

function config() {
  return Object.assign({ rama_estado: 'main', max_continuaciones_por_turno: 6, max_continuaciones_por_sesion: 40,
    ttl_reclamo_horas: 3, max_intentos_tarea: 3, max_checkpoints: 12 }, leerJSON('config.json', {}));
}
function backlog() { return leerJSON('backlog.json', { version: 1, tareas: [] }); }
function archivo() { return leerJSON('archivo.json', { version: 1, tareas: [] }); }
function estado() {
  return Object.assign({ modo: 'activo', reclamos: {}, checkpoints: [], siguiente_accion: null }, leerJSON('estado.json', {}));
}
function guardarEstado(e) { e.actualizado = ahora(); escribirJSON('estado.json', e); }

// ---------- runtime local (no se commitea) ----------
function rt(nombre, defecto) {
  try { return JSON.parse(fs.readFileSync(path.join(RUNTIME, nombre), 'utf8')); } catch (_) { return defecto; }
}
function rtGuardar(nombre, data) {
  fs.mkdirSync(RUNTIME, { recursive: true });
  const f = path.join(RUNTIME, nombre); const tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, f);
}
function rtBorrar(nombre) { try { fs.unlinkSync(path.join(RUNTIME, nombre)); } catch (_) {} }
function sesionActual() { return (rt('sesion.json', {}) || {}).id || process.env.SAVI_SESION || 'desconocida'; }
function logError(donde, err) {
  try { fs.mkdirSync(RUNTIME, { recursive: true });
    fs.appendFileSync(path.join(RUNTIME, 'errores.log'), ahora() + ' ' + donde + ': ' + (err && err.stack || err) + '\n'); } catch (_) {}
}

// ---------- git ----------
function git(args, timeoutMs) {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', timeout: timeoutMs || 4000 });
  return r.status === 0 ? (r.stdout || '').trim() : null;
}
function infoGit() {
  // Sin trim: la primera línea de porcelain puede empezar con espacio (" M ruta") y trim le cortaría un carácter a la ruta.
  const r = spawnSync('git', ['status', '--porcelain'], { cwd: REPO, encoding: 'utf8', timeout: 4000 });
  const status = r.status === 0 ? (r.stdout || '') : '';
  return {
    rama: git(['branch', '--show-current']) || '?',
    head: git(['rev-parse', '--short', 'HEAD']) || '?',
    modificados: status.split('\n').filter(Boolean).map((l) => l.slice(3)).slice(0, 40),
  };
}
// Huella de progreso: cambia si hay commits nuevos, cambios en archivos o cambios en el backlog.
function huella() {
  const h = crypto.createHash('sha1');
  h.update(git(['rev-parse', 'HEAD']) || '');
  h.update(git(['status', '--porcelain']) || '');
  h.update(git(['diff']) || '');
  for (const f of ['backlog.json', 'archivo.json', 'aprendizajes.md']) {
    try { h.update(fs.readFileSync(ruta(f))); } catch (_) {}
  }
  return h.digest('hex');
}

// ---------- reclamos (coordinación entre sesiones) ----------
function reclamoVivo(rec, cfg) {
  if (!rec) return false;
  if (rec.sesion_terminada) return false;
  const edad = Date.now() - Date.parse(rec.latido || rec.desde || 0);
  return edad < cfg.ttl_reclamo_horas * 3600e3;
}
// Reclamos de otras sesiones publicados en la rama de estado (lectura sin red; usa lo último descargado).
function reclamosRemotos(cfg) {
  const out = {};
  const txt = git(['show', 'origin/' + cfg.rama_estado + ':.savi/estado.json']);
  if (!txt) return out;
  try { Object.assign(out, JSON.parse(txt).reclamos || {}); } catch (_) {}
  return out;
}
function reclamosTodos(e, cfg) { return Object.assign({}, reclamosRemotos(cfg), e.reclamos || {}); }

// ---------- selección de la siguiente tarea ----------
function orden(a, b) {
  const p = PRIORIDADES.indexOf(a.prioridad) - PRIORIDADES.indexOf(b.prioridad);
  if (p) return p;
  const i = (IMPACTO[a.impacto] ?? 1) - (IMPACTO[b.impacto] ?? 1);
  if (i) return i;
  return String(a.fecha_origen || '').localeCompare(String(b.fecha_origen || ''));
}
function depsOk(t, mapa) {
  return (t.dependencias || []).every((d) => { const x = mapa.get(d); return !x || DEP_OK.includes(x.estado); });
}
function ejecutables(opts) {
  opts = opts || {};
  const cfg = config(); const bl = backlog(); const ar = archivo(); const e = estado();
  const mapa = new Map(); for (const t of ar.tareas.concat(bl.tareas)) mapa.set(t.id, t);
  const rec = reclamosTodos(e, cfg); const yo = opts.sesion || sesionActual();
  return bl.tareas.filter((t) => t.nivel === 'A' && EJECUTABLES.includes(t.estado) && depsOk(t, mapa)
    && (t.intentos || 0) < cfg.max_intentos_tarea
    && !(reclamoVivo(rec[t.id], cfg) && rec[t.id].sesion !== yo)).sort(orden);
}

// ---------- validación ----------
const OBLIG = ['id', 'proyecto', 'titulo', 'estado', 'nivel', 'prioridad', 'origen', 'criterio_aceptacion', 'actualizado'];
function validarTarea(t, enArchivo) {
  const err = [];
  for (const k of OBLIG) if (t[k] === undefined || t[k] === '') err.push(t.id + ': falta ' + k);
  if (!ESTADOS.includes(t.estado)) err.push(t.id + ': estado inválido ' + t.estado);
  if (!NIVELES.includes(t.nivel)) err.push(t.id + ': nivel inválido ' + t.nivel);
  if (!PRIORIDADES.includes(t.prioridad)) err.push(t.id + ': prioridad inválida ' + t.prioridad);
  if (enArchivo && !TERMINALES.includes(t.estado)) err.push(t.id + ': en archivo con estado no terminal');
  if (!enArchivo && TERMINALES.includes(t.estado)) err.push(t.id + ': terminal en backlog activo (correr savi archivar)');
  if (['completada', 'validada_produccion'].includes(t.estado) && !(t.evidencia || []).length) err.push(t.id + ': cerrada sin evidencia');
  if (['duplicada', 'reemplazada'].includes(t.estado) && !(t.ids_relacionados || []).length) err.push(t.id + ': duplicada/reemplazada sin referencia');
  const txt = JSON.stringify(t);
  if (/(sk-ant-|sb_secret_|APP_USR-\d|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[\w-]{10,}\.eyJ[\w-]{20,}\.[\w-]{20,})/.test(txt)) err.push(t.id + ': posible secreto en el texto');
  return err;
}
function validarTodo() {
  const bl = backlog(); const ar = archivo(); const err = [];
  const ids = new Set();
  for (const [lista, enAr] of [[bl.tareas, false], [ar.tareas, true]]) for (const t of lista) {
    if (ids.has(t.id)) err.push(t.id + ': ID repetido'); ids.add(t.id);
    err.push(...validarTarea(t, enAr));
  }
  for (const t of bl.tareas) for (const d of t.dependencias || []) if (!ids.has(d)) err.push(t.id + ': dependencia inexistente ' + d);
  const e = estado();
  if (!['activo', 'pausado', 'apagado'].includes(e.modo)) err.push('estado.modo inválido');
  return err;
}

function siguienteId() {
  let max = 0;
  for (const t of backlog().tareas.concat(archivo().tareas)) {
    const m = /^SV-(\d+)$/.exec(t.id); if (m) max = Math.max(max, +m[1]);
  }
  return 'SV-' + String(max + 1).padStart(4, '0');
}
function normalizar(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/).filter((w) => w.length > 3).sort().join(' ');
}
function posiblesDuplicados() {
  const ts = backlog().tareas; const out = [];
  const tok = ts.map((t) => new Set(normalizar(t.titulo).split(' ')));
  for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
    const a = tok[i], b = tok[j]; if (!a.size || !b.size) continue;
    let inter = 0; for (const w of a) if (b.has(w)) inter++;
    const jac = inter / (a.size + b.size - inter);
    if (jac >= 0.6) out.push([ts[i].id, ts[j].id, Math.round(jac * 100)]);
  }
  return out;
}

module.exports = { BASE, REPO, ESTADOS, TERMINALES, EJECUTABLES, DEP_OK, NIVELES, PRIORIDADES,
  leerJSON, escribirJSON, ahora, config, backlog, archivo, estado, guardarEstado, rt, rtGuardar, rtBorrar,
  sesionActual, logError, git, infoGit, huella, reclamoVivo, reclamosTodos, ejecutables, validarTarea, validarTodo,
  siguienteId, posiblesDuplicados, orden };
