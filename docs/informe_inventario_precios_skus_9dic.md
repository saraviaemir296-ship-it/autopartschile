# Informe P0 — Inventario, precios y SKUs (9-dic-2026)

Trabajo ejecutado sobre la rama `claude/autopartschile-ai-team-64yelo`. Sin escrituras a la base. Sin despliegue a producción.
Fuente de inventario y precio autorizada: tabla `products` de Supabase.

## 1. Inventario y disponibilidad (P0)

**Hallazgo principal, honesto: la base de datos está sana.** La desincronización no estaba en la base, sino en el HTML fijo.

| Métrica | Valor |
|---|---|
| Productos auditados (total) | 1.823 |
| Activos | 1.020 |
| Borrados (deleted_at) | 258 |
| Vendibles (regla del sitio) | 1.015 |
| Activos marcados "vendida" | 0 |
| Activos "reservada" | 0 |
| Activos "no disponible" | 1 |
| Con stock y a la vez "vendida" | 0 |
| Stock negativo | 0 |
| Activos sin precio | 0 |
| SKU duplicados | 0 |
| Slugs duplicados | 0 |
| Huérfanos (sin vehículo) | 0 |

- **Productos vendidos que seguían "disponibles": 0 en la base.** El riesgo de "vender algo ya vendido" no venía de la base. Venía de las páginas fijas de vehículo, que mostraban tarjetas y precios escritos a mano. Eso ya lo neutraliza la capa de precio/stock en vivo (`apc-vivo.js` + chequeo del checkout): el cliente ve y paga lo de la base, y las piezas vendidas se ocultan.
- Excepción única: 1 producto activo con `part_status = no_disponible`. Registrada para que Emir decida (¿se reactiva o se oculta?). No la toqué sin su confirmación.
- 7 OEM aparecen en más de un producto activo: es normal (la misma pieza de dos autos). No es error; no se tocó.

**Causa raíz de la desincronización:** las páginas `repuestos-*.html` nacieron con precios y tarjetas fijas (hardcode), no conectadas a la base. Cuando una pieza se vendía o cambiaba de precio en la base, la página seguía igual.

**Mecanismo permanente (ya implementado):** las páginas leen precio y stock en vivo desde la base; las funciones (`repuesto/vehiculo/modelo/marca`) aplican la regla de vendible y ya no cachean respuestas armadas con datos vacíos. La base es la única fuente de verdad en el momento de mostrar.

## 2. Precios (P0) — auditado, NO modificado

Conflicto marcado y respetado: Emir dijo **"no modifiques precio, yo hago todo"**. No se escribió ningún precio en la base.

| Métrica | Valor |
|---|---|
| Precios en HTML comparados con la base | 431 |
| Precio igual | 326 |
| Precio distinto | 105 |
| Suma de las diferencias (valor absoluto) | $1.510.550 |
| Casos donde la base pide MÁS que el HTML | 48 |
| Casos donde la base pide MENOS que el HTML | 57 |

Ejemplos (HTML → base): módulo ABS SX4 $52.990 → $99.990; flujómetro SX4 $18.990 → $44.990; múltiple admisión SX4 $64.990 → $79.990.

**Impacto real para el cliente: cero**, porque la página ya muestra y cobra el precio de la base (no el del HTML). La diferencia solo existe en el HTML crudo. **Qué decide Emir:** revisar el CSV y confirmar cuál precio es el correcto en los 105 casos (si el "bueno" era el del HTML, ese cambio lo hace él en la base).
CSV: `scratchpad/precios_paginas_vs_base.csv` (y `html_prices.json`).

**Validación automática a futuro:** la capa en vivo garantiza que el precio mostrado = precio de la base. No hace falta sincronizar el HTML; de hecho conviene que el HTML deje de llevar precios (ver backlog: migrar páginas fijas a `/vehiculo`).

## 3. Productos inexistentes y catálogo (P0)

| Métrica | Valor |
|---|---|
| Referencias `data-sku` en páginas fijas (antes) | 237 |
| `data-sku` que no existían en la base | 68 (67 del Dzire 2013 "DZ13-*" + 1 "SWGLX-003") |
| Enlaces `/repuesto/<slug>` revisados | 251 |
| Slugs que no existían en la base | 0 |
| Huérfanos / enlaces rotos a ficha | 0 |

**Ejecutado:**
- Quitadas las 67 tarjetas fantasma del Dzire 2013 y la 1 del Swift GLX. Ahora **toda** referencia `data-sku`/slug del sitio existe en la base (verificado: 0 inexistentes).
- JSON-LD de las páginas de vehículo ya no declara productos sin oferta (corrección previa del 9-dic).
- El Dzire 2013 queda con 2 piezas reales. **Decisión de Emir:** la base no tiene un desarme real de Dzire 2013 (solo ~12 piezas Swift/Dzire de otros años). O se cargan los SKUs reales de ese auto, o se redirige la página. No inventé piezas ni compatibilidades.

**Mecanismo permanente (ya implementado):** `scripts/guardian/skus.js` cruza cada `data-sku` y slug de las páginas fijas contra la base y falla si alguno no existe. Conectado al guardián horario (`.github/workflows/guardian.yml`). Así no vuelve a publicarse un SKU inventado.

## 4. Auditoría preventiva (P1) — detectado, no corregido aún

| Métrica | Valor | Nota |
|---|---|---|
| Activos sin foto | 744 | Baja conversión. Requiere fotos (Emir/equipo). |
| Activos sin número OEM | 593 | Baja hallazgo por buscador. |
| "Disponibles pero no publicados" (no activos, con stock y precio) | 324 | **Publicar es decisión de Emir** (puede haber piezas dudosas o incompletas). No se activó ninguna. |
| Margen negativo | No medido | Falta columna de costo fiable. |
| Ubicación física | No medido | Dato no presente en la base. |

## 5. Pruebas ejecutadas

- Páginas Dzire 2013 y Swift GLX tras quitar tarjetas: sin error JS, sin desborde horizontal, cards reales con precio de la base.
- `scripts/guardian/skus.js`: 0 referencias inexistentes (exit 0).
- Cruce completo HTML↔base repetido tras los cambios: 0 SKU fantasma.

## 6. Riesgos / pendientes (requieren a Emir)

1. Precios: confirmar los 105 casos del CSV (los corrige él en la base si aplica).
2. Dzire 2013: cargar SKUs reales o redirigir.
3. 324 piezas "disponibles pero no publicadas": decidir cuáles publicar.
4. 1 producto activo "no_disponible": reactivar u ocultar.
5. 744 sin foto / 593 sin OEM: plan de fotos y numeración.
6. Despliegue a producción de estas correcciones de HTML: **pendiente de tu aprobación.**
