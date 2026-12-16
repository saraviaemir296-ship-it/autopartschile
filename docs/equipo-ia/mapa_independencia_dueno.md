# Mapa de independencia del dueño (SV-0318)

Para cada cosa que hoy pasa por Emir: quién debería hacerla y con qué herramienta **que ya existe**. Las horas no están medidas: no se inventan. Mover una tarea a una persona es decisión de Emir. Aquí solo va la propuesta.

Responsables posibles: **Software** (corre solo), **Agente IA** (prepara y Emir o el equipo aprueban), **Secretaria**, **Trabajador**, **Solo Emir**.

| Tarea | Hoy | Propuesto | Herramienta que ya existe | Qué falta para soltarla |
|---|---|---|---|---|
| Responder consultas de clientes (WhatsApp, Marketplace, Messenger) | Emir | Secretaria con respuestas preparadas por el agente; Emir solo en precio y negociación | skill `atencion-a-clientes`, `seguimiento-leads`, `/admin/whatsapp.html`, `/admin/responder.js` | Persona asignada; bot de WhatsApp sin activar (faltan credenciales de Meta) |
| Seguimiento de cotizaciones sin cierre | Emir (cuando se acuerda) | Agente arma la lista diaria; Secretaria envía lo aprobado | función `seguimiento-leads`, skill `seguimiento-leads-ventas` | Regla aprobada de cuándo y qué mensaje enviar |
| Anotar ventas y gastos en la caja | Emir (bot de Telegram) | Trabajador anota la venta en "Hoy" → Emir aprueba con un toque | finance-bot, `/admin/hoy.html` (Anotar venta) | Que los gastos también se anoten el mismo día (hoy hay pocos registrados) |
| Saber cuánto se vendió y dónde se pierde plata | Emir pregunta | Software: informe diario automático | `.savi/informe_ejecutivo.sql` + vigía programada | Conector Supabase en la tarea programada (lo agrega Emir) |
| Comprar autos para desarme | Emir | **Solo Emir** (decide y paga); el agente entrega datos: qué piezas se venden, cuánto se recuperó por auto | lista de espera "Avísame", informe diario (recuperación por auto) | Costo de compra anotado en cada lote |
| Ingreso del auto (ficha, fotos, códigos) | Emir | Trabajador con el tablero de ingreso; el despiece se arma solo | `/admin/ingreso.html`, `ingreso-auto.html`, despiece exhaustivo | Aplicar la migración del despiece (SV-0316) |
| Desmontar, limpiar, fotografiar, etiquetar, guardar en el estante | Mezcla | Trabajador | procedimiento `procedimiento_estacion_foto_etiqueta.md`, `etiquetas.html`, estante por QR | Equipo de la estación (SV-0312) |
| Leer el N.º de parte desde la foto | Emir o Claude | Agente (lectura de foto) y el trabajador confirma en la pieza | función `catalogador-vision` | Nada técnico; usarla en el flujo de fotos |
| Fijar precios | Emir | **Solo Emir**; el agente prepara la propuesta (nuevo original −20%) | planilla de precios, `/admin/precio-nuevo.html` | — (es decisión del dueño) |
| Publicar en la web, Mercado Libre y Facebook | Emir | Software publica lo que Emir aprobó en lote | `meli-publish`, `/admin/grupos-cola.html`, `/admin/mercadolibre.html` | Aprobación por lote en vez de pieza por pieza |
| Despachos (Starken) | Emir | Trabajador o Secretaria | skill `despacho-starken` | Persona asignada |
| Confirmar pagos recibidos | Emir | Software para Webpay (se confirma solo); transferencias: **solo Emir** revisa su banco | `webpay-confirm`, `webpay-reconcile` | — |
| Pedir reseña de Google después de la venta | Nadie | Secretaria con mensaje aprobado | SV-0142 (mensaje posventa) | Aprobación del mensaje (nivel B) |
| Revisar que el sistema no tenga problemas | Emir / Claude cuando se pide | Software: vigía diaria y semáforo por Telegram | vigía programada, función `semaforo` | Conector Supabase en la vigía |

## Lo que tiene que seguir siendo de Emir
Comprar autos, fijar precios, aprobar publicaciones, confirmar transferencias en su banco, gastar plata, decidir condiciones comerciales y aprobar mensajes nuevos a clientes.

## Siguiente paso concreto
1. Emir decide quién toma la atención de clientes y los despachos (Secretaria o trabajador). Es lo que más tiempo le saca en el día, aunque no está medido.
2. Se mide una semana: cuántos chats responde Emir y cuántos el equipo (desde la bandeja de WhatsApp). Sin esa medición, "horas ahorradas" queda en no medido.
