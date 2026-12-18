'use strict';
/* Registro de automatizaciones de SAVI (módulo de mejora continua).
   Fuente única: .savi/automatizaciones.json. Vista generada: docs/AUTOMATIZACIONES.md (no editar a mano).
   Uso: node .savi/bin/savi.js auto <listar|nueva|estado|render|validar> ...
     auto listar [--estado E]
     auto nueva --json '{...}'                 (ID AU-### automático)
     auto estado <AU-###> --a <estado> [--nota TXT] [--evidencia TXT] [--tarea SV-####]
     auto render | auto validar
   Reglas: 'activa' e 'implementada' exigen evidencia; 'descartada' y 'bloqueada' exigen nota con el motivo.
   Las cifras de ahorro son estimaciones y deben decir su supuesto; si no se midió, null y "no medido". */
const fs = require('fs');
const path = require('path');
const L = require('./lib');

const ESTADOS = ['oportunidad_detectada', 'en_investigacion', 'en_desarrollo', 'en_pruebas', 'implementada',
  'activa', 'en_optimizacion', 'bloqueada', 'descartada'];
const NOMBRE = { oportunidad_detectada: 'Oportunidad detectada', en_investigacion: 'En investigación', en_desarrollo: 'En desarrollo',
  en_pruebas: 'En pruebas', implementada: 'Implementada', activa: 'Activa', en_optimizacion: 'En optimización',
  bloqueada: 'Bloqueada', descartada: 'Descartada' };
const NIVEL3 = { alto: 3, medio: 2, bajo: 1 };
const COMPLEJ = { baja: 1, media: 2, alta: 3 };
const OBLIG = ['id', 'titulo', 'area', 'problema', 'propuesta', 'estado', 'impacto', 'complejidad', 'nivel'];

