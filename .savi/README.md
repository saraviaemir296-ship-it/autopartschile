# SAVI Autonomous Engine

Infraestructura de continuidad para que cualquier sesión de Claude Code recupere el trabajo pendiente de Desarmaduría Saravia y avance dentro de los límites autorizados.

Funciona **por eventos, no por horarios**: no usa cron, recordatorios ni tareas programadas.

| Archivo | Para qué sirve |
|---|---|
| `backlog.json` | Fuente única de verdad: tareas activas. |
| `archivo.json` | Tareas cerradas (completadas, duplicadas, obsoletas), con evidencia. |
| `estado.json` | Modo (activo, pausado o apagado), reclamos por sesión, checkpoints y siguiente acción. |
| `aprendizajes.md` | Aprendizajes verificados y reutilizables. |
| `config.json` | Topes anti-bucle, TTL de reclamos y rama donde vive el estado compartido. |
| `lib.js`, `bin/savi.js` | Núcleo y CLI. |
| `hooks/hook.js` | Hooks: SessionStart, UserPromptSubmit, Stop, PreCompact y SessionEnd. |
| `tests/run.js` | 18 pruebas del motor, que corren en un repo temporal. |
| `.runtime/` | Contadores locales de la sesión. No se commitea. |

Procedimiento completo: `.claude/skills/savi-engine/SKILL.md`. Reglas: `CLAUDE.md`.

## Encender, pausar y apagar
- En el chat: **"SAVI pausa"**, **"SAVI reanuda"** o **"SAVI apaga"**. Lo detecta el hook UserPromptSubmit.
- Por CLI: `node .savi/bin/savi.js pausar | reanudar | apagar`.
- Para un solo turno: escribir "detente" o "para" deja terminar ese turno sin continuar con el backlog.
- Para quitar el motor del todo: borrar el bloque `hooks` de `.claude/settings.json`, o revertir el commit.

## Mecanismos disponibles (verificado el 2026-12-10, Claude Code 2.1.341, sesión en la nube)
| Mecanismo | Estado | Uso |
|---|---|---|
| CLAUDE.md del proyecto | Disponible (no existía; creado) | Reglas permanentes. |
| Skills de proyecto (`.claude/skills`) | Disponible | `savi-engine`. |
| Hook SessionStart (startup/resume/clear/compact) | Disponible | Inyecta el estado y recupera tras compactar. |
| Hook UserPromptSubmit | Disponible | Pausa, reanuda o detiene por mensaje y reinicia contadores. |
| Hook Stop (`stop_hook_active`) | Disponible | Continúa si hay tareas de nivel A. Topes: 6 por turno, 40 por sesión y corte si no hay progreso. |
| Hook PreCompact | Disponible | Guarda un checkpoint. |
| Hook SessionEnd | Disponible | Checkpoint y libera reclamos. |
| PostCompact | No se usa | SessionStart(compact) cumple esa función. |
| Auto Memory / MEMORY.md | No detectado en este entorno | Reemplazado por `aprendizajes.md` en git. |
| Ejecución programada | Excluida por diseño | — |

## Límites honestos
- **Los hooks se cargan al iniciar la sesión.** La sesión que instaló el motor no los ejecuta; por eso se probaron con `tests/run.js`.
- **Las sesiones en la nube clonan `main`.** Mientras el motor no esté en `main` (requiere la aprobación de Emir), solo se activa en sesiones abiertas desde `claude/autopartschile-ai-team-64yelo`.
- **El contenedor es efímero.** El estado compartido (backlog y reclamos) persiste solo vía commit y push a la rama indicada en `config.json` (`rama_estado`). Las sesiones ven los reclamos ajenos con lo último descargado de esa rama: es coordinación eventual, no un candado en tiempo real.
- **El repositorio es público mientras no se privatice.** El backlog describe las tareas sin datos de clientes, sin secretos y sin el detalle explotable de las vulnerabilidades. La evidencia sensible va en informes privados fuera del repo.
