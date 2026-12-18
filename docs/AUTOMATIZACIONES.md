# Registro de automatizaciones (SAVI)

> Vista generada desde `.savi/automatizaciones.json` con `node .savi/bin/savi.js auto render`. No editar a mano.

Prioridad = impacto ÷ complejidad (mayor primero). Horas/mes son estimaciones con su supuesto; "no medido" si no hay base.

Oportunidad detectada: 7 · En investigación: 0 · En desarrollo: 1 · En pruebas: 1 · Implementada: 0 · Activa: 0 · En optimización: 0 · Bloqueada: 1 · Descartada: 1

## Oportunidad detectada (7)

| ID | Automatización | Área | Impacto | Complejidad | Horas/mes | Nivel | Tarea | Siguiente paso |
|---|---|---|---|---|---|---|---|---|
| AU-001 | Vigía de integridad: piezas activas sin stock y vendidas aún publicadas | inventario | alto | baja | no medido | A | SV-0171 | Incluir en .savi/vigia.md (hecho) y correr en cada revisión. |
| AU-006 | Asignar estante a piezas desmontadas | bodega | medio | baja | no medido | A | SV-0202 | Agregar captura de estante al flujo de etiqueta. |
| AU-002 | Conciliación de ventas y vehículos con lotes de finanzas | finanzas | alto | media | no medido | A | SV-0099 | Agregar la consulta de propuesta de lote. |
| AU-004 | Cola de trabajo de fotos para la estación fotográfica | catalogo | alto | media | no medido | A | SV-0165 | Definir la lista junto con el procedimiento de SV-0314. |
| AU-005 | Captura de número OEM desde foto de la etiqueta de la pieza | catalogo | medio | media | no medido | A | SV-0165 | Probar con 10 fotos reales de etiquetas. |
| AU-008 | Seguimiento de leads sin respuesta por canal | ventas | alto | alta | no medido | B | SV-0121 | Depende de acceso a las bandejas. |
| AU-009 | Cotización en PDF con datos de transferencia | ventas | medio | media | no medido | B | SV-0199 | Diseñar plantilla. |

## En desarrollo (1)

| ID | Automatización | Área | Impacto | Complejidad | Horas/mes | Nivel | Tarea | Siguiente paso |
|---|---|---|---|---|---|---|---|---|
| AU-007 | Propuestas de precio en planilla anclada al original nuevo en Chile | precios | alto | media | no medido | B | SV-0304 | Entregar planillas de los 7 vehículos. |

## En pruebas (1)

| ID | Automatización | Área | Impacto | Complejidad | Horas/mes | Nivel | Tarea | Siguiente paso |
|---|---|---|---|---|---|---|---|---|
| AU-003 | Etiquetas por vehículo con código de barras y QR | operacion | alto | baja | no medido | A | SV-0313 | Probar con la impresora térmica cuando llegue. |

## Bloqueada (1)

| ID | Automatización | Área | Impacto | Complejidad | Horas/mes | Nivel | Tarea | Siguiente paso |
|---|---|---|---|---|---|---|---|---|
| AU-010 | Revisión programada del motor SAVI (vigía de solo lectura) | savi | medio | baja | no medido | A | — | Revisar la primera ejecución (list_sessions / push). Solo con una ejecución exitosa pasa a activa. |

## Descartada (1)

| ID | Automatización | Área | Impacto | Complejidad | Horas/mes | Nivel | Tarea | Siguiente paso |
|---|---|---|---|---|---|---|---|---|
| AU-011 | Precio de mercado automático por cron | precios | medio | media | no medido | B | SV-0029 | — |

