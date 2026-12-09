# Cierre de P0, causa raíz y arquitectura — 9 dic 2026

Ejecutado en la rama `claude/autopartschile-ai-team-64yelo`. **Nada desplegado a producción.** Los cambios que tocan producción esperan tu aprobación (ver §6).

---

## 1. Validación de los P0 (lo que SÍ se pudo verificar y cómo)

Este sitio es HTML estático servido por Netlify. **No existe build/lint/typecheck** en el sentido clásico (no hay `package.json` ni framework); no te voy a decir que pasó algo que no existe. La validación real son: chequeo de sintaxis de JS, los guardianes (node) y pruebas de navegador.

| Chequeo | Resultado | Evidencia |
|---|---|---|
| Sintaxis JS de todo lo tocado | OK | `node --check` en apc-vivo.js, skus.js, rules.js, repuesto.js, sin-cache-si-falla.js |
| Guardián estático (secretos, modelos IA, migraciones destructivas) | **OK (0 roto)** | `rules.js` → código salida 0, 298 archivos revisados |
| Integridad referencial (SKU/slug publicados existen en la base) | **OK (0 inexistentes)** | `skus.js` → código salida 0; 169 data-sku + 251 slugs, todos existen |
| Cero referencias a SKUs inexistentes | **Confirmado** | tras quitar las 68 tarjetas fantasma, 0 referencias huérfanas |
| Páginas Dzire y Swift GLX | vivo-ok, sin overflow, sin errores JS, precios reales | pruebas de navegador (iPhone 13) antes de la compactación |

### Checkout: ¿valida precio y disponibilidad en el servidor? **SÍ.**
`supabase/functions/webpay-create-transaction/index.ts` reconsulta a la base `price_sale`, `stock` e `is_active` al crear la transacción (líneas 112-133). Rechaza producto inactivo/no encontrado (124), sin stock (127) y usa **el precio de la base, no el del navegador** (129). El cliente **no puede** inyectar un precio viejo ni comprar algo inactivo. El carrito en localStorage es solo comodidad; la verdad la pone el servidor al pagar.

### Que dos clientes no compren la misma pieza única a la vez
- **Webpay: seguro.** La baja de stock usa la función `try_decrement_product_stock`: `UPDATE ... WHERE stock >= qty` + chequeo de filas afectadas (atómico a nivel de fila en Postgres). Si dos pagos de la misma pieza única entran juntos, el primero baja 1→0, el segundo no afecta ninguna fila y recibe `false` → la orden queda marcada para revisión. **No hay doble venta silenciosa.**
- **MercadoPago: tenía un hueco (CORREGIDO en la rama, sin desplegar).** `mp-webhook` hacía *leer-stock* y luego *bajar-stock* en dos consultas separadas (no atómico) con `decrement_product_stock` (que baja sin condición, con piso en 0). Dos webhooks concurrentes podían leer ambos stock=1 antes de que cualquiera escribiera → **doble cobro sin que el sistema lo marcara.** Lo cambié para usar el mismo primitivo atómico que Webpay (`try_decrement_product_stock`): ahora el segundo pago recibe `false` y la orden se marca "Pagada sin stock" para que decidas devolución/reemplazo. **Requiere desplegar la función `mp-webhook` (tu aprobación, §6).**

### Lo que NO se puede cerrar sin producción (honesto)
- Caché "no-store si falla la base" (`lib/sin-cache-si-falla.js`): probado en modo falla local (da `no-store` y borra el header de CDN), pero su efecto real solo se confirma en el sitio vivo.
- Que las alertas lleguen efectivamente al responsable (semáforo/Telegram): requiere una corrida real con credenciales en producción.
- Guardián horario: su job vive en `.github/workflows/guardian.yml` (cron) + `live.js`; se valida observando una corrida real tras el deploy.

**Por eso los P0 NO están cerrados todavía:** como pediste, se cierran recién al validar en producción, después de tu aprobación.

---

## 2. Causa raíz del HTML antiguo (por qué había info vieja/inventada)

Investigado leyendo el repo:

1. **Las 44 páginas `repuestos-*.html` no se generan desde la base por ningún proceso versionado.** El único generador en `scripts/` es `generate_vehiculos.py`, y solo arma las tarjetas de *Vehículos en Desarme* y **las imprime para copiar-pegar a mano** (pasos 4-5 de su cabecera). Para las páginas de repuestos por vehículo **no hay generador**: nada versionado las escribe (confirmado: `skus.js` solo las lee, `modelo.js` las sirve dinámico).
2. Por eso esas páginas fueron hechas **a mano o con scripts de un solo uso** (están en el scratchpad, no en el repo). SKU, precio, lista de piezas y datos estructurados (JSON-LD) quedaron **"horneados" en el HTML** al momento de escribirlos, y se desactualizan solos cuando la base cambia (ventas, cambios de precio, piezas nuevas).
3. La capa de precio/stock en vivo (`apc-vivo.js`) parcha precio y stock al cargar la página desde la base → **tapa el desfase de precio/stock**, pero **no puede** crear ni borrar tarjetas enteras. Por eso los productos fantasma (los 67 del Dzire, 1 del Swift GLX) quedaron visibles hasta quitarlos a mano.
4. **La publicación es manual** (copiar-pegar), sin paso de regeneración que reconcilie las páginas contra la base.
5. `netlify.toml` tiene `publish = "."` → **todo el repo se sirve como archivos públicos** (incluido `docs/`). Esto explica por qué el guardián vigila identificadores de modelo en `.md`: es contenido realmente público. (Riesgo aparte en §5.)