function leer() { return L.leerJSON('automatizaciones.json', { version: 1, items: [] }); }
function guardar(r) { r.actualizado = L.ahora(); L.escribirJSON('automatizaciones.json', r); }
function norm(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
function puntaje(a) { return (NIVEL3[a.impacto] || 1) / (COMPLEJ[a.complejidad] || 2); }

const EJECUTO = /ejecuci[oó]n (real|exitosa)|corri[oó] (bien|ok)/i;
function validar(a) {
  const e = [];
  for (const k of OBLIG) if (a[k] === undefined || a[k] === null || a[k] === '') e.push(a.id + ': falta ' + k);
  if (a.estado && !ESTADOS.includes(a.estado)) e.push(a.id + ': estado inválido ' + a.estado);
  if (a.impacto && !NIVEL3[a.impacto]) e.push(a.id + ': impacto debe ser alto|medio|bajo');
  if (a.complejidad && !COMPLEJ[a.complejidad]) e.push(a.id + ': complejidad debe ser baja|media|alta');
  if (a.nivel && !['A', 'B', 'C'].includes(a.nivel)) e.push(a.id + ': nivel debe ser A|B|C');
  if (['activa', 'implementada', 'en_optimizacion'].includes(a.estado) && !(a.evidencia || []).length) e.push(a.id + ': ' + a.estado + ' exige evidencia');
  // 'activa' exige evidencia de una ejecución real exitosa, no solo de que se creó o programó (error del 16-12: AU-010).
  if (a.estado === 'activa' && !(a.evidencia || []).some((x) => EJECUTO.test(x))) e.push(a.id + ': activa exige evidencia de una ejecución real ("ejecución exitosa ...")');
  if (a.horas_mes != null && (typeof a.horas_mes !== 'number' || !a.supuesto_horas)) e.push(a.id + ': horas_mes debe ser número y llevar supuesto_horas');
  return e;
}

function parecida(items, titulo) {
  const t = new Set(norm(titulo).split(' ').filter((w) => w.length > 3));
  for (const a of items) {
    const u = new Set(norm(a.titulo).split(' ').filter((w) => w.length > 3));
    const inter = [...t].filter((w) => u.has(w)).length;
    if (t.size && inter / Math.min(t.size, u.size || 1) >= 0.75) return a;
  }
  return null;
}

function render() {
  const r = leer();
  const out = ['# Registro de automatizaciones (SAVI)', '',
    '> Vista generada desde `.savi/automatizaciones.json` con `node .savi/bin/savi.js auto render`. No editar a mano.', '',
    'Prioridad = impacto ÷ complejidad (mayor primero). Horas/mes son estimaciones con su supuesto; "no medido" si no hay base.', ''];
  const cuenta = ESTADOS.map((s) => NOMBRE[s] + ': ' + r.items.filter((a) => a.estado === s).length).join(' · ');
  out.push(cuenta, '');
  for (const s of ESTADOS) {
    const g = r.items.filter((a) => a.estado === s).sort((a, b) => puntaje(b) - puntaje(a));
    if (!g.length) continue;
    out.push('## ' + NOMBRE[s] + ' (' + g.length + ')', '', '| ID | Automatización | Área | Impacto | Complejidad | Horas/mes | Nivel | Tarea | Siguiente paso |', '|---|---|---|---|---|---|---|---|---|');
    for (const a of g) out.push('| ' + [a.id, a.titulo, a.area, a.impacto, a.complejidad, a.horas_mes == null ? 'no medido' : a.horas_mes + ' (est.)',
      a.nivel, a.tarea || '—', a.siguiente || '—'].map((x) => String(x).replace(/\|/g, '/').replace(/\n/g, ' ')).join(' | ') + ' |');
    out.push('');
  }
  fs.writeFileSync(path.join(L.REPO, 'docs', 'AUTOMATIZACIONES.md'), out.join('\n') + '\n');
}

function cli(pos, fl) {
  const sub = pos[0];
  const r = leer();
  switch (sub) {
    case undefined: case 'listar': {
      const g = r.items.filter((a) => !fl.estado || a.estado === fl.estado).sort((a, b) => puntaje(b) - puntaje(a));
      for (const a of g) console.log([a.id, a.estado, a.impacto + '/' + a.complejidad, a.titulo].join('  '));
      if (!g.length) console.log('Sin automatizaciones' + (fl.estado ? ' en ' + fl.estado : ''));
      break;
    }
    case 'nueva': {
      const a = JSON.parse(fl.json || fs.readFileSync(0, 'utf8'));
      const dup = parecida(r.items, a.titulo);
      if (dup && !fl.forzar) throw new Error('Parece duplicada de ' + dup.id + ' (' + dup.titulo + '). Usa --forzar si no lo es.');
      const n = r.items.reduce((m, x) => Math.max(m, +String(x.id).slice(3) || 0), 0) + 1;
      a.id = a.id || 'AU-' + String(n).padStart(3, '0');
      a.estado = a.estado || 'oportunidad_detectada';
      a.evidencia = a.evidencia || []; a.fecha = a.fecha || L.ahora().slice(0, 10);
      a.historial = [{ fecha: L.ahora(), estado: a.estado, nota: 'registrada' }];
      const err = validar(a); if (err.length) throw new Error('Rechazada: ' + err.join('; '));
      r.items.push(a); guardar(r); console.log('Creada ' + a.id); break;
    }
    case 'estado': {
      const a = r.items.find((x) => x.id === pos[1]); if (!a) throw new Error('No existe ' + pos[1]);
      const nuevo = fl.a; if (!ESTADOS.includes(nuevo)) throw new Error('Estado inválido. Usa: ' + ESTADOS.join(', '));
      if (['descartada', 'bloqueada'].includes(nuevo) && !fl.nota) throw new Error(nuevo + ' exige --nota con el motivo');
      if (fl.evidencia) a.evidencia = (a.evidencia || []).concat([L.ahora().slice(0, 10) + ' ' + fl.evidencia]);
      if (fl.tarea) a.tarea = fl.tarea;
      if (fl.siguiente) a.siguiente = fl.siguiente;
      const prev = a.estado; a.estado = nuevo;
      const err = validar(a); if (err.length) { a.estado = prev; throw new Error('Rechazado: ' + err.join('; ')); }
      a.historial = (a.historial || []).concat([{ fecha: L.ahora(), estado: nuevo, nota: fl.nota || '' }]);
      guardar(r); console.log(a.id + ': ' + prev + ' → ' + nuevo); break;
    }
    case 'render': render(); console.log('docs/AUTOMATIZACIONES.md regenerado'); break;
    case 'validar': {
      const err = r.items.flatMap(validar);
      const ids = r.items.map((a) => a.id); ids.forEach((id, i) => { if (ids.indexOf(id) !== i) err.push('ID repetido ' + id); });
      if (err.length) { console.log(err.join('\n')); process.exitCode = 1; } else console.log('OK: ' + r.items.length + ' automatizaciones válidas');
      break;
    }
    default: throw new Error('Subcomando auto desconocido: ' + sub);
  }
}

module.exports = { cli, render, validar, ESTADOS };
