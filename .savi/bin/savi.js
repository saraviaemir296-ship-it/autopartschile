#!/usr/bin/env node
'use strict';
/* CLI del SAVI Autonomous Engine. Uso: node .savi/bin/savi.js <comando> [...]
   Comandos:
     estado                      resumen operativo (lo mismo que ve el hook de inicio)
     siguiente                   siguiente tarea ejecutable (nivel A, dependencias listas, sin reclamo ajeno)
     reclamar <ID> | liberar <ID> | latido
     actualizar <ID> [--estado E] [--evidencia TXT] [--siguiente TXT] [--bloqueo TXT] [--resultado TXT]
                     [--prioridad P] [--nivel N] [--verificado si|no]
     nueva --json '{...}'        agrega tarea (ID SV-#### automático si no trae id)
     intento <ID> --fallo TXT    registra un intento fallido; al llegar al máximo queda bloqueada
     archivar                    mueve tareas terminales (con evidencia) a archivo.json
     checkpoint [--evento E] [--nota TXT]
     aprendizaje "texto" [--tarea ID]
     esperar "motivo"            permite terminar este turno sin continuar (p. ej. espera respuesta de Emir)
     pausar | reanudar | apagar  modo del motor (persistente)
     validar | duplicados | render
     auto <listar|nueva|estado|render|validar>   registro de automatizaciones (ver .savi/automatizaciones.js) */
const fs = require('fs');
const path = require('path');
const L = require('../lib');

function args(argv) {
  const pos = []; const fl = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) { const k = argv[i].slice(2); const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; fl[k] = v; }
    else pos.push(argv[i]);
  }
  return { pos, fl };
}
function buscar(bl, id) {
  const t = bl.tareas.find((x) => x.id === id);
  if (!t) throw new Error('No existe la tarea activa ' + id);
  return t;
}
function guardarBacklog(bl) { bl.actualizado = L.ahora(); L.escribirJSON('backlog.json', bl); }

function resumen(opts) {
  opts = opts || {};
  const cfg = L.config(); const bl = L.backlog(); const e = L.estado(); const g = L.infoGit();
  const yo = L.sesionActual();
  const cuenta = {}; for (const t of bl.tareas) cuenta[t.estado] = (cuenta[t.estado] || 0) + 1;
  const ej = L.ejecutables();
  const aprob = bl.tareas.filter((t) => t.estado === 'requiere_aprobacion').sort(L.orden);
  const bloq = bl.tareas.filter((t) => t.estado === 'bloqueada');
  const rec = L.reclamosTodos(e, cfg);
  const ajenos = Object.entries(rec).filter(([, r]) => L.reclamoVivo(r, cfg) && r.sesion !== yo);
  const mios = Object.entries(e.reclamos || {}).filter(([, r]) => r.sesion === yo);
  const ult = (e.checkpoints || []).slice(-1)[0];
  const L_ = [];
  L_.push('SAVI Autonomous Engine — modo: ' + e.modo.toUpperCase() + (e.modo !== 'activo' ? ' (no continúa solo; "SAVI reanuda" para activar)' : ''));
  if (opts.compactado) L_.push('>> RECUPERACIÓN TRAS COMPACTACIÓN: retoma desde el último punto verificable (abajo). Revisa git antes de rehacer nada.');
  L_.push('Git: rama ' + g.rama + ' @ ' + g.head + (g.modificados.length ? ' · ' + g.modificados.length + ' archivo(s) sin commit: ' + g.modificados.slice(0, 6).join(', ') : ' · árbol limpio'));
  L_.push('Backlog activo: ' + bl.tareas.length + ' · ' + Object.entries(cuenta).map(([k, v]) => k + ' ' + v).join(', '));
  if (e.siguiente_accion) L_.push('Siguiente acción registrada: [' + (e.siguiente_accion.tarea || '-') + '] ' + e.siguiente_accion.texto + ' (' + (e.siguiente_accion.cuando || '').slice(0, 16) + ')');
  if (ult) L_.push('Último checkpoint: ' + ult.evento + ' ' + (ult.cuando || '').slice(0, 16) + ' sesión ' + String(ult.sesion).slice(-8) + (ult.tarea ? ' tarea ' + ult.tarea : '') + (ult.nota ? ' — ' + ult.nota : ''));
  if (mios.length) L_.push('Reclamadas por esta sesión: ' + mios.map(([id]) => id).join(', '));
  if (ajenos.length) L_.push('NO tocar (reclamadas por otra sesión viva): ' + ajenos.map(([id, r]) => id + '@' + String(r.sesion).slice(-8)).join(', '));
  L_.push('Ejecutables ahora (nivel A, top 5):');
  for (const t of ej.slice(0, 5)) L_.push('  ' + t.id + ' [' + t.prioridad + '] ' + t.titulo + (t.siguiente_accion ? ' → ' + t.siguiente_accion : ''));
  if (!ej.length) L_.push('  (ninguna)');
  if (aprob.length) {
    L_.push('Esperan decisión de Emir: ' + aprob.length + ' (top 3: ' + aprob.slice(0, 3).map((t) => t.id + ' ' + t.titulo).join(' | ') + ')');
  }
  if (bloq.length) L_.push('Bloqueadas: ' + bloq.length + ' (' + bloq.slice(0, 4).map((t) => t.id).join(', ') + ')');
  try {
    const ap = fs.readFileSync(path.join(L.BASE, 'aprendizajes.md'), 'utf8').split('\n').filter((l) => /^- \d{4}-/.test(l)).slice(-3);
    if (ap.length) { L_.push('Aprendizajes recientes:'); for (const a of ap) L_.push('  ' + a.slice(0, 220)); }
  } catch (_) {}
  L_.push('Protocolo: CLAUDE.md + skill savi-engine. CLI: node .savi/bin/savi.js (siguiente | reclamar ID | actualizar ID ... | checkpoint | aprendizaje).');
  return L_.join('\n');
}

