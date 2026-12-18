# Vigía SAVI — revisión de solo lectura

Lista de chequeo que corre cada revisión del motor (manual o programada). **Solo SELECT.** Cada señal alimenta una automatización del registro (`node .savi/bin/savi.js auto listar`).

## Reglas que no cambian
- Nunca escribir, inferir ni proponer en la base precios (`price_sale`, `precio_sugerido`, metadatos de precio). Las propuestas de precio viven solo en planillas para Emir: precio = repuesto original nuevo en Chile menos un margen que él fija.
- Nunca publicar, despublicar, cambiar stock, enviar mensajes a clientes ni gastar dinero. Eso es nivel B o C (ver `CLAUDE.md`).
- No copiar a archivos del repo nombres, teléfonos, RUT, emails ni patentes. El informe con detalle va fuera del repo; aquí y en el backlog solo cifras.
- Si una consulta falla o no hay acceso a la base, se anota "no medido". No se inventan cifras.

## Señales (proyecto Supabase zlyforhywunqhitrdreo)
| Señal | Consulta (resumen) | Automatización |
|---|---|---|
| Activas sin stock | `products` con `is_active` y `stock <= 0` | AU-001 |
| Vendidas aún activas | `part_status = 'vendida'` y `is_active` | AU-001 |
| Disponibles sin foto | disponibles con `images` vacío (`jsonb_array_length`) | AU-004 |
| Disponibles sin precio | disponibles con `price_sale` nulo o 0 (solo contar) | AU-007 |
| Disponibles sin OEM | disponibles con `oem_number` vacío | AU-005 |
| Desmontadas sin estante | `part_status = 'desmontada'` con `ubicacion_fisica` vacía | AU-006 |
| Ventas del mes sin lote | `finance.transactions` del mes con `lot_id` nulo | AU-002 |
| Vehículos en desarme sin lote | `vehiculos.estado = 'en_desarme'` sin fila en `finance.lots` | AU-002 |
| Lotes sin vehículo | `finance.lots` con `vehiculo_id` nulo | AU-002 |
| Jobs de precio | `cron.job` 24, 27, 38 deben seguir `active = false` | AU-011 |

"Disponibles" = `part_status` distinto de `vendida` y `no_disponible`, y `stock > 0`.

## Informe ejecutivo diario (SV-0317) — solo Desarmaduría (entidad DES)
Responde las 9 preguntas de Emir con cifras reales; lo que no está registrado se escribe "no medido".
Grúas Saravia (GRU) no entra en este informe: va aparte y nunca se mezcla.

**Las cifras financieras van SOLO en el informe final al dueño. Nunca se escriben en commits, en el backlog, en `docs/` ni en el registro de automatizaciones** (el repositorio puede ser público).

Consulta (solo lectura): `.savi/informe_ejecutivo.sql`. Cómo leerla:
- Libro de doble partida: los ingresos están en negativo; la consulta ya los da vuelta.
- "Ventas menos gastos" **no es utilidad**: no hay costo de lo vendido registrado (cuenta cogs vacía). La utilidad real por auto es vendido − costo de compra, y solo cuando el auto ya se terminó de vender.
- "Capital en autos comprados" es inventario valorizado al costo, **no plata disponible**.
- "Gastos registrados" son los anotados en la caja, no necesariamente todos los reales.

Formato del informe (máximo 12 líneas):
1. ¿Cuánto vendimos? hoy / semana / mes y N.º de ventas.
2. ¿Cuánto ganamos realmente? "no medido" mientras no haya costo de lo vendido; dar ventas − gastos registrados con esa advertencia.
3. ¿Dónde perdimos dinero? autos con 0% recuperado y más de 21 días; ventas sin auto asignado.
4. ¿Qué clientes recuperamos? solo ventas confirmadas atribuidas a un seguimiento; si no hay registro, "no medido".
5. ¿Qué problemas resolvimos? / 6. ¿Qué procesos automatizamos? / 7. ¿Cuánto trabajo manual eliminamos? → desde el backlog y el registro de automatizaciones (solo con evidencia; horas = "no medido" si no se midieron).
8. ¿Qué oportunidades descubrimos? señales nuevas de esta revisión.
9. ¿Qué decisiones debo tomar? top 3 de `requiere_aprobacion`.

## Salida
1. Comparar con la última medición registrada (evidencia de cada AU). Si una cifra empeora, anotarlo; si una señal nueva aparece, crear la AU con `auto nueva` (revisa duplicados sola).
2. `auto render`, commit y push a la rama de trabajo.
3. Informe corto para Emir: qué cambió, qué necesita su decisión, nada más.

## Línea base (16-12-2026)
activas sin stock 5 · disponibles sin foto 1223 · sin precio 155 · sin OEM 893 · desmontadas sin estante 286 · ventas de diciembre sin lote 8 · vehículos en desarme sin lote 17 · lotes sin vehículo 2 · jobs de precio inactivos (24, 27, 38).
