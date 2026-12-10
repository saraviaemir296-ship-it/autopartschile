# Backlog maestro (vista generada)

> Generado desde `.savi/backlog.json` con `node .savi/bin/savi.js render`. **No editar a mano**: la fuente única es el JSON.
> Actualizado: 2026-12-10 12:35 UTC · activas 206 · archivadas 84

Niveles: **A** Claude ejecuta solo · **B** se prepara y espera aprobación de Emir · **C** prohibido autónomo.

## P0

| ID | Proyecto | Tarea | Estado | Nivel | Siguiente acción | Bloqueo |
|---|---|---|---|---|---|---|
| SV-0127 | inventario | Confirmar ventas de caja con piezas que siguen publicadas (#1107 y otras) | requiere_aprobacion | B | Presentarle a Emir la lista para que conteste sí o no por número y proponerle ocultar #1107 mientras tanto. | Respuesta de Emir. |
| SV-0059 | inventario | Ocultar de la web y Meta las 22 piezas dudosas hasta que Emir confirme | parcial | B | Ocultar las 9 o que Emir confirme cada una con sí o no. |  |
| SV-0070 | mercadolibre | Reparar publicaciones de Mercado Libre en revisión (30) y compatibilidades | requiere_aprobacion | B | Emir decide: (1) desplegar meli-publish v24; (2) piloto de 5 (#283, #295, #292, #170, #282): cargar en el editor de ML solo las versiones que confirme con la foto de la etiqueta y el donante (SV inspección); (3) Audi A4, Alto 800 y Cerato Koup: usar la opción de ML para indicar que el vehículo no está en el catálogo; (4) quitar las compatibilidades que no corresponden en las activas (tarea aparte). | Cambiar publicaciones en vivo y desplegar la función es nivel B. Varias piezas siguen montadas (SV-0012) y las ventas de caja pueden no estar reflejadas (SV-0127). |
| SV-0099 | pagos | Conciliar pedidos web, pagos y caja (Webpay + Mercado Pago) | bloqueada | A | Emir: revisar en el portal Transbank los cobros del 2-3 sep y en Mercado Pago los 9 pedidos con pieza (D2); entregar export de caja para cruzar caja↔web↔inventario. | Lo que falta necesita a Emir: portal Transbank (cobros 2-3 sep), panel Mercado Pago (D2) y export o acceso a la caja, que no está en este proyecto. |
| SV-0126 | web | Transformación integral del sitio: auditoría verificada, arreglos P0/P1 en rama, informe y backlog | pendiente_despliegue | B | Validar y hacer merge a main de lo autorizado; para lo demás, presentar las decisiones a Emir. |  |
| SV-0128 | infra | Cuota de Supabase excedida: el proyecto se restringe el 28-dic | requiere_seguimiento | B | Emir revisa la página Usage de Supabase (qué métrica se pasó: egress u otra) y decide: bajar consumo (desplegar la caché con el PR #4) o pasar a Pro antes del 28-dic. | Acceso al panel de facturación (solo Emir). Pasar a Pro es un gasto (nivel B). |
| SV-0145 | inventario | Publicar la limpieza P0 de páginas fijas que sigue solo en la rama | pendiente_despliegue | B | Pedir a Emir aprobación para unir la rama a main y verificar después con curl y el guardián. | Aprobación de Emir para desplegar. |
| SV-0147 | pagos | Desplegar mp-webhook con baja de stock atómica | pendiente_despliegue | B | Desplegar mp-webhook desde la rama con aprobación de Emir y probar con el test local mp_webhook_test.mjs. | Aprobación de Emir para desplegar. |
| SV-0001 | pagos | Desactivar Mercado Pago en el checkout hasta desplegar el motor de reservas (D1) | requiere_aprobacion | B | Con aprobación: (1) cart.js APC_FLAGS.mp=false; (2) secreto MP_ENABLED=false en Supabase; (3) desplegar mp-create-preference de la rama; (4) textos fijos que nombran MP. mp-webhook no se toca: los pagos ya iniciados siguen confirmándose. |  |
| SV-0002 | pagos | Preparar en la rama un interruptor para ocultar Mercado Pago en el checkout (Webpay intacto) | probada | A | Queda para D1 (SV-0001): poner mp:false en cart.js, crear el secreto MP_ENABLED=false, desplegar mp-create-preference y corregir los textos fijos que nombran MP (faq, metodos-de-pago, como-comprar, oferta, index, envios, privacidad, funciones repuesto/modelo/marca/llms-full). |  |
| SV-0003 | pagos | Cancelar los pedidos MP pendientes #37, #38, #52 y #57 y anular sus links (D2) | requiere_aprobacion | B | Esperar confirmación de Emir | Emir confirma en su cuenta de Mercado Pago que ninguno está pagado |
| SV-0004 | pagos | Correr las 30 pruebas de pago (sección 13) de punta a punta contra integración Transbank/MP en ambiente aislado | bloqueada | A | Si Emir permite webpay3gint.transbank.cl en el entorno, correr las 30 pruebas de la sección 13 contra integración. | Host de integración webpay3gint.transbank.cl no permitido en la red de la sesión. Ampliar la red es decisión de Emir (no lo hago solo: es ampliar mis permisos). |
| SV-0005 | pagos | Aplicar la migración de reservas 20261210b y desplegar las 5 funciones de pago de la rama (D3) | requiere_aprobacion | B | Esperar SV-0004 y aprobación de Emir |  |
| SV-0006 | seguridad | Confirmar que el secreto de firma de Mercado Pago está configurado (D4) | requiere_aprobacion | B |  | Solo Emir puede verlo en Supabase → Edge Functions → Secrets (sin pegar el valor) |
| SV-0007 | seguridad | Aplicar la migración 20261210 que corrige permisos de crm_merge_customers (D5) | requiere_aprobacion | B | Emir aprueba aplicar 20261210_fix_crm_merge_customers_auth.sql en producción. Recomendación: hoy. |  |
| SV-0008 | web | Mergear PR #4 a main (build por lista permitida, tarjetas fantasma, fotos ECU, CI y motor SAVI) (D6) | requiere_aprobacion | B |  |  |
| SV-0010 | seguridad | Hacer privado el repositorio de GitHub (D7) | requiere_aprobacion | B |  |  |
| SV-0012 | inventario | Preparar en la rama el modo "Consultar disponibilidad" para piezas montadas (en_vehiculo): sin pago inmediato y CTA por WhatsApp | probada | A | Desplegar con el PR #4 (B). Activarlo es SV-0013 (decisión de Emir). |  |
| SV-0013 | inventario | Publicar el modo consulta para las 738 piezas montadas (D9) | requiere_aprobacion | B | Para activar (cuando Emir apruebe): 1) en cart.js poner montadas: 'consulta'; 2) crear el secreto VENDER_MONTADAS=false en Supabase; 3) desplegar webpay-create-transaction y mp-create-preference; 4) desplegar el sitio. Para revertir: borrar el secreto y volver a 'pago'. |  |
| SV-0022 | seguridad | Quitar la aprobación automática de migraciones y despliegues de Supabase en .claude/settings.json | requiere_aprobacion | B |  |  |
| SV-0023 | savi | Activar SAVI para sesiones nuevas: tras el merge, cambiar rama_estado a main y verificar el hook en una sesión nueva | pendiente | A |  |  |
| SV-0148 | pagos | Aplicar la reserva central de stock y los links de Mercado Pago con vencimiento | pendiente_despliegue | B | Presentar a Emir el orden: migración, luego webpay-create-transaction, mp-create-preference y webhooks; validar con BEGIN/ROLLBACK. | Aprobación de Emir (migración y despliegue de funciones de pago). |
| SV-0287 | mercadolibre | Corregir compatibilidades demasiado amplias en publicaciones activas de ML (motores, cajas, ECU) | requiere_aprobacion | B | Emir aprueba empezar por las de mayor precio (#1129, #241, #704, #1505) en el editor oficial de ML, quitando las versiones de otro motor o caja; antes, leer la documentación oficial de compatibilidades (cambios de julio de 2026) | Nivel B: cambia publicaciones en vivo. La documentación oficial de ML no carga desde este entorno. |
| SV-0288 | mercadolibre | Inspección física de 5 piezas del piloto ML: etiqueta con N° de parte, auto donante y ubicación | bloqueada | B | En bodega: FOCO-TRAS-DER-SX4 (etiqueta 35650-79J00 y año del donante), SUI-SWI-FTRI-001 (etiqueta 35670M74L00, Swift 1.2 indio o 1.4 japonés), SUZ-VITARA-M16A-51100-54P21 (etiqueta, 4x2/4x4 y MT/AT), DZIRE-001 (versión del donante SWI1723 y conector del foco LED; no declarar Dzire sin evidencia), REF-PARACHOQUES-SX4 (número 58270-80J00, ¿sedán o hatchback?) | Requiere inspección física en bodega; no se puede hacer desde el sistema. Las 5 tienen ubicacion_fisica vacía. |

## P1

| ID | Proyecto | Tarea | Estado | Nivel | Siguiente acción | Bloqueo |
|---|---|---|---|---|---|---|
| SV-0162 | inventario | Dzire 2013: cargar las piezas reales o redirigir la página | requiere_aprobacion | B | Preguntar a Emir si el Dzire 2013 está en el patio; según la respuesta, cargar SKUs o preparar el 301. | Dato de Emir. |
| SV-0163 | seo | Generar las páginas de vehículo desde la base o redirigirlas a /vehiculo | requiere_aprobacion | B | Pedir a Emir que elija entre generador (A) y 301; luego construir en la rama. | Decisión de Emir sobre la arquitectura. |
| SV-0166 | inventario | Decidir qué publicar de las 326 piezas disponibles sin publicar | requiere_aprobacion | B | Entregar a Emir la lista ordenada por valor, agrupada por auto. | Decisión de Emir. |
| SV-0259 | inventario | Publicar las 121 piezas del SX4 4x4 en desarme que faltan en la web | requiere_seguimiento | B | Consultar con SELECT las piezas activas de ese SX4 y comparar con el desglose. | Fotos y precios de las piezas los define el dueño. |
| SV-0272 | gruas | Aún no llegan cotizaciones reales al sitio de Grúas | bloqueada | A | Consultar la tabla de servicios de Grúas (solo lectura) cuando haya acceso. | Sin acceso: el repo y la base de Grúas no están en esta sesión y la red bloquea gruasaravia.cl. |
| SV-0261 | gruas | Botón de pago online del anticipo en gruasaravia.cl | bloqueada | B | Preguntar a Emir si quiere pasarela (MP o Webpay) para Grúas y cómo entregará las credenciales por un canal seguro. | Credenciales de pasarela del dueño (nunca por chat). |
| SV-0262 | gruas | Completar 'Cómo pagar el anticipo' en /admin/contenido | requiere_aprobacion | C | Recordar a Emir que complete el campo en /admin/contenido. | Acción del dueño. |
| SV-0263 | gruas | Verificar en vivo el envío real de 'Pedir esta grúa' (pedido en la pantalla del precio) | implementada_sin_pruebas | B | Pedir a Emir autorización para enviar una solicitud de prueba y borrarla, o confirmar con la primera solicitud real. | Autorización del dueño para crear datos de prueba en producción. |
| SV-0269 | gruas | Crear cliente Google OAuth para el ingreso a /admin de Grúas | bloqueada | B | Preguntar a Emir si sigue queriendo login con Google y guiarlo a crear el cliente OAuth. | Cliente OAuth creado por el dueño. |
| SV-0252 | web | Confirmar horario real: brief, sitio y fotos publicadas no coinciden | requiere_aprobacion | B | Preguntar al dueño el horario real del sábado. | Respuesta del dueño. |
| SV-0248 | seguridad | Regla .env en .gitignore solo existe en rama no fusionada | pendiente_despliegue | A | Se cierra al fusionar el PR #4 (SV-0008). |  |
| SV-0152 | otro | Arreglar el radar de oportunidades de compra | pendiente | B | Portar el cambio de la rama a la versión actual del radar (main cambió el 5 y 9 de dic), probar en local y pedir aprobación para desplegar. | Permiso de búsqueda de la app de ML (hoy 403) y aprobación de despliegue. |
| SV-0157 | crm | Atender 201 tareas abiertas del CRM, todas vencidas (la más antigua del 13-nov) | pendiente | B | Clasificar las 25 de prioridad alta primero y proponer a Emir cerrar en lote las que ya no tienen sentido. | Responder a clientes y cerrar tareas en lote lo aprueba Emir. |
| SV-0156 | savi | Revisar 181 aprobaciones pendientes (la más antigua del 26-nov) | requiere_aprobacion | B | Preparar para Emir un resumen por lotes, empezando por las 4 de finanzas 'marcar vendida' (riesgo de vender algo ya vendido) y los 61 borradores del cerrador antes de que venzan. | Las decisiones son de Emir. |
| SV-0158 | savi | Ejecutar 145 decisiones aprobadas que nunca se ejecutaron y revisar 36 errores de agentes | pendiente | B | Ver por qué el trigger aprobación→ejecución no corrió para esas 145 y proponer a Emir ejecutarlas o cancelarlas. | Clave de IA y permiso de búsqueda de ML (ver candidato de claves). |
| SV-0165 | inventario | Plan de fotos y N° OEM: 744 piezas sin foto y 593 sin número de parte | pendiente | B | Proponer una meta semanal en /admin/hoy y el filtro 'solo con foto real' en el catálogo. | Trabajo físico del equipo. |
| SV-0174 | infra | Cargar las claves pendientes: IA, Meta, WhatsApp y permiso de búsqueda de ML | bloqueada | C | Recordar a Emir la lista de secretos y el permiso de ML; no pedir valores por chat. | Solo Emir carga secretos. |
| SV-0175 | whatsapp | Decidir el canal de WhatsApp por API y la fuente de la Red Desarmadurías | requiere_aprobacion | B | Presentar a Emir las opciones con costo y riesgo en una página corta. | Decisión de Emir y verificación de coexistencia en Chile. |
| SV-0177 | seguridad | Endurecer funciones SECURITY DEFINER expuestas y demás avisos de seguridad de Supabase | probada | A | Desplegar empleado-invitar (B) en el próximo despliegue de funciones. | Aplicar requiere aprobación de Emir. |
| SV-0176 | marketing | Cola de grupos de Facebook: 357 publicaciones aprobadas sin publicar y 3 por despublicar | pendiente | B | Bajar primero las 3 en 'despublicar'; luego coordinar con Emir una sesión del agente de Chrome. | Publicar en grupos lo hace Emir (o el agente con su sesión). |
| SV-0136 | inventario | Activar las piezas ocultas del Celerio amarillo y decidir el S-Cross | requiere_aprobacion | B | Contar hoy las piezas ocultas de esos dos autos y llevarle la decisión a Emir junto con las demás. | Decisión de Emir. |
| SV-0129 | web | Botón "Hacer una oferta" en producción sin backend | probada | A | Desplegar con el PR #4 (SV-0008). Decisión de Emir aparte: aplicar las migraciones de ofertas 20261020 y 20261208 (B) o dejar las ofertas apagadas. | Activar ofertas requiere la decisión de Emir. |
| SV-0130 | crm | Avisos del sistema sin destinatario | bloqueada | A | Pasarle a Emir los pasos para suscribir el celular (agregar el panel a inicio y aceptar notificaciones) y luego mandar un aviso de prueba. | Emir tiene que suscribir su celular a los avisos (o elegir otro canal). |
| SV-0133 | precios | Cargar los precios de Peugeot Expert y 208 que dio Emir | requiere_aprobacion | B | Presentarle a Emir la tabla pieza-precio para un sí único y cargar solo lo aprobado. | Aprobación de Emir: los precios son decisión suya. |
| SV-0134 | finanzas | Decidir el IVA en los precios del catálogo | requiere_aprobacion | B | Presentarle las opciones A, B y C con su impacto en precio y margen; lo decide Emir con el contador. | Contador y decisión de Emir. |
| SV-0135 | pagos | Compra real de prueba barata en la web | pendiente | B | Hacerla después de desplegar la reserva de stock (SV-0005). Emir ejecuta el pago. | Pagar es nivel C para Claude: lo hace Emir. Depende de SV-0005. |
| SV-0144 | gruas | Grúas: 5 solicitudes del formulario sin seguimiento | requiere_aprobacion | B | Preguntarle a Emir en el contexto de grúas, sin mezclarlo con la desarmaduría. | Respuesta de Emir. |
| SV-0034 | marketing | Publicar en todos los grupos de Facebook (agente + panel) | parcial | B | Medir por qué casi nada se publica (16 de ~2.300) y si el agente de Chrome está corriendo; decidir si se sigue con los grupos. |  |
| SV-0036 | whatsapp | WhatsApp propio y gratis: conexión con app propia de Meta | parcial | B | Emir completa la verificación de Meta y conecta el número (ver T100). |  |
| SV-0044 | mercadolibre | Publicar en Mercado Libre los repuestos listos (foto limpia + N° de parte + precio) | parcial | B | Publicar o descartar esas 15 piezas y destrabar las 67 que están en revisión. |  |
| SV-0057 | mercadolibre | Publicar todas las piezas con foto en ML y en la cola de Facebook | parcial | B | Unificar con T20 y T84. |  |
| SV-0088 | inventario | Compresor A/C Ciaz $280.000: ficha, foto e imagen con diseño | requiere_aprobacion | B | Emir aprueba asociar las 2 fotos a #2013 (dispara publicador_preparar, que solo deja tareas pendientes). | Escritura en products de producción: requiere aprobación explícita. |
| SV-0090 | inventario | Fichas Vitara (guardabarro, alzavidrio, tapabarro) + flujómetro Swift 1.3: fotos a la rama | requiere_aprobacion | B | Emir aprueba asociar las fotos a #2015 a #2019. | Escritura en products de producción: requiere aprobación explícita. |
| SV-0107 | marketing | Marketplace y grupos de Facebook: dejar publicaciones listas | parcial | B | Publicar lo aprobado (requiere el agente de Chrome o a una persona) o descartarlo. |  |
| SV-0118 | meta_ads | Prompt anuncios Meta: portada PC=celular, despacho 40k, links, precios, píxel, textos, deploy | parcial | B | Emir entrega el ID del píxel; cargarlo y comprobar los eventos. |  |
| SV-0119 | whatsapp | Configurar el agente de IA de WhatsApp (una sola configuración para los dos negocios) | parcial | B | Terminar la configuración única y reemplazar el documento viejo. |  |
| SV-0121 | crm | Seguimiento de leads por canal (WhatsApp, Marketplace, Messenger, Instagram) | parcial | B | Terminar, desplegar (B) y reactivar el cron. |  |
| SV-0123 | infra | Claves y trámites de Emir: Anthropic, verificación de Meta, secretos de Meta | parcial | B | Emir completa el trámite de Meta. |  |
| SV-0146 | infra | Publicar el build con lista blanca (dist/) en Netlify | pendiente_despliegue | B | Desplegar junto con la limpieza P0 y revisar el primer deploy de Netlify (lista de archivos y enlaces). | Aprobación de Emir para desplegar. |
| SV-0161 | precios | Emir decide los 105 precios distintos entre páginas viejas y base | requiere_aprobacion | C | Entregar a Emir el CSV ordenado por diferencia en pesos. | Solo Emir cambia precios. |
| SV-0164 | web | Publicar razón social, RUT y correo del vendedor | bloqueada | B | Pedir los tres datos a Emir y preparar el cambio en la rama. | Datos legales de Emir. |
| SV-0169 | pagos | Mercado Pago: revisar el webhook en el panel y vencer órdenes pendientes | parcial | B | Preparar el proceso de vencimiento en la rama y pedir a Emir la revisión del panel. | Acceso de Emir al panel de Mercado Pago. |
| SV-0170 | pagos | Páginas de retorno de pago que confirman sin verificar y compras MP sin evento en GA4 | pendiente_despliegue | B | Desplegar con aprobación de Emir (PR #4) y probar un retorno real de Webpay y MP en producción sin pagar (pedido existente). | Desplegar cambios del flujo de pago requiere aprobación de Emir. |
| SV-0171 | web | El catálogo muestra piezas con stock 0 y hay motores F8D repetidos | requiere_aprobacion | B | Emir: confirmar si el motor F8D del vehículo 6 se vendió (marcar #243 vendida) y desactivar el duplicado #108 sin fotos. Desplegar el filtro con el PR #4. | Cambio de inventario real y despliegue requieren aprobación de Emir. |
| SV-0172 | inventario | Textos de garantía de piezas eléctricas en la base (206 fichas) | parcial | B | Preparar un UPDATE revisado (solo texto) y pedir aprobación a Emir. | Aprobación de Emir para escribir en la base. |
| SV-0173 | savi | Corregir los hallazgos de la revisión del seguimiento, cerrador y freno de gasto de IA | requiere_aprobacion | B | Emir aprueba aplicar en orden: 1) migración agente_uso_ia; 2) verificar select agente_uso_hoy() = 0; 3) desplegar seguimiento-leads, catalogador-vision, estratega y radar; 4) migración del cerrador con psql -1. | Aprobación de Emir para aplicar migraciones y desplegar. |
| SV-0236 | meta_ads | Revisar camino de compra en celular para cada link de anuncio con utm | pendiente_despliegue | B | Desplegar con el PR #4 (aprobación de Emir) y correr node scripts/e2e/anuncios_links_e2e.js contra producción. |  |
| SV-0011 | seguridad | Activar protección de contraseñas filtradas en Supabase Auth (D8) | requiere_aprobacion | B |  |  |
| SV-0016 | inventario | Conteo físico de 4 piezas probablemente duplicadas (CEL0813-012, CEL12-021, CEL12-010, CEL12-007) (D11) | requiere_aprobacion | B |  | Requiere conteo físico en el taller |
| SV-0230 | marketing | Editar anuncios 12 y 13 con las tomas reales del patio | bloqueada | A | Preguntar al dueño si grabó las tomas de tomas-manana.md y pedir que las mande como documento sin comprimir. | Faltan las grabaciones del dueño en el patio. |
| SV-0231 | meta_ads | Lanzar primera prueba en Meta con anuncios 11b, 10b y 9C2 | requiere_aprobacion | C | Preguntar al dueño si subió los anuncios y pedirle los números de Meta a los 3-4 días. | Requiere que el dueño publique y pague en Meta; píxel aún sin activar. |
| SV-0232 | marketing | Confirmar datos usados en los anuncios: desarme semanal, nota Google y 5% transferencia | requiere_aprobacion | B | Emir: confirmar si entra un auto a desarme cada semana (si no, quitar 'Desarme semanal' de 11 y 11b) y la nota actual de Google. | Respuesta del dueño. |
| SV-0234 | meta_ads | Apagar o rehacer anuncios que muestran piezas únicas cuando se vendan | bloqueada | A | Al vender #241 o #442 (o al lanzar los videos de SV-0231 con los focos), pausar ese anuncio en Meta (nivel B: lo hace Emir o lo aprueba). Mejora posible: aviso automático cuando una pieza con anuncio activo pasa a vendida, disparado por la venta, sin cron. |  |
| SV-0285 | seo | Auditoría correctiva de indexación (avisos de Search Console del 10-dic) | pendiente_despliegue | B | Con aprobación: desplegar PR #4, verificar en producción, reenviar sitemaps, pedir validación en Search Console y usar la herramienta de cambio de dirección (Emir). | Despliegue y Search Console requieren a Emir (SV-0182). |
| SV-0014 | precios | Emir decide los 36 precios de prioridad alta (planilla privada del 10 dic) (D10) | requiere_aprobacion | B |  | Decisión comercial exclusiva de Emir |
| SV-0015 | precios | Preparar migración de historial automático de precios (trigger a price_history + alerta >30%), sin aplicar | requiere_aprobacion | B | Emir: aprobar aplicar 20261210d_historial_precios.sql en producción (migración nueva, no destructiva; agrega 5 columnas a price_history y un trigger). |  |
| SV-0017 | inventario | Airbag SX4 (AIR-SX4-M16A-001): revisión legal y de seguridad antes de publicar | requiere_aprobacion | B |  | Revisión legal y física |
| SV-0019 | pagos | Verificar en documentación oficial de Transbank la vigencia del token Webpay frente a la reserva de 10 minutos | probada | A | Nada más en código. Se despliega junto con el motor de reservas (nivel B, decisión de Emir). |  |
| SV-0020 | inventario | Diagnosticar las 222 piezas activas con stock >1 que suelen ser únicas por auto | requiere_aprobacion | B | Emir: confirmar si el SX4 azul es sin VVT y hacer el conteo físico de #280, #288, #950, #285, #275, #289/#475 y #64 (decisiones 4-5 del informe). |  |
| SV-0021 | inventario | Detectar duplicados de piezas en todo el inventario (mismo auto, mismo nombre, distinto prefijo de SKU) | requiere_aprobacion | B | Emir: confirmar si CEL12 y CEL0813 son el mismo auto y decidir qué fichas desactivar (decisiones 1-3 y 6 del informe). |  |
| SV-0282 | pagos | Excluir pedidos de prueba de la vista de ventas (v_ventas) | probada | A | Emir aprueba aplicar la migración en producción (B) y confirma en Transbank si #25/#30/#31/#36 fueron pruebas; si lo fueron: update orders set es_prueba=true where id in (25,30,31,36). |  |
| SV-0283 | desarmaduria | Endurecer el registro público de cuentas del sitio | requiere_aprobacion | B | Emir elige una de las tres opciones del informe privado de SV-0177 (recomendada: la A). |  |
| SV-0289 | mercadolibre | Confirmar por qué están pausadas en ML 3 piezas con stock (#699 motor M16A, #804 puerta Swift, #1986 homocinética K14B) | requiere_aprobacion | B | Emir dice si la pausa fue intencional; #837 ya tiene pausa intencional registrada (no reactivar hasta corregir el texto) | No hay motivo de pausa registrado en la base ni en agente_tareas; reactivar es nivel B. |

## P2

| ID | Proyecto | Tarea | Estado | Nivel | Siguiente acción | Bloqueo |
|---|---|---|---|---|---|---|
| SV-0182 | seo | Acceso a GA4 y Search Console y medir conversiones reales | bloqueada | B | Pedir a Emir acceso de lectura (conector o usuario) a GA4 y Search Console. | Acceso de Emir. |
| SV-0255 | gruas | Confirmar que lo que muestran los videos del software de Grúas es real antes de publicar | requiere_aprobacion | B | Preguntar al dueño si el seguimiento en tiempo real funciona para clientes hoy. | Respuesta del dueño. |
| SV-0267 | gruas | Mostrar la calificación real de Google cuando haya reseñas | bloqueada | A | Revisar la ficha de Google de Grúas y, si hay reseñas, preparar el cambio. | Espera que existan reseñas reales en Google. |
| SV-0268 | gruas | Pedir testimonios reales a 3-5 clientes de Grúas | pendiente | C | Recordar a Emir el envío del mensaje. | Acción del dueño. |
| SV-0270 | gruas | Conectar Search Console y Google Maps API al sitio de Grúas | requiere_aprobacion | B | Pedir a Emir la decisión de facturación y el acceso a Search Console. | Decisión de facturación y accesos del dueño. |
| SV-0273 | gruas | Animación de seguimiento del conductor probada solo en página de prueba | bloqueada | A | Revisarlo en el primer servicio real con seguimiento. | Espera un servicio real en curso para probarla. |
| SV-0264 | gruas | Foto de la grúa NJ-812 sin publicar (deploy de Vercel fallido) | pendiente_despliegue | B | Confirmar con Emir si sigue queriendo publicarla y, con su permiso, redesplegar o revisar el acceso de Vercel. | Acceso al PC del dueño o a Vercel; el dueño detuvo el reintento. |
| SV-0265 | gruas | Adjunto 'Revisa si están estas cosas' que no se pudo descargar | bloqueada | A | Pedir a Emir que reenvíe la imagen o la lista en texto. | Reenvío del adjunto por parte del dueño. |
| SV-0251 | web | Migración AutopartsChile a Desarmaduría Saravia: restos del dominio antiguo | pendiente_despliegue | A | Emir aprueba: aplicar en producción 20261210e_dominio_nuevo_en_funciones.sql y desplegar las fotos recortadas con el PR #4. Los perfiles externos siguen en SV-0209. |  |
| SV-0151 | crm | Versionar en main el esquema del CRM ya aplicado en producción | pendiente | A | Traer los archivos a la rama de trabajo, comparar con las definiciones de producción (los nombres 02a/02b difieren) y anotar diferencias. |  |
| SV-0197 | otro | Revisión legal de garantías y política única de garantía | requiere_aprobacion | B | Preparar para Emir las dos versiones en conflicto y las cláusulas a revisar. | Decisión de Emir y revisión legal. |
| SV-0199 | crm | Cotizador: PDF de cotización y datos de transferencia | pendiente | B | Confirmar con Emir si sigue siendo prioridad y pedir los datos de transferencia (por el panel, no por chat). | Datos de transferencia de Emir. |
| SV-0200 | finanzas | Cargar el costo de compra de los vehículos (27 de 38 sin costo) | bloqueada | B | Pedir a Emir la lista de costos (aunque sean aproximados). | Datos de Emir. |
| SV-0201 | infra | Avisos al celular: activar push y limpiar errores de Telegram | requiere_seguimiento | B | Confirmar con Emir si recibe avisos y proponer desactivar el tipo telegram en el outbox. | Acción de Emir en su celular. |
| SV-0202 | inventario | Ubicación física de cada pieza (estantes y etiquetas) | pendiente | C | Esperar la decisión de compra de Emir. | Compras y trabajo físico. |
| SV-0204 | precios | Rebajas por antigüedad y ofertas de lote | requiere_aprobacion | C | Resumir para Emir las propuestas con valor en pesos. | Solo Emir cambia precios. |
| SV-0205 | meta_ads | Anuncios con destino WhatsApp y pausar campañas sin gasto | pendiente | C | Confirmar con Emir que la aprobación sigue vigente y que lo ejecute él o con su sesión. | Cambios en anuncios los ejecuta Emir. |
| SV-0137 | marketing | Publicaciones en el Perfil de Google | bloqueada | B | Retomarlo en enero o publicarlo a mano desde la sesión de Emir. | Sesión de Google de Emir o acceso a la API de Business Profile. |
| SV-0203 | otro | Compras para bodega: impresora de etiquetas, estanterías, banco de prueba, celular, fotos y pesa | requiere_aprobacion | C | Presentar a Emir la lista con precios actualizados al momento de comprar. | Gasto: solo Emir. |
| SV-0207 | inventario | Limpieza de datos de fichas detectada el 1-dic | requiere_aprobacion | B | Recalcular las cifras y pedir a Emir el 'parto ya'. | Aprobación de Emir para escribir en la base. |
| SV-0140 | inventario | Fichas pedidas el 3-dic que no existen | pendiente | B | Confirmar con Emir si siguen en bodega y qué precio llevan, y crear las fichas. | Precio y stock los confirma Emir. |
| SV-0139 | marketing | Más canales: Instagram, catálogo de WhatsApp Business, Yapo y eBay | pendiente | B | Pasarle a Emir los pasos para conectar el catálogo en Meta Business y decidir si Yapo o eBay valen la pena. | Sesión de Meta de Emir. |
| SV-0141 | inventario | Sí o no a publicar 134 piezas sin N° de parte | requiere_aprobacion | B | Medir el número actual y llevar la pregunta a Emir junto con las demás decisiones. | Decisión de Emir. |
| SV-0143 | infra | Renovar autopartschile.cl y activar autorrenovación del dominio nuevo | requiere_aprobacion | B | Emir revisa en nic.cl. | Cuenta de Emir en nic.cl y el pago. |
| SV-0138 | pagos | Integrar Khipu, Flow, MACH y Tenpo y comprar un lector Mercado Pago presencial | requiere_aprobacion | B | Esperar a que se cierren los P0 de pagos y luego presentarle comisiones y requisitos de cada medio. | Cambiar métodos de pago y gastar requieren aprobación. Primero van los P0 de pagos. |
| SV-0142 | crm | Mensaje posventa para pedir reseña de Google | pendiente | B | Redactar la plantilla y pasársela a Emir para aprobación (los mensajes a clientes son nivel B). | Aprobación de Emir. |
| SV-0196 | web | Mostrar 'Precio final, IVA incluido' en ficha y checkout | bloqueada | B | Preguntar a Emir y preparar el texto. | Respuesta de Emir. |
| SV-0029 | precios | Precio de mercado automático (edge function precio-mercado + cron) | bloqueada | A | Buscar otra fuente de precios (API autenticada de ML) o dar de baja el cron con el motivo. |  |
| SV-0043 | infra | Activar todo lo que se puede desde el sistema | parcial | A | Revisar cada cron inactivo: reactivarlo o dejarlo apagado con el motivo escrito. |  |
| SV-0045 | marketing | Promos para los repuestos con foto y N° de parte sin imagen promocional | requiere_seguimiento | A |  |  |
| SV-0050 | inventario | Faroles delanteros SX4 (derecho e izquierdo): buscar en listado, recorte y promo | parcial | B | Ubicar o crear las fichas de los faroles y asociarles las imágenes (el precio lo pone Emir). |  |
| SV-0071 | inventario | Estudio de precios con psicología de comprador + protocolo de limpieza y fotos | parcial | A | Escribir el protocolo de limpieza y fotos por tipo de pieza. |  |
| SV-0083 | finanzas | Hoy: "Anotar venta" del equipo → Emir aprueba → caja | implementada_sin_pruebas | A | Hacer una venta real o de prueba con el equipo y ver que llegue a caja. |  |
| SV-0086 | crm | Lista de espera "Avísame cuando llegue" + qué auto comprar | parcial | B | Probar que el formulario guarda y decidir si se aplica el ranking de qué auto comprar. |  |
| SV-0087 | marketing | Lista por auto: una imagen por auto en desarme con repuestos y precios | requiere_aprobacion | B | Emir aprueba las láminas y se publican. |  |
| SV-0089 | inventario | Recortes PNG + promos: soporte y partida Swift 1.3, sensores ABS y partida Vitara 1.6, ABS Vitara | parcial | B | Crear las fichas (precio de Emir) y asociar los recortes. |  |
| SV-0092 | marketing | Cola de Facebook: grupos por auto y por repuesto + Marketplace | parcial | B | Decidir si sigue vigente, dado lo poco que se publica (T10). |  |
| SV-0102 | web | Embudo real: tráfico, búsquedas, vistas de ficha y llegada al checkout | parcial | A | Armar el embudo completo con datos de GA4 y de la base. |  |
| SV-0103 | savi | Informe final a Emir: diagnóstico, arreglos, pruebas y próximas acciones | pendiente | A | Confirmar si 3c6f1ad lo cubre y, si es así, cerrarla como duplicada. |  |
| SV-0120 | savi | Auditar agente por agente si los agentes de IA funcionan | parcial | A | Hacer un informe por agente con tareas, errores y uso de IA. |  |
| SV-0122 | marketing | Agente de redes: videos e historias que se publican solos | parcial | B | Terminar la publicación automática; publicar en redes requiere aprobación. |  |
| SV-0124 | finanzas | Boleta y factura electrónica al SII conectada al sistema | pendiente | B | Elegir proveedor de DTE y que Emir lo apruebe (cambio financiero). |  |
| SV-0132 | web | Generador automático de páginas desde la base (Arquitectura A) | pendiente | A | Registrarlo como tarea y diseñarlo sobre scripts/build-public.js. Construirlo en la rama. | Desplegarlo a main es nivel B. Conviene hacerlo después de los P0 de pagos. |
| SV-0150 | meta_ads | Revisar e integrar los anuncios Meta 5 a 11 de otra sesión | requiere_aprobacion | B | Coordinar con la sesión de anuncios antes de unir; decidir si los MP4 de ~8 MB van al repo. | Decisión de Emir sobre los anuncios; la rama sigue en uso. |
| SV-0178 | seguridad | Restringir la lectura anónima de productos inactivos y borrados | pendiente | B | Revisar qué lecturas usan inactivos y preparar la migración. | Aprobación de Emir para aplicar. |
| SV-0179 | seguridad | Fijar la versión de supabase-js en el panel /admin | pendiente | A | Cambiar el import en la rama y probar el login del admin. | Desplegar requiere aprobación. |
| SV-0181 | meta_ads | Píxel de Meta apagado | bloqueada | B | Pedir a Emir el ID del píxel y pegarlo en la rama. | Emir crea el píxel. |
| SV-0183 | web | Buscador y catálogo: coincidencias parciales, cilindrada y orden | pendiente | A | Implementar en la rama con pruebas de búsqueda. | Desplegar requiere aprobación. |
| SV-0184 | web | La portada nombra marcas sin piezas y los enlaces de marca no filtran | parcial | A | Generar la lista de marcas desde la base en la rama. |  |
| SV-0185 | web | Quitar el 'tú' que queda en buscador, portada, carrito, pagos y descripciones | parcial | A | Cambiar los textos del código en la rama; preparar el script de la base para aprobación. | Escribir en la base requiere aprobación. |
| SV-0186 | seo | URLs .html duplicadas: la redirección /*.html no funciona | pendiente_despliegue | B | Desplegar con aprobación de Emir y repetir los curl en producción. | Desplegar a producción requiere aprobación de Emir. |
| SV-0187 | seo | Páginas indexables sin contenido: /vehiculo sin slug y producto.html | pendiente_despliegue | B | Desplegar con aprobación y verificar en producción. | Desplegar requiere aprobación de Emir. |
| SV-0188 | seo | JSON-LD de fichas: tarifa de envío y política de devolución mecánica | pendiente | B | Preguntar a Emir la política y preparar el cambio. | Decisión de Emir sobre devolución. |
| SV-0189 | seo | Sitemap con lastmod real | pendiente_despliegue | B | Tras el despliegue aprobado, reenviar sitemaps en Search Console. | Desplegar requiere aprobación de Emir. |
| SV-0190 | logistica | Empresas de envío contradictorias en fichas y páginas | pendiente | B | Confirmar con Emir la lista y revisar repuesto.js. | Lista vigente de Emir. |
| SV-0191 | web | Rendimiento de la portada: salto de contenido, LCP y preload inútil | pendiente | A | Aplicar los pasos del backlog en la rama y medir con Lighthouse. |  |
| SV-0192 | web | Rendimiento del catálogo y fichas: JSON de 810 KB, TBT y TTFB | pendiente | A | Reducir campos del JSON y paralelizar consultas en la rama. |  |
| SV-0193 | web | Imágenes pesadas en vehículos en desarme y miniaturas | pendiente | A | Medir y aplicar srcset/miniaturas en la rama. |  |
| SV-0195 | web | Botones táctiles bajo 44 px y validación visible del checkout | pendiente | A | Aplicar CSS y validación propia en la rama; probar en iPhone 13 simulado. |  |
| SV-0198 | inventario | Fichas de piezas usadas que dicen 'nuevo' | pendiente | B | Preguntar a Emir el estado real y corregir la descripción con su aprobación. | Confirmación de Emir. |
| SV-0208 | marketing | Reputación: protocolo de reseñas y respuesta a la reseña negativa | pendiente | C | Redactar el protocolo y un borrador de respuesta para Emir. | Respuestas públicas las aprueba Emir; clave de Places. |
| SV-0209 | seo | Directorios que aún apuntan a AutopartsChile | pendiente | B | Listar los directorios y preparar los textos para que Emir los actualice. | Acceso de Emir a cada directorio. |
| SV-0233 | marketing | Revisar audio y subtítulos de los anuncios con voz (Claude no puede oír) | requiere_seguimiento | B | Pedir al dueño su veredicto de audio y elección de voz. | Solo el dueño puede escuchar. |
| SV-0238 | web | Quitar la palabra 'Nuevo' de las insignias de autos en desarme | requiere_aprobacion | B | Proponer al dueño el cambio de texto y aplicarlo si lo aprueba. | Aprobación del dueño. |
| SV-0240 | web | Etiqueta de despacho 'desde $5.000' no calza con express de algunas comunas | requiere_seguimiento | B | Revisar tarifas por comuna en checkout y proponer texto correcto. | No tocar políticas comerciales sin aprobación. |
| SV-0241 | meta_ads | Calcular costo máximo por venta según margen antes de escalar anuncios | requiere_aprobacion | B | Preguntar al dueño si quiere el cálculo y pedir márgenes por categoría. | Datos de margen del dueño; el repo es público. |
| SV-0281 | web | Hallazgos R1-R10 de la revisión del 9-dic corregidos en la rama: validar al desplegar el PR #4 | pendiente_despliegue | B | Al aprobar el PR #4, verificar los 9 puntos en producción |  |
| SV-0284 | web | Textos del buscador y del catálogo en usted | pendiente_despliegue | B | Se publica con el PR #4 cuando Emir apruebe el merge. |  |
| SV-0290 | web | Quitar la plantilla AutopartsChile de las fotos publicadas que la conservan | pendiente | A | Cruzar la lista con las URLs en uso (base y HTML) y recortar primero las que se ven en la web. |  |
| SV-0018 | inventario | Radiador Swift K12C (SWK12C1823-RADIADOR): registrar auto donante y estante; Emir decide publicar | requiere_aprobacion | B |  | Dato físico del taller |

## P3

| ID | Proyecto | Tarea | Estado | Nivel | Siguiente acción | Bloqueo |
|---|---|---|---|---|---|---|
| SV-0221 | seguridad | Quitar 'unsafe-inline' de la CSP al menos en las páginas de pago | pendiente | A | Mover scripts inline en la rama y probar el pago simulado. |  |
| SV-0280 | otro | Servidor local de VectCutAPI sin levantar | requiere_aprobacion | B | Preguntar a Emir si quiere usar VectCutAPI; si no, marcar obsoleta. | Decisión del dueño; código de terceros sin verificar. |
| SV-0278 | otro | Verificar los MCP de Blender y Playwright en una conversación nueva | requiere_seguimiento | A | Confirmar con Emir si todavía usa Blender/Playwright en su PC; si no, marcar obsoleta. | Acceso al PC del dueño. |
| SV-0279 | otro | After Effects no instalado: la skill ae-motion solo genera scripts | bloqueada | C | Preguntar a Emir si la necesita; si no, marcar obsoleta. | Licencia e instalación por el dueño. |
| SV-0154 | gruas | Decidir el destino del proyecto de reels de Grúas Saravia | requiere_aprobacion | B | Preguntar a Emir si el proyecto de reels sigue vivo. | Decisión de Emir. |
| SV-0253 | gruas | Traer fotos reales de operadores y textos del sitio gruasaravia.cl para los Reels | bloqueada | A | Probar si gruasaravia.cl es accesible hoy desde el entorno; si no, pedir fotos al dueño. | Acceso de red a gruasaravia.cl o fotos del dueño. |
| SV-0254 | gruas | Subir los audios de Krea para los videos de Grúas | requiere_seguimiento | B | Preguntar al dueño si esos audios siguen siendo necesarios. | Acceso a app-uploads.krea.ai o subida manual del dueño. |
| SV-0271 | gruas | Borrar 2 registros de prueba en /admin/servicios de Grúas | requiere_aprobacion | B | Pedir confirmación a Emir antes de borrar. | Confirmación del dueño. |
| SV-0277 | gruas | Wordmark horizontal de Grúas Saravia en el pie de página | requiere_aprobacion | B | Proponerlo junto con otras mejoras visuales. | Aprobación del dueño. |
| SV-0274 | gruas | Pasada de accesibilidad del sitio de Grúas a medio hacer | parcial | A | Retomar la auditoría del DOM del sitio público cuando haya acceso al repo. | Acceso al repo gruas-saravia-web. |
| SV-0275 | gruas | Pasada de rendimiento y más contenido SEO por comuna en Grúas | requiere_aprobacion | B | Proponer a Emir si se hace. | Aprobación del dueño. |
| SV-0276 | gruas | Escena 3D (Spline) de la grúa solo para escritorio | requiere_aprobacion | B | Dejar como idea; solo retomar si Emir lo pide. | Modelo 3D y aprobación del dueño. |
| SV-0256 | gruas | Video Contrapeso de Grúas: pendientes antes de publicar | requiere_aprobacion | B | Preguntar al dueño si publicó el video y si quiere la versión corta. | Decisión del dueño. |
| SV-0257 | gruas | Serie de humor 'NARCOS: EDICIÓN GRÚA' episodio 1 | requiere_aprobacion | B | No hacer nada salvo que el dueño lo pida. |  |
| SV-0258 | gruas | Material pendiente del dueño para videos de Grúas: clip de patrulla 9:16 y MP3 de la canción | requiere_seguimiento | B | Preguntar si sigue interesado; si no, cerrar como obsoleta. | Material del dueño. |
| SV-0249 | otro | Armar números de importación de repuestos de alta gama cuando el dueño responda | requiere_seguimiento | B | Preguntar al dueño si sigue interesado y pedir capital, socio y volumen de consultas de alta gama. | Respuestas del dueño. |
| SV-0250 | otro | Piloto de importación de repuestos usados sueltos con pedidos previos | requiere_aprobacion | C | Mantener como idea; no actuar sin decisión del dueño. | Decisión y capital del dueño; validación aduanera. |
| SV-0260 | web | Plantilla de fotos de autos en desarme no quedó en el repositorio | requiere_seguimiento | A | Confirmar si reels/fichas-desarme/ficha.py reemplaza esa plantilla; si no, recrearla con la marca actual. |  |
| SV-0153 | otro | Decidir el destino de las skills de diseño de terceros | requiere_aprobacion | B | Preguntar a Emir si se usan; si no, proponer archivar la rama. | Decisión de Emir. |
| SV-0245 | otro | Podar skills de diseño (67 design-style-*) por costo de contexto | requiere_aprobacion | B | Incluir en la decisión sobre la rama de skills. | Decisión del dueño sobre la rama. |
| SV-0246 | otro | Ejecutar verificación de dependencias de brand-identity | bloqueada | C | Solo si la rama se fusiona, recordar al dueño el chequeo. | Código externo bloqueado para Claude; depende de la decisión sobre la rama. |
| SV-0247 | marketing | Probar product-shots con 3 fotos reales de repuestos antes de pagar por imagen | requiere_aprobacion | B | Preguntar al dueño si quiere la prueba y con qué clave de API. | Clave de API de imágenes del dueño y costo. |
| SV-0214 | infra | Mover las 23 tablas muertas a un esquema 'legado' | requiere_aprobacion | B | Pedir a Emir el sí y preparar la migración. | Decisión de Emir. |
| SV-0210 | marketing | Contenido real de desarmes y redes (reels por auto) | requiere_aprobacion | C | Revisar con Emir los 15 posts propuestos. | Publicar lo aprueba Emir; acceso a redes. |
| SV-0215 | inventario | Decisiones abiertas de la fase 1: regla 1 retroactiva y vehículos en_desarme=false | requiere_seguimiento | B | Confirmar con Emir si ya está decidido. | Decisión de Emir. |
| SV-0155 | infra | Archivar las ramas ya integradas o de respaldo | requiere_aprobacion | B | Pedir a Emir autorización para archivarlas (no se tocó ninguna). | Autorización de Emir (borrar ramas es irreversible). |
| SV-0212 | logistica | Integraciones de couriers (Chilexpress, Starken Pro) | bloqueada | B | Recordar a Emir pedir las claves. | Claves de couriers. |
| SV-0213 | web | Fotos y datos de Emir para la portada (autos faltantes, Jeep, Visa) | bloqueada | B | Recordar a Emir los tres pendientes. | Material de Emir. |
| SV-0038 | savi | Lista de lo que solo Emir puede hacer + compras | parcial | A | Mostrarla en Hoy o en el Centro de Mando, o cerrarla si basta con el documento. |  |
| SV-0052 | inventario | Bomba de aceite sin VVT Aerio/SX4 (#453): N° de parte, recorte, autos compatibles en PNG, promo | parcial | A | Leer el N° de parte en la pieza o en una foto y cargarlo. |  |
| SV-0084 | crm | Hoy: anotar talleres y clientes traídos (prueba con hora del sistema) | implementada_sin_pruebas | A | Registrar un taller real y comprobar que aparece. |  |
| SV-0095 | web | ESTACIONADO (vuelve con 1.000 visitas/mes): Mi Garaje y prompt maestro fase 3 | bloqueada | A | Retomar cuando el tráfico llegue a 1.000 visitas al mes. |  |
| SV-0115 | web | Asistente IA en el sitio web | pendiente | A | Decidir si se hace, sabiendo que la web casi no tiene tráfico (23 búsquedas en 30 días al 8-dic). |  |
| SV-0116 | logistica | MCP / integración con Starken, Blue Express, Chilexpress | parcial | B | Pedir credenciales de las APIs de envío o descartar la tarea. |  |
| SV-0125 | web | Búsqueda por patente en el panel y en el sitio | pendiente | A | Definir de dónde se obtienen los datos de la patente y diseñar la búsqueda. |  |
| SV-0180 | seguridad | Retirar la función heredada create-mp-preference y páginas huérfanas | parcial | A | Falta: pasar /pago-confirmado.html a usted o retirarlo, y quitar MP_ACCESS_TOKEN de Netlify si ya no se usa (B). Despliegue junto con el PR #4. | Desplegar requiere aprobación. |
| SV-0194 | web | Caché y archivos estáticos: cart.js sin versión, favicon pesado, CSS bloqueante | pendiente | A | Aplicar en la rama y revisar cabeceras con curl. |  |
| SV-0211 | savi | Manual de marca, sistema SAVI y roadmap del ecosistema | pendiente | B | Esperar a que avancen los puntos 1 a 9 del plan. | Autorización de Emir; la competencia requiere red permitida. |
| SV-0216 | web | Analítica: begin_checkout duplicado y sin add_to_cart en 'Comprar ahora' | pendiente | A | Ajustar en la rama. |  |
| SV-0217 | web | Vehículo completo listado entre los repuestos | pendiente | A | Ajustar en la rama. |  |
| SV-0218 | inventario | Nombres y títulos SEO repetidos sin diferenciador | pendiente | B | Listar los duplicados y proponer diferenciadores a bodega. | Decisión de bodega. |
| SV-0219 | seo | Open Graph en páginas clave y H1 de portada más corto | pendiente | A | Agregar en la rama. |  |
| SV-0220 | seguridad | Anti-spam en pedidos y formularios públicos | parcial | A | Revisar el alcance de la migración y completar en la rama. |  |
| SV-0222 | web | Revisar la política de privacidad cuando se acerque la nueva ley | requiere_seguimiento | A | Agendar la revisión. |  |
| SV-0239 | web | Página de pago exitoso habla de 'tú' en vez de 'usted' | pendiente | B | Preparar el cambio de texto y pedir aprobación. |  |
| SV-0242 | marketing | Montar SAVI y sonido nuevo en videos 5, 6 y 7 largo | requiere_aprobacion | B | Descartar salvo que el dueño lo pida (el plan posterior reduce SAVI). |  |
| SV-0243 | marketing | Avisar que el ® del logo SAVI solo se usa si la marca está registrada en INAPI | requiere_seguimiento | B | Preguntar al dueño por el registro de marca. |  |
| SV-0024 | savi | Auditar skills existentes (usuario y proyecto): duplicados, obsoletos, contradictorios y procedimientos sin skill | pendiente | A |  |  |
| SV-0286 | seo | Pieza eléctrica con la palabra garantía en su URL (#269) | requiere_aprobacion | B | Preguntar a Emir si se cambia el slug (con 301) o se deja. | Cambio de datos en producción. |

## Archivadas (últimas 30)

| ID | Tarea | Estado | Evidencia |
|---|---|---|---|
| SV-0235 | Actualizar anuncios-meta.md con la entrega final y corregir título del anuncio 2 | completada | 2026-12-10 docs/anuncios/anuncios-meta.md:78 sigue con 'desde $389.990'; último cambio del archivo commit dd8c363 (8-12) |
| SV-0160 | Validar en producción los arreglos del 9-dic ya publicados | validada_produccion | 2026-12-10 git log origin/main: 8a2bfae, 556d229, 32c94b5, e55e6c7; curl producción /privacidad = 200 |
| SV-0131 | El formulario de cotización y "avísame cuando llegue" no registra nada desde el 9-nov | completada | 2026-12-10 quote_requests tiene 5 filas en total, la última del 9-nov, y 0 con "[avisar si llega]" (commit 1fe6a12 en main). La política INSERT para anon y el permiso existen; hay un trigger limite_publico. El page_url se guarda con el dominio viejo. |
| SV-0009 | Verificar que Netlify conserva acceso al repo si se hace privado (app de GitHub) | completada | 2026-12-10 2026-12-10 MCP de Netlify (solo lectura), deploy de producción 6b19ce85 (9-dic): branch main, commit_url en GitHub, manual_deploy=false, public_repo=true, deploy_source=api, has_source_zip=true; existen Deploy Previews del PR #4, así que el sitio está ligado al repo. El MCP no muestra el tipo de vínculo (app de GitHub, OAuth o deploy key), y eso es lo que decide si sigue funcionando al hacer privado el repo: no verificado. |
| SV-0063 | Arreglar las 43 publicaciones de ML en revisión | duplicada | 2026-12-10 Hoy hay 67 publicaciones de ML en under_review; eran 43 cuando se creó la tarea. |
| SV-0266 | Fotos reales de operación para el sitio de Grúas | duplicada | 2026-12-10 Cierre de turno 2026-10-02 14:15 en la sesión |
| SV-0244 | Decidir si fusionar la rama con 184 skills de diseño gráfico de terceros | duplicada | 2026-12-10 commit c361723 en origin/feat/skills-diseno-grafico, no es ancestro de origin/main; main no tiene .claude/skills |
| SV-0237 | Activar el píxel de Meta y probar eventos | duplicada | 2026-12-10 cart.js:371 en main: var META_PIXEL_ID = ""; |
| SV-0206 | Mercado Libre: corregir publicaciones en revisión y confirmar el motor K12M | duplicada | 2026-12-10 SELECT agente_tareas publicador/ml_corregir_revision pendiente: 1 (2026-11-28); products SWK12M18-100 activo, stock 1 |
| SV-0168 | Compra de prueba real y confirmar Webpay en modo producción | duplicada | 2026-12-10 sin evidencia (el entorno de Webpay no se puede leer con las herramientas conectadas) |
| SV-0167 | Cerrar ventas de caja que no descontaron stock | duplicada | 2026-12-10 SELECT agente_tareas: finanzas/marcar_vendida pendiente = 4, la más antigua 2026-12-01 |
| SV-0159 | Formulario 'Haga su oferta' publicado sin las funciones en la base | duplicada | 2026-12-10 curl ficha en producción: data-apc-oferta + apc-oferta.js; pg_proc: oferta_crear, oferta_ver, ofertas_socios_skus, espera_anotar no existen; pg_class: ofertas_clientes y pedidos_espera no existen |
| SV-0149 | Endurecer permisos de crm_merge_customers (migración preparada) | duplicada | 2026-12-10 commit 854434c; pg_proc: la definición en producción sigue sin el cambio de la migración |
| SV-0229 | Página de vehículo para el ECU SW-003: reemplazada por la ficha dinámica | reemplazada | 2026-12-10 SELECT products SW-003: activa, stock 1; git grep SW-003 en *.html: sin referencias estáticas |
| SV-0228 | Sincronizar products.json y feed.xml con la base: reemplazado | reemplazada | 2026-12-10 netlify.toml:217-223 /feed.xml servido por función desde Supabase; git grep products.json en *.js/*.html: sin usos |
| SV-0227 | Rol 'empleado' con permisos acotados: ya existe | completada | 2026-12-10 pg_policies empleado_update_products (is_empleado()); asesor lista empleado_agregar, empleado_desmontar, empleado_ubicacion |
| SV-0226 | Descripciones 'sobre $50.000' cambiadas a 'desde $40.000': ya hecho | completada | 2026-12-10 SELECT products activos con description ILIKE '%sobre $50.000%': 0 |
| SV-0225 | CORS de webpay-create-transaction: ya alineado | completada | 2026-12-10 supabase/functions/webpay-create-transaction/index.ts:59-61 ALLOWED_ORIGINS |
| SV-0224 | RLS de la tabla oportunidades: ya activado | completada | 2026-12-10 pg_class oportunidades.relrowsecurity = true; migración enable_rls_oportunidades 2026-08-25 |
| SV-0223 | Stock escondido de la auditoría del 1-dic: ya corregido | completada | 2026-12-10 js/apc-store.js:182-186 paginación de a 1.000; repuesto.js:208 availability InStock/OutOfStock; repuesto.js:97 related con stock=gt.0 y sin vendidas |
| SV-0117 | Checkout: sugerencias del mismo auto + textos en usted | validada_produccion | 2026-12-10 Commit ef463a8 en main. El checkout en vivo muestra "Del mismo auto". |
| SV-0114 | Política de devoluciones anti-abuso para repuestos usados | completada | 2026-12-10 Commits 6f19b1d y e47add3 en main. /garantias responde 200. El commit 6f19b1d dice "borrador": falta confirmar que Emir aprobó la política (nivel B). |
| SV-0113 | Logos Webpay y Mercado Pago en los botones de pago | validada_produccion | 2026-12-10 Commit 557c048 en main. El checkout en vivo muestra los logos de Webpay y Mercado Pago. |
| SV-0112 | Checkout y ficha guiados estilo copilotopeludo.cl | completada | 2026-12-10 Commit f361b72 en main. /checkout responde 200. |
| SV-0111 | Despacho económico gratis en RM desde $40.000 | validada_produccion | 2026-12-10 Commits f361b72 y 504fb83 en main. La portada en vivo dice 40.000 y 352 descripciones lo mencionan. webpay-create-transaction v13 está desplegado. |
| SV-0110 | Ficha de repuesto: Comprar ahora + señales de confianza | validada_produccion | 2026-12-10 Commit 0a39336 en main. La ficha en vivo muestra "Comprar ahora" 3 veces. |
| SV-0109 | Despacho económico en Santiago (sin apuro: ruta o sábado) | completada | 2026-12-10 Commits 37569e9 y 486b175 en main. |
| SV-0108 | Cambio a desarmaduría multimarca con SEO/GEO por marca y modelo | completada | 2026-12-10 Commits 191505d, a3ad23a, b6b5113 y 89e7ce3 en main. /repuestos/hyundai responde 200. Su status declarado sigue en in_progress. |
| SV-0106 | Carritos abandonados: diagnóstico con datos y recuperación | completada | 2026-12-10 Commit ce35ff9 en main. El cron recuperador-pagos está activo (cada 15 min). |
| SV-0105 | Seguridad anti-robots sin bloquear a Google | validada_produccion | 2026-12-10 Commits 58f3bb8, 36a1365 y b741f26 en main. robots.txt en vivo usa User-agent: * y bloquea Bytespider, Diffbot y otros. |