function checkpoint(evento, nota, sesion) {
  const cfg = L.config(); const e = L.estado(); const g = L.infoGit();
  const yo = sesion || L.sesionActual();
  const tarea = Object.entries(e.reclamos || {}).filter(([, r]) => r.sesion === yo).map(([id]) => id)[0] || null;
  e.checkpoints = (e.checkpoints || []).concat([{ cuando: L.ahora(), evento, sesion: yo, rama: g.rama, head: g.head,
    modificados: g.modificados.slice(0, 20), tarea, nota: nota || (e.siguiente_accion && e.siguiente_accion.texto) || null }]).slice(-cfg.max_checkpoints);
  L.guardarEstado(e);
}

function render() {
  const bl = L.backlog(); const ar = L.archivo();
  const esc = (s) => String(s == null ? '' : s).replace(/\|/g, '/').replace(/\n/g, ' ');
  const out = ['# Backlog maestro (vista generada)', '',
    '> Generado desde `.savi/backlog.json` con `node .savi/bin/savi.js render`. **No editar a mano**: la fuente única es el JSON.',
    '> Actualizado: ' + (bl.actualizado || L.ahora()).slice(0, 16).replace('T', ' ') + ' UTC · activas ' + bl.tareas.length + ' · archivadas ' + ar.tareas.length, '',
    'Niveles: **A** Claude ejecuta solo · **B** se prepara y espera aprobación de Emir · **C** prohibido autónomo.', ''];
  for (const p of L.PRIORIDADES) {
    const ts = bl.tareas.filter((t) => t.prioridad === p).sort(L.orden);
    if (!ts.length) continue;
    out.push('## ' + p, '', '| ID | Proyecto | Tarea | Estado | Nivel | Siguiente acción | Bloqueo |', '|---|---|---|---|---|---|---|');
    for (const t of ts) out.push('| ' + [t.id, t.proyecto, esc(t.titulo), t.estado, t.nivel, esc(t.siguiente_accion), esc(t.bloqueos)].join(' | ') + ' |');
    out.push('');
  }
  out.push('## Archivadas (últimas 30)', '', '| ID | Tarea | Estado | Evidencia |', '|---|---|---|---|');
  for (const t of ar.tareas.slice(-30).reverse()) out.push('| ' + [t.id, esc(t.titulo), t.estado, esc((t.evidencia || [])[0])].join(' | ') + ' |');
  fs.writeFileSync(path.join(L.REPO, 'docs', 'BACKLOG_MAESTRO.md'), out.join('\n') + '\n');
}

