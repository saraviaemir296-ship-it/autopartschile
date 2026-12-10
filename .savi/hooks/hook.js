#!/usr/bin/env node
'use strict';
/* Hooks del SAVI Autonomous Engine (basados en eventos, nunca en horarios).
   Uso desde .claude/settings.json:  node .savi/hooks/hook.js <SessionStart|UserPromptSubmit|Stop|PreCompact|SessionEnd>
   Regla de oro: un hook nunca rompe la sesión. Ante cualquier error, sale con 0 y no bloquea (falla abierto). */
const L = require('../lib');
const { resumen, checkpoint } = require('../bin/savi');

function leerEntrada() {
  try { return JSON.parse(require('fs').readFileSync(0, 'utf8') || '{}'); } catch (_) { return {}; }
}

const PALABRAS_ALTO = /(^|\b)(det[eé]nte|detente|para(r)? (todo|ya|aqu[ií])|no sigas|no contin[uú]es|alto ah[ií]|stop|pausa(r)?)(\b|$)/i;
// En mensajes largos (instrucciones, protocolos) las palabras sueltas "Stop hooks", "pausar" o "detenga"
// no son órdenes: solo cuenta la primera línea y la orden debe ir al comienzo. Ver prueba 20.
const ALTO_AL_INICIO = /^(det[eé]nte|detente|para(r)? (todo|ya|aqu[ií])|no sigas|no contin[uú]es|alto|stop|pausa)\b/i;
const LARGO_ORDEN = 200;
function orden(p) {
  const s = String(p || "").trim();
  if (s.length <= LARGO_ORDEN) return { texto: s, corto: true };
  const primera = (s.split(/\r?\n/).find((l) => l.trim()) || "").trim().slice(0, LARGO_ORDEN);
  return { texto: primera, corto: false };
}

function sessionStart(inp) {
  const id = inp.session_id || 'desconocida';
  L.rtGuardar('sesion.json', { id, desde: L.ahora(), fuente: inp.source || null });
  L.rtGuardar('turno-' + id + '.json', { cadena: 0, total: (L.rt('turno-' + id + '.json', {}) || {}).total || 0 });
  checkpoint('inicio:' + (inp.source || 'startup'), null, id);
  process.stdout.write(resumen({ compactado: inp.source === 'compact' }) + '\n');
}

function userPrompt(inp) {
  const id = inp.session_id || L.sesionActual();
  const p = String(inp.prompt || '');
  const t = L.rt('turno-' + id + '.json', { cadena: 0, total: 0 });
  t.cadena = 0; t.cortado = false; t.detener = false; t.huella = null;
  L.rtBorrar('espera-' + id + '.json');
  let aviso = '';
  const o = orden(p);
  if (/\bSAVI\s+(pausa|pausar)\b/i.test(o.texto)) { const e = L.estado(); e.modo = 'pausado'; L.guardarEstado(e); aviso = 'SAVI: modo PAUSADO (no continuará solo hasta "SAVI reanuda").'; }
  else if (/\bSAVI\s+(reanuda|reanudar|activa|activar)\b/i.test(o.texto)) { const e = L.estado(); e.modo = 'activo'; L.guardarEstado(e); aviso = 'SAVI: modo ACTIVO.'; }
  else if (/\bSAVI\s+(apaga|apagar|desactiva|desactivar)\b/i.test(o.texto)) { const e = L.estado(); e.modo = 'apagado'; L.guardarEstado(e); aviso = 'SAVI: modo APAGADO (hooks mudos hasta "SAVI activa").'; }
  else if (o.corto ? PALABRAS_ALTO.test(o.texto) : ALTO_AL_INICIO.test(o.texto)) { t.detener = true; aviso = 'SAVI: el usuario pidió detenerse; este turno no continuará con el backlog.'; }
  L.rtGuardar('turno-' + id + '.json', t);
  if (aviso) process.stdout.write(aviso + '\n');
}

