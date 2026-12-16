#!/usr/bin/env node
'use strict';
/* Pruebas del SAVI Autonomous Engine. Corre en un repo git temporal: no toca el backlog real.
   Uso: node .savi/tests/run.js */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { spawnSync } = require('child_process');

const SRC = path.resolve(__dirname, '..');
let ok = 0, fallas = 0;

function nuevoEntorno() {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'savi-test-'));
  const sh = (c) => spawnSync('bash', ['-c', c], { cwd: repo, encoding: 'utf8' });
  sh('git init -q && git config user.email t@t && git config user.name t && echo a > a.txt && git add . && git commit -qm init');
  const savi = path.join(repo, '.savi');
  fs.mkdirSync(path.join(savi, 'bin'), { recursive: true }); fs.mkdirSync(path.join(savi, 'hooks'));
  for (const f of ['lib.js', 'bin/savi.js', 'hooks/hook.js', 'automatizaciones.js']) fs.copyFileSync(path.join(SRC, f), path.join(savi, f));
  fs.writeFileSync(path.join(savi, 'config.json'), JSON.stringify({ rama_estado: 'no-existe', max_continuaciones_por_turno: 3, max_continuaciones_por_sesion: 5, ttl_reclamo_horas: 3, max_intentos_tarea: 2 }));
  fs.writeFileSync(path.join(savi, 'estado.json'), JSON.stringify({ modo: 'activo', reclamos: {}, checkpoints: [] }));
  fs.writeFileSync(path.join(savi, 'archivo.json'), JSON.stringify({ version: 1, tareas: [] }));
  fs.writeFileSync(path.join(savi, 'aprendizajes.md'), '# Aprendizajes\n');
  const T = (id, extra) => Object.assign({ id, proyecto: 'web', titulo: 'Tarea ' + id, estado: 'pendiente', nivel: 'A', prioridad: 'P1',
    origen: 'test', criterio_aceptacion: 'x', actualizado: '2026-12-10T00:00:00Z', evidencia: [], dependencias: [], fecha_origen: '2026-12-01' }, extra);
  fs.writeFileSync(path.join(savi, 'backlog.json'), JSON.stringify({ version: 1, tareas: [
    T('SV-0001', { prioridad: 'P2' }),
    T('SV-0002', { prioridad: 'P0', titulo: 'Arreglar pagos urgente' }),
    T('SV-0003', { prioridad: 'P0', nivel: 'B', estado: 'requiere_aprobacion', titulo: 'Desplegar pagos' }),
    T('SV-0004', { prioridad: 'P0', dependencias: ['SV-0005'], titulo: 'Depende de otra' }),
    T('SV-0005', { prioridad: 'P1', estado: 'pendiente', titulo: 'Base de la dependencia' }),
    T('SV-0006', { prioridad: 'P1', titulo: 'Revisar fotos del catalogo web' }),
    T('SV-0007', { prioridad: 'P3', titulo: 'Revisar las fotos del catalogo web' }),
  ] }));
  const env = Object.assign({}, process.env, { SAVI_DIR: savi, SAVI_REPO: repo });
  const cli = (...a) => spawnSync('node', [path.join(savi, 'bin/savi.js'), ...a], { cwd: repo, env, encoding: 'utf8' });
  const hook = (ev, input) => spawnSync('node', [path.join(savi, 'hooks/hook.js'), ev], { cwd: repo, env, encoding: 'utf8', input: JSON.stringify(input || {}) });
  const leer = (f) => JSON.parse(fs.readFileSync(path.join(savi, f), 'utf8'));
  const escribir = (f, d) => fs.writeFileSync(path.join(savi, f), JSON.stringify(d));
  return { repo, savi, cli, hook, leer, escribir, sh };
}
function prueba(nombre, fn) {
  try { fn(nuevoEntorno()); ok++; console.log('  ✓ ' + nombre); }
  catch (e) { fallas++; console.log('  ✗ ' + nombre + '\n      ' + (e.message || e)); }
}
const bloquea = (r) => { try { return JSON.parse(r.stdout).decision === 'block'; } catch (_) { return false; } };