**Diagnóstico de una línea:** el desfase no estaba en la base (la base está sana); estaba en páginas estáticas horneadas a mano sin un proceso que las regenere desde la base.

---

## 3. Arquitectura propuesta (fuente de verdad = base, sin sacrificar SEO ni rendimiento)

Dos caminos reales, con su costo:

- **(A) Generación estática desde la base (recomendado).** Un script versionado lee la base y **regenera** cada `repuestos-*.html` (tarjetas + JSON-LD) de forma determinista, corriendo antes de cada deploy / en un cron. Mantiene SEO (HTML real, rápido, indexable) y **mata el desfase en el origen**. `apc-vivo.js` queda solo como última capa de frescura de precio/stock. `skus.js` queda como guardián invariante.
- **(B) Render 100% en el cliente.** La página trae solo un armazón y el JS pide el catálogo del vehículo a la base y dibuja las tarjetas. Cero desfase, pero **peor SEO** (Google ejecuta JS pero indexa peor un catálogo así) y un parpadeo/latencia. Malo para un sitio que vive del buscador.

**Recomendación: (A).** Es el arreglo estructural correcto. Decisión tuya (§6) antes de que yo construya el generador, porque cambia cómo se publica el sitio.

---

## 4. Guardián y documento de otra sesión (tu Sección 9) — RESUELTO

- **Qué pasaba:** `docs/equipo-ia/revision_seguimiento_9dic.md` nombraba un identificador de modelo de IA. La regla 2 de `rules.js` (`/\.(md|html|txt)$/` + patrón de modelo) lo marca y **sale con código 1 → el CI fallaba.**
- **¿Falso positivo?** No. La regla hace exactamente lo que debe. Y como `publish = "."`, ese `.md` **se sirve público**, así que la regla **protege contenido público real**, no solo higiene del repo.
- **¿Credenciales/datos sensibles?** No, solo el nombre del modelo.
- **¿Inspecciona fuera de su alcance?** No: revisa todo el repo versionado, que es su alcance correcto.
- **Arreglo:** redacté el identificador a genérico ("el modelo de IA") **conservando todo el hallazgo de auditoría** (el costo del cron). No borré auditoría, no desactivé ni debilité el guardián. CI ahora en verde (298 archivos OK).

---

## 5. Riesgo pendiente detectado (no resuelto, lo dejo registrado)

**`publish = "."` expone todo el repo como archivos públicos.** Cualquiera con la URL puede bajar `docs/` (planificación interna), código fuente de scripts, etc. No es una fuga de credenciales (el guardián ya corta eso), pero sí expone documentos internos. **Recomendación:** mover `docs/` y fuentes fuera del directorio publicado, o bloquearlos por `netlify.toml`/redirect. Requiere decisión y prueba; no lo toco sin tu OK porque podría afectar rutas existentes.

---

## 6. Despliegue y rollback — qué necesita tu aprobación

**(a) Cambios de HTML P0 (quitar 68 tarjetas fantasma + CI desbloqueado + informes).** Rama lista.
- Deploy: `git fetch origin main && git merge-base --is-ancestor origin/main HEAD && git push origin HEAD:main` (Netlify publica solo).
- Verificación post-deploy: home 200, páginas Dzire/Swift GLX 200 y sin tarjetas fantasma, guardián horario corre en verde.
- Rollback: `git revert <sha> && git push origin HEAD:main` (vuelve el estado anterior; Netlify re-publica). Reversible en minutos.

**(b) Función `mp-webhook` endurecida (baja de stock atómica en MercadoPago).** Código en la rama.
- Deploy: `supabase functions deploy mp-webhook` (o vía la herramienta de deploy, con tu aprobación).
- Rollback: re-desplegar la versión anterior desde git (el cambio es un solo bloque, reversible).
- Riesgo de no hacerlo: doble cobro silencioso de una pieza única cuando dos personas pagan por MercadoPago casi al mismo tiempo. Baja frecuencia, pero plata y reputación reales.

**(c) Arquitectura (A) — generador de páginas desde la base.** Aún no construido; espera tu decisión (§3).

---

## 7. Lo que sigue (seguro, sin deploy, continúo igual)
- Revisión comercial de precios completa (105 diferencias de precio entre el HTML antiguo y la base, recalculadas con datos frescos el 09-12; la cifra de 89 que se dio antes venía de un CSV viejo y era incorrecta. El detalle se entrega fuera del repo).
- Auditoría y clasificación de los 324 repuestos disponibles sin publicar + valor comercial.
- Estas dos no requieren deploy; las entrego en el próximo informe.