function stop(inp) {
  const id = inp.session_id || L.sesionActual();
  const cfg = L.config(); const e = L.estado();
  if (e.modo !== 'activo') return;                          // pausado o apagado: deja terminar
  const t = L.rt('turno-' + id + '.json', { cadena: 0, total: 0 });
  if (t.detener) return;                                     // el usuario pidió parar
  if (L.rt('espera-' + id + '.json', null)) return;          // Claude declaró que espera al usuario
  if (!inp.stop_hook_active) { t.cadena = 0; t.cortado = false; }   // parada natural: empieza cadena nueva
  if (t.cortado) return;                                     // ya se cortó esta cadena (otro hook puede seguir bloqueando)
  if (t.cadena >= cfg.max_continuaciones_por_turno) { registrar(t, id, 'tope_turno'); return; }
  if ((t.total || 0) >= cfg.max_continuaciones_por_sesion) { registrar(t, id, 'tope_sesion'); return; }
  const h = L.huella();
  if (inp.stop_hook_active && t.huella && t.huella === h) {  // se le pidió continuar y no cambió nada
    registrar(t, id, 'sin_progreso'); return;
  }
  const ej = L.ejecutables({ sesion: id });
  if (!ej.length) return;                                    // nada autorizado y ejecutable: estado limpio de espera
  const sig = ej[0];
  t.cadena += 1; t.total = (t.total || 0) + 1; t.huella = h;
  L.rtGuardar('turno-' + id + '.json', t);
  const razon = 'SAVI (continuación ' + t.cadena + '/' + cfg.max_continuaciones_por_turno + '): queda trabajo autorizado de nivel A. '
    + 'Siguiente: ' + sig.id + ' [' + sig.prioridad + '] ' + sig.titulo + (sig.siguiente_accion ? ' — ' + sig.siguiente_accion : '') + '. '
    + 'Reclámala (node .savi/bin/savi.js reclamar ' + sig.id + '), ejecútala, pruébala y registra evidencia. '
    + 'Si no puedes avanzar sin Emir, márcala requiere_aprobacion o bloqueada con el motivo; si fallas, usa "savi intento". '
    + 'Si terminaste el turno con una pregunta para Emir, sigue con tareas independientes y repite la pregunta al final. '
    + 'Si el usuario pidió parar o esperas su respuesta para TODO, ejecuta: node .savi/bin/savi.js esperar "motivo" y termina.';
  process.stdout.write(JSON.stringify({ decision: 'block', reason: razon }));
}

function registrar(t, id, motivo) {
  t.ultimo_corte = motivo; t.cortado = true; t.huella = null;
  L.rtGuardar('turno-' + id + '.json', t);
  try { require('fs').appendFileSync(require('path').join(L.BASE, '.runtime', 'cortes.log'), L.ahora() + ' ' + id + ' ' + motivo + '\n'); } catch (_) {}
}

function preCompact(inp) {
  checkpoint('precompact:' + (inp.trigger || 'auto'), null, inp.session_id);
}

function sessionEnd(inp) {
  const id = inp.session_id || L.sesionActual();
  checkpoint('fin:' + (inp.reason || 'other'), null, id);
  const e = L.estado();
  for (const r of Object.values(e.reclamos || {})) if (r.sesion === id) { r.sesion_terminada = true; r.latido = L.ahora(); }
  L.guardarEstado(e);
  L.rtBorrar('espera-' + id + '.json');
}

const evento = process.argv[2];
try {
  const e0 = L.estado();
  if (e0.modo === 'apagado' && !['UserPromptSubmit'].includes(evento)) process.exit(0);
  const inp = leerEntrada();
  ({ SessionStart: sessionStart, UserPromptSubmit: userPrompt, Stop: stop, PreCompact: preCompact, SessionEnd: sessionEnd }[evento] || (() => {}))(inp);
} catch (err) {
  L.logError('hook ' + evento, err);
}
process.exitCode = 0;