console.log('SAVI — pruebas del motor');

prueba('1. Recuperación al iniciar: el hook entrega estado y siguiente tarea', (x) => {
  const r = x.hook('SessionStart', { session_id: 's1', source: 'startup' });
  assert.match(r.stdout, /modo: ACTIVO/); assert.match(r.stdout, /SV-0002/);
  assert.strictEqual(x.leer('estado.json').checkpoints.slice(-1)[0].evento, 'inicio:startup');
});
prueba('2. Selección: prioriza P0 ejecutable, salta nivel B y dependencias sin cumplir', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  const t = JSON.parse(x.cli('siguiente').stdout); assert.strictEqual(t.id, 'SV-0002');
  const ids = x.cli('estado').stdout; assert.ok(!/SV-0003 \[/.test(ids.split('Ejecutables')[1].split('Esperan')[0]), 'nivel B no debe salir como ejecutable');
  assert.ok(!/SV-0004/.test(ids.split('Ejecutables')[1].split('Esperan')[0]), 'dependencia pendiente no debe salir');
});
prueba('3. Dependencia cumplida libera la tarea dependiente', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  x.cli('actualizar', 'SV-0005', '--estado', 'probada', '--evidencia', 'test ok');
  x.cli('actualizar', 'SV-0002', '--estado', 'bloqueada', '--bloqueo', 'falta acceso');
  assert.strictEqual(JSON.parse(x.cli('siguiente').stdout).id, 'SV-0004');
});
prueba('4. Cierre sin evidencia se rechaza; con evidencia se archiva', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  const r = x.cli('actualizar', 'SV-0001', '--estado', 'completada'); assert.notStrictEqual(r.status, 0); assert.match(r.stderr, /sin evidencia/);
  const r2 = x.cli('actualizar', 'SV-0001', '--estado', 'completada', '--evidencia', 'commit abc123');
  assert.strictEqual(r2.status, 0, r2.stderr);
  assert.ok(x.leer('archivo.json').tareas.some((t) => t.id === 'SV-0001'));
  assert.ok(!x.leer('backlog.json').tareas.some((t) => t.id === 'SV-0001'));
});
prueba('5. Duplicados: detecta títulos equivalentes y exige referencia al consolidar', (x) => {
  assert.match(x.cli('duplicados').stdout, /SV-0006\s+SV-0007/);
  const r = x.cli('actualizar', 'SV-0007', '--estado', 'duplicada'); assert.notStrictEqual(r.status, 0);
  const bl = x.leer('backlog.json'); bl.tareas.find((t) => t.id === 'SV-0007').ids_relacionados = ['SV-0006']; x.escribir('backlog.json', bl);
  assert.strictEqual(x.cli('actualizar', 'SV-0007', '--estado', 'duplicada').status, 0);
});
prueba('6. Stop bloquea y propone la siguiente tarea cuando hay trabajo nivel A', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  const r = x.hook('Stop', { session_id: 's1', stop_hook_active: false });
  assert.ok(bloquea(r), 'debía bloquear'); assert.match(JSON.parse(r.stdout).reason, /SV-0002/);
});
prueba('7. Anti-bucle: sin progreso entre continuaciones, deja terminar', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  assert.ok(bloquea(x.hook('Stop', { session_id: 's1', stop_hook_active: false })));
  assert.ok(!bloquea(x.hook('Stop', { session_id: 's1', stop_hook_active: true })), 'sin cambios no debe volver a bloquear');
});
prueba('8. Anti-bucle: con progreso continúa, pero respeta el tope por turno y por sesión', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  let bloqueos = 0;
  for (let i = 0; i < 6; i++) {
    const r = x.hook('Stop', { session_id: 's1', stop_hook_active: i > 0 });
    if (bloquea(r)) bloqueos++;
    x.sh('echo ' + i + ' >> a.txt');   // simula progreso real
  }
  assert.strictEqual(bloqueos, 3, 'tope por turno = 3, hubo ' + bloqueos);
  x.hook('UserPromptSubmit', { session_id: 's1', prompt: 'sigue' });
  let b2 = 0; for (let i = 0; i < 5; i++) { if (bloquea(x.hook('Stop', { session_id: 's1', stop_hook_active: i > 0 }))) b2++; x.sh('echo z' + i + ' >> a.txt'); }
  assert.strictEqual(b2, 2, 'tope por sesión = 5 (3+2), hubo ' + b2);
});
prueba('9. Pausa/detención: "SAVI pausa", "detente" y "esperar" dejan terminar', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  x.hook('UserPromptSubmit', { session_id: 's1', prompt: 'detente por favor' });
  assert.ok(!bloquea(x.hook('Stop', { session_id: 's1' })));
  x.hook('UserPromptSubmit', { session_id: 's1', prompt: 'SAVI pausa' });
  assert.strictEqual(x.leer('estado.json').modo, 'pausado');
  assert.ok(!bloquea(x.hook('Stop', { session_id: 's1' })));
  x.hook('UserPromptSubmit', { session_id: 's1', prompt: 'SAVI reanuda' });
  assert.ok(bloquea(x.hook('Stop', { session_id: 's1' })));
  x.hook('UserPromptSubmit', { session_id: 's1', prompt: 'otra cosa' });
  x.cli('esperar', 'espero a Emir');
  assert.ok(!bloquea(x.hook('Stop', { session_id: 's1' })));
});
prueba('10. Coordinación: tarea reclamada por otra sesión viva no se ofrece ni se puede reclamar', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  assert.strictEqual(x.cli('reclamar', 'SV-0002').status, 0);
  x.hook('SessionStart', { session_id: 's2' });
  assert.notStrictEqual(JSON.parse(x.cli('siguiente').stdout).id, 'SV-0002');
  assert.notStrictEqual(x.cli('reclamar', 'SV-0002').status, 0);
  assert.match(x.cli('estado').stdout, /NO tocar.*SV-0002/);
});
prueba('11. Reclamo abandonado (TTL vencido o sesión terminada) se puede recuperar', (x) => {
  const e = x.leer('estado.json'); e.reclamos = { 'SV-0002': { sesion: 'vieja', desde: '2026-01-01T00:00:00Z', latido: '2026-01-01T00:00:00Z' } }; x.escribir('estado.json', e);
  x.hook('SessionStart', { session_id: 's2' });
  assert.strictEqual(JSON.parse(x.cli('siguiente').stdout).id, 'SV-0002');
  x.cli('reclamar', 'SV-0002');
  x.hook('SessionEnd', { session_id: 's2', reason: 'logout' });
  assert.strictEqual(x.leer('estado.json').reclamos['SV-0002'].sesion_terminada, true);
  x.hook('SessionStart', { session_id: 's3' });
  assert.strictEqual(x.cli('reclamar', 'SV-0002').status, 0);
});
prueba('12. Compactación: PreCompact guarda checkpoint y el inicio "compact" lo recupera', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  x.cli('reclamar', 'SV-0002');
  x.cli('actualizar', 'SV-0002', '--estado', 'parcial', '--siguiente', 'probar el webhook con el mock');
  x.hook('PreCompact', { session_id: 's1', trigger: 'auto' });
  const cp = x.leer('estado.json').checkpoints.slice(-1)[0];
  assert.strictEqual(cp.evento, 'precompact:auto'); assert.strictEqual(cp.tarea, 'SV-0002');
  const r = x.hook('SessionStart', { session_id: 's1', source: 'compact' });
  assert.match(r.stdout, /RECUPERACIÓN TRAS COMPACTACIÓN/); assert.match(r.stdout, /probar el webhook con el mock/);
});
prueba('13. Interrupción: sesión terminada deja checkpoint y persiste el progreso', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  x.cli('actualizar', 'SV-0006', '--estado', 'parcial', '--siguiente', 'falta revisar 20 fotos');
  x.hook('SessionEnd', { session_id: 's1', reason: 'other' });
  const r = x.hook('SessionStart', { session_id: 's9', source: 'startup' });
  assert.match(r.stdout, /falta revisar 20 fotos/);
  assert.ok(x.leer('estado.json').checkpoints.some((c) => c.evento === 'fin:other'));
});
prueba('14. Reintentos: al llegar al máximo la tarea queda bloqueada y sale de la cola', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  x.cli('intento', 'SV-0002', '--fallo', 'timeout'); x.cli('intento', 'SV-0002', '--fallo', 'timeout');
  assert.strictEqual(x.leer('backlog.json').tareas.find((t) => t.id === 'SV-0002').estado, 'bloqueada');
  assert.notStrictEqual(JSON.parse(x.cli('siguiente').stdout).id, 'SV-0002');
});
prueba('15. Sin tareas ejecutables: Stop deja terminar (estado limpio de espera)', (x) => {
  const bl = x.leer('backlog.json'); for (const t of bl.tareas) { t.nivel = 'B'; t.estado = 'requiere_aprobacion'; } x.escribir('backlog.json', bl);
  x.hook('SessionStart', { session_id: 's1' });
  assert.ok(!bloquea(x.hook('Stop', { session_id: 's1' })));
});
prueba('16. Permisos: validación rechaza secretos en el texto y nivel inválido', (x) => {
  const r = x.cli('nueva', '--json', JSON.stringify({ proyecto: 'web', titulo: 'x', nivel: 'A', prioridad: 'P1', origen: 't', criterio_aceptacion: 'y', descripcion: 'token ' + 'sk-' + 'ant-abcdefghijklmnopqrstuv' }));
  assert.notStrictEqual(r.status, 0); assert.match(r.stderr, /secreto/);
  const r2 = x.cli('nueva', '--json', JSON.stringify({ proyecto: 'web', titulo: 'x', nivel: 'Z', prioridad: 'P1', origen: 't', criterio_aceptacion: 'y' }));
  assert.notStrictEqual(r2.status, 0);
});
prueba('17. Modo apagado: los hooks no hacen nada y no rompen', (x) => {
  x.cli('apagar');
  const r = x.hook('SessionStart', { session_id: 's1' }); assert.strictEqual(r.status, 0); assert.strictEqual(r.stdout, '');
  assert.ok(!bloquea(x.hook('Stop', { session_id: 's1' })));
});
prueba('18. Robustez: JSON del backlog corrupto no rompe el hook (falla abierto)', (x) => {
  fs.writeFileSync(path.join(x.savi, 'backlog.json'), '{roto');
  const r = x.hook('Stop', { session_id: 's1' }); assert.strictEqual(r.status, 0); assert.ok(!bloquea(r));
  assert.ok(fs.existsSync(path.join(x.savi, '.runtime', 'errores.log')));
});