function main() {
  const { pos, fl } = args(process.argv.slice(2));
  const cmd = pos[0];
  const yo = L.sesionActual();
  switch (cmd) {
    case undefined: case 'estado': console.log(resumen()); break;
    case 'siguiente': { const t = L.ejecutables()[0]; console.log(t ? JSON.stringify(t, null, 2) : 'Sin tareas ejecutables de nivel A.'); break; }
    case 'reclamar': {
      const id = pos[1]; const bl = L.backlog(); buscar(bl, id); const cfg = L.config(); const e = L.estado();
      const r = L.reclamosTodos(e, cfg)[id];
      if (L.reclamoVivo(r, cfg) && r.sesion !== yo && !fl.forzar) throw new Error(id + ' está reclamada por otra sesión viva (' + r.sesion + '). Usa otra tarea.');
      e.reclamos = e.reclamos || {}; e.reclamos[id] = { sesion: yo, desde: L.ahora(), latido: L.ahora(), rama: L.infoGit().rama };
      L.guardarEstado(e); console.log('Reclamada ' + id + ' por ' + yo); break;
    }
    case 'liberar': { const e = L.estado(); delete (e.reclamos || {})[pos[1]]; L.guardarEstado(e); console.log('Liberada ' + pos[1]); break; }
    case 'latido': { const e = L.estado(); for (const r of Object.values(e.reclamos || {})) if (r.sesion === yo) r.latido = L.ahora(); L.guardarEstado(e); break; }
    case 'actualizar': {
      const id = pos[1]; const bl = L.backlog(); const t = buscar(bl, id);
      if (fl.estado) { if (!L.ESTADOS.includes(fl.estado)) throw new Error('Estado inválido: ' + fl.estado); t.estado = fl.estado; }
      if (fl.evidencia) t.evidencia = (t.evidencia || []).concat([L.ahora().slice(0, 10) + ' ' + fl.evidencia]);
      if (fl.siguiente) t.siguiente_accion = fl.siguiente;
      if (fl.bloqueo !== undefined) t.bloqueos = fl.bloqueo === true ? '' : fl.bloqueo;
      if (fl.resultado) t.resultado = fl.resultado;
      if (fl.prioridad) t.prioridad = fl.prioridad;
      if (fl.nivel) t.nivel = fl.nivel;
      if (fl.verificado) t.verificado = fl.verificado === 'si';
      t.actualizado = L.ahora();
      const err = L.validarTarea(t, false).filter((x) => !/terminal en backlog/.test(x));
      if (err.length) throw new Error('Rechazado: ' + err.join('; '));
      guardarBacklog(bl);
      const e = L.estado(); e.siguiente_accion = { tarea: id, texto: t.siguiente_accion || ('estado ' + t.estado), cuando: L.ahora(), sesion: yo };
      if (L.TERMINALES.includes(t.estado) || ['bloqueada', 'requiere_aprobacion'].includes(t.estado)) delete (e.reclamos || {})[id];
      L.guardarEstado(e);
      if (L.TERMINALES.includes(t.estado)) { archivar(); console.log(id + ' cerrada y archivada (' + t.estado + ')'); }
      else console.log(id + ' actualizada: ' + t.estado);
      break;
    }
    case 'nueva': {
      const t = JSON.parse(fl.json || fs.readFileSync(0, 'utf8'));
      const bl = L.backlog();
      t.id = t.id || L.siguienteId();
      if (bl.tareas.some((x) => x.id === t.id) || L.archivo().tareas.some((x) => x.id === t.id)) throw new Error('ID ya existe: ' + t.id);
      t.estado = t.estado || 'pendiente'; t.actualizado = L.ahora(); t.evidencia = t.evidencia || []; t.dependencias = t.dependencias || [];
      t.intentos = t.intentos || 0; t.sesion_original = t.sesion_original || yo; t.fecha_origen = t.fecha_origen || L.ahora().slice(0, 10);
      const err = L.validarTarea(t, false); if (err.length) throw new Error('Rechazado: ' + err.join('; '));
      bl.tareas.push(t); guardarBacklog(bl); console.log('Creada ' + t.id); break;
    }
    case 'intento': {
      const id = pos[1]; const bl = L.backlog(); const t = buscar(bl, id); const cfg = L.config();
      t.intentos = (t.intentos || 0) + 1; t.evidencia = (t.evidencia || []).concat([L.ahora().slice(0, 10) + ' intento fallido: ' + (fl.fallo || 'sin detalle')]);
      if (t.intentos >= cfg.max_intentos_tarea) { t.estado = 'bloqueada'; t.bloqueos = 'Falló ' + t.intentos + ' veces: ' + (fl.fallo || '') + ' — revisar causa raíz antes de reintentar'; }
      t.actualizado = L.ahora(); guardarBacklog(bl);
      if (t.estado === 'bloqueada') { const e = L.estado(); delete (e.reclamos || {})[id]; L.guardarEstado(e); }
      console.log(id + ': intentos ' + t.intentos + (t.estado === 'bloqueada' ? ' → BLOQUEADA' : '')); break;
    }
    case 'archivar': console.log('Archivadas: ' + archivar()); break;
    case 'checkpoint': checkpoint(fl.evento || 'manual', fl.nota); console.log('Checkpoint guardado'); break;
    case 'aprendizaje': {
      if (!pos.slice(1).join(' ').trim()) { console.error('Uso: savi aprendizaje "texto" [--tarea ID]'); process.exitCode = 1; break; }
      const linea = '- ' + L.ahora().slice(0, 10) + (fl.tarea ? ' [' + fl.tarea + ']' : '') + ' ' + pos.slice(1).join(' ').replace(/\n/g, ' ');
      fs.appendFileSync(path.join(L.BASE, 'aprendizajes.md'), linea + '\n'); console.log('Aprendizaje registrado'); break;
    }
    case 'esperar': L.rtGuardar('espera-' + yo + '.json', { motivo: pos.slice(1).join(' ') || 'espera', cuando: L.ahora() }); console.log('Este turno puede terminar sin continuar.'); break;
    case 'pausar': case 'reanudar': case 'apagar': {
      const e = L.estado(); e.modo = { pausar: 'pausado', reanudar: 'activo', apagar: 'apagado' }[cmd]; L.guardarEstado(e); console.log('Modo: ' + e.modo); break;
    }
    case 'validar': { const err = L.validarTodo(); if (err.length) { console.log(err.join('\n')); process.exitCode = 1; } else console.log('OK: backlog, archivo y estado válidos'); break; }
    case 'duplicados': for (const d of L.posiblesDuplicados()) console.log(d.join('  ')); break;
    case 'render': render(); console.log('docs/BACKLOG_MAESTRO.md regenerado'); break;
    case 'auto': require('../automatizaciones').cli(pos.slice(1), fl); break;
    default: throw new Error('Comando desconocido: ' + cmd);
  }
}

function archivar() {
  const bl = L.backlog(); const ar = L.archivo(); let n = 0;
  const quedan = [];
  for (const t of bl.tareas) {
    if (L.TERMINALES.includes(t.estado) && !L.validarTarea(t, true).length) { t.archivada = L.ahora(); ar.tareas.push(t); n++; }
    else quedan.push(t);
  }
  if (n) { bl.tareas = quedan; guardarBacklog(bl); ar.actualizado = L.ahora(); L.escribirJSON('archivo.json', ar); }
  return n;
}

module.exports = { resumen, checkpoint, render, archivar };
if (require.main === module) {
  try { main(); } catch (e) { console.error('SAVI: ' + e.message); process.exitCode = 1; }
}