prueba('19. Estado de git: la ruta del primer archivo modificado sale completa', (x) => {
  fs.writeFileSync(path.join(x.repo, 'a.txt'), 'uno'); spawnSync('git', ['add', 'a.txt'], { cwd: x.repo }); spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'a'], { cwd: x.repo });
  fs.writeFileSync(path.join(x.repo, 'a.txt'), 'dos');
  const r = x.cli('estado'); assert.ok(/sin commit: a\.txt/.test(r.stdout), r.stdout);
});

prueba('20. Un mensaje largo que solo menciona "Stop hooks" o "pausar" no detiene ni cambia el modo', (x) => {
  x.hook('SessionStart', { session_id: 's1' });
  const largo = 'PROTOCOLO PERMANENTE DE AUTONOMÍA\n' + 'Evalúa SessionStart, Stop hooks y PreCompact. '.repeat(5)
    + '\nMantén un mecanismo sencillo para activar, pausar y desactivar este protocolo. Escribe "SAVI pausa" para pausar.\n'
    + 'No intentes impedir que el usuario detenga el sistema. Detente solo si te lo piden.';
  const r = x.hook('UserPromptSubmit', { session_id: 's1', prompt: largo });
  assert.ok(!/detenerse|PAUSADO|APAGADO/.test(r.stdout), 'falso positivo: ' + r.stdout);
  assert.strictEqual(x.leer('estado.json').modo, 'activo');
  assert.ok(bloquea(x.hook('Stop', { session_id: 's1' })), 'debe poder continuar con el backlog');
  // Una orden real al inicio de un mensaje largo sí detiene.
  x.hook('UserPromptSubmit', { session_id: 's1', prompt: 'Detente ahora.\n' + 'Después vemos lo del catálogo y las fotos. '.repeat(10) });
  assert.ok(!bloquea(x.hook('Stop', { session_id: 's1' })));
  // Y "SAVI pausa" como primera línea de un mensaje largo sí pausa.
  x.hook('UserPromptSubmit', { session_id: 's1', prompt: 'SAVI pausa\n' + 'Motivo: voy a revisar todo con calma mañana en la bodega. '.repeat(6) });
  assert.strictEqual(x.leer('estado.json').modo, 'pausado');
});

prueba('21. Registro de automatizaciones: alta, duplicado, estados con evidencia/motivo y vista generada', (x) => {
  fs.mkdirSync(path.join(x.repo, 'docs'), { recursive: true });
  const base = { titulo: 'Detectar piezas vendidas que siguen publicadas', area: 'inventario', problema: 'p', propuesta: 'q', impacto: 'alto', complejidad: 'baja', nivel: 'A' };
  let r = x.cli('auto', 'nueva', '--json', JSON.stringify(base)); assert.strictEqual(r.status, 0, r.stderr); assert.ok(/AU-001/.test(r.stdout));
  r = x.cli('auto', 'nueva', '--json', JSON.stringify(Object.assign({}, base, { titulo: 'Detectar piezas vendidas que siguen publicadas en la web' })));
  assert.notStrictEqual(r.status, 0, 'debía rechazar duplicado'); assert.ok(/duplicada/.test(r.stderr));
  r = x.cli('auto', 'nueva', '--json', JSON.stringify(Object.assign({}, base, { titulo: 'Otra cosa distinta', horas_mes: 5 })));
  assert.notStrictEqual(r.status, 0, 'horas sin supuesto debía rechazarse');
  r = x.cli('auto', 'estado', 'AU-001', '--a', 'activa'); assert.notStrictEqual(r.status, 0, 'activa sin evidencia');
  assert.strictEqual(x.leer('automatizaciones.json').items[0].estado, 'oportunidad_detectada', 'no debe cambiar si se rechaza');
  r = x.cli('auto', 'estado', 'AU-001', '--a', 'descartada'); assert.notStrictEqual(r.status, 0, 'descartada sin motivo');
  r = x.cli('auto', 'estado', 'AU-001', '--a', 'activa', '--evidencia', 'tarea programada creada, commit abc'); assert.notStrictEqual(r.status, 0, 'activa sin ejecución real debía rechazarse');
  r = x.cli('auto', 'estado', 'AU-001', '--a', 'activa', '--evidencia', 'ejecución exitosa 16-12 20:47, commit abc'); assert.strictEqual(r.status, 0, r.stderr);
  const a = x.leer('automatizaciones.json').items[0]; assert.strictEqual(a.historial.length, 2);
  r = x.cli('auto', 'render'); assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(/AU-001/.test(fs.readFileSync(path.join(x.repo, 'docs', 'AUTOMATIZACIONES.md'), 'utf8')));
  assert.strictEqual(x.cli('auto', 'validar').status, 0);
});

console.log('\n' + ok + ' pruebas OK, ' + fallas + ' fallidas');
process.exitCode = fallas ? 1 : 0;
