# Revisión del código de seguimiento, cerrador y freno de gasto de IA (9-dic-2026)

Revisión independiente del commit 7972c03. **Nada de esto está desplegado ni aplicado.** El seguimiento automático (cron 17) queda pausado hasta corregir lo que bloquea.

## Código de seguimiento-leads y agente.ts: no desplegar

### [bloquea] index.ts:536

El máximo de 2 seguimientos ya no se impone por código en el camino con IA. La versión anterior forzaba el cierre con `seguimientosPrevios >= MAX_SEGUIMIENTOS`; la nueva solo cierra por regla si `!clienteEscribioUltimo` (L257) y, si no, propone lo que diga la IA (L536) sin mirar `c.h.enviados`. Además `actividadCliente` (L223-229) no cuenta un seguimiento enviado como mensaje saliente, y el CRM no registra lo que se manda desde el teléfono.

**Escenario:** Lead cuyo único mensaje registrado es el entrante inicial (hoy 50 de los 117 vencidos tienen mensajes y casi todos son solo entrantes; crm_messages tiene 64 entrantes y 10 salientes). Emir marca enviados 2 seguimientos. Reproducido con las funciones reales: enviados=2, clienteEscribioUltimo=true, decisión `diagnosticar`, prioridad 0. Va primero a la IA con dos instrucciones contradictorias (cerrar tras 2 / responder si el cliente escribió último) y, si devuelve enviar_mensaje, queda propuesto un tercer seguimiento. El lead nunca llega al cierre directo.

**Corrección:** 1) `resumirHistorial(tareas, ultimoEntrante)`: guardar `ultimoEnvioAt` (máximo `at` de proponer_mensaje enviadas) y contar en `enviados` solo las enviadas con `at > ultimoEntrante`. 2) En el paso 3 (L424-427) calcular primero `actividadCliente` y usar `clienteEscribioUltimo = act.clienteEscribioUltimo && (act.ultimoEntrante ?? 0) > (h.ultimoEnvioAt ?? 0)`. 3) Tope duro antes de L536: si `d.accion === "enviar_mensaje" && c.h.enviados >= MAX_SEGUIMIENTOS`, convertir a proponer_cierre con motivo cliente_dejo_de_responder.

### [importante] index.ts:308

`h.enviados` cuenta todos los seguimientos enviados de la historia del chat y nunca se reinicia cuando el cliente responde. `diagnosticoPlantilla` revisa `seguimientos >= 2` (L308) antes que `clienteEscribioUltimo` (L310), y `decidirLead` (L255-257) cierra con el texto "2 seguimientos enviados sin respuesta" aunque sí hubo respuesta.

**Escenario:** Cliente recibió 2 seguimientos y después contestó. a) Si su mensaje es el último: va a `diagnosticar` y, cuando sale por plantilla (sin clave, tope diario, falla de IA o descarte por validación), se propone CERRAR COMO PERDIDO por cliente_dejo_de_responder a un cliente que acaba de escribir (verificado: devuelve accion=cerrar_perdido). b) Si el local le respondió y el lead vuelve a vencer: cierre directo inmediato con motivo falso (verificado). Al aprobar, el trigger agente_tareas_ejecutar deja el chat en venta_perdida.

**Corrección:** Misma corrección de conteo del hallazgo anterior (contar solo seguimientos enviados después del último entrante) y, en `diagnosticoPlantilla`, poner la rama `if (clienteEscribioUltimo)` (L310) antes de `if (seguimientos >= MAX_SEGUIMIENTOS)` (L308).

### [importante] index.ts:133

`montosEnTexto` solo reconoce montos con `$`, con "pesos/clp" o con "mil/lucas". Un precio escrito sin signo no se detecta y `validarMensajeIA` (L162) lo deja pasar. Tampoco detecta descuentos en porcentaje.

**Escenario:** Ejecutado contra el código: "se lo puedo dejar en 40.000 si lo retira hoy" con precio fijado 45.990 devuelve motivos []; "el foco quedó en 45990" sin precio pasado devuelve []; "le puedo hacer un 10% de descuento" devuelve []. Hoy ninguno de los 117 vencidos tiene product_id, así que cualquier cifra que la IA repita del chat o invente pasa la validación y queda como borrador con precio que no viene de v_repuestos.

**Corrección:** En `montosEnTexto` agregar, sobre `sinSigno`: `for (const m of sinSigno.matchAll(/(?<![\d.,\-\/])(\d{1,3}(?:\.\d{3})+|\d{4,7})(?![\d.,\-\/]|\s*(?:km|kms|cc))/gi)) { const n = Number(m[1].replace(/\D/g, "")); if (!(n >= 1990 && n <= 2035)) out.push(n); }` (excluye años y números de parte con guion o barra). En `validarMensajeIA` agregar `if (/\d+\s*%|descuento|rebaja/i.test(t)) motivos.push("descuento_inventado")`.

### [importante] index.ts:129

Los filtros de pago, reserva, escasez y stock solo cubren las frases literales del ejemplo. Variantes comunes de las mismas faltas pasan la validación: PREGUNTA_PAGO (L129), CONFIRMA_PAGO (L130), ESCASEZ (L131), reserva solo por `/reserv/` (L158). No hay ningún control de afirmación de stock.

**Escenario:** Ejecutado, todos devuelven motivos []: "¿ya realizó la transferencia?", "¿ya hizo el pago?", "¿ya pagó?", "¿logró transferir?" (preguntar por el pago); "ya vimos su transferencia", "pago listo" (confirmar pago); "se lo guardo hasta mañana", "se lo aparto hasta el viernes", "se lo dejo separado" (reserva sin la palabra); "es la única que nos queda", "solo nos queda una" (escasez); "sí tenemos el parachoque disponible" sin repuesto asociado (stock inventado).

**Corrección:** Ampliar: PREGUNTA_PAGO con `|ya\s+(?:pag[oó]|transfiri[oó]|deposit[oó]|abon[oó])|(?:ya\s+)?(?:hizo|realiz[oó]|efectu[oó]|logr[oó]|alcanz[oó])\s+(?:a\s+)?(?:hacer\s+)?(?:el\s+|la\s+|su\s+)?(?:pago|transferencia|dep[oó]sito|abono|pagar|transferir)`; CONFIRMA_PAGO con `|(?:vimos|lleg[oó]|recib[ií])\w*\s+(?:su|el|la)\s+(?:pago|abono|transferencia|dep[oó]sito|comprobante)|pago\s+(?:listo|ok)`; reserva con `/reserv|se\s+l[oa]s?\s+(?:guardo|aparto|separo|dejo\s+(?:guardad|apartad|separad))/i`; ESCASEZ con `|(?:la|el)\s+[uú]nic[oa]\s+que\s+(?:nos\s+)?queda|(?:solo|s[oó]lo)\s+(?:nos\s+)?queda`. Agregar a `ctx` un `piezaDisponible` y rechazar `/s[ií]\s+(?:lo|la|los|las)?\s*tenemos|(?:sigue|est[aá])\s+disponible|en\s+stock|nos\s+queda/i` cuando sea false.

### [importante] index.ts:113

La detección de pieza eléctrica (`esElectrica` de agente.ts más `ES_ELECTRICA_TXT`) no reconoce muchas piezas eléctricas reales. La plantilla (`condicionCliente`, L297-299) les escribe "tiene 7 días de garantía" y no pasa por ningún validador. En el camino con IA, cuando no hay repuesto asociado, `electrica` (L472) depende solo de `lead.pieza_buscada` y el validador (L508) deja pasar "garantía".

**Escenario:** En v_repuestos hay 95 piezas vendibles (disponibles, precio fijado) no detectadas: electroventiladores, bombas de bencina, cuerpos de aceleración, ramales de motor, compresores de A/C. Ejecutado: lead con product_id de "Electroventilador Swift 1.2 japonés" (categoría Refrigeración) en cotizacion_enviada genera "...quedó en $94.990, original y tiene 7 días de garantía". En leads vencidos reales: "Panel de instrumentos (sinóptico)", "Cremallera alzavidrios con motor", "Kit aire acondicionado completo + botón A/C" dan electrica=false, así que un texto de IA con "garantía" pasa. Hoy solo 2 conversaciones tienen product_id: el caso de plantilla está latente, el de IA está activo.

**Corrección:** Ampliar `ES_ELECTRICA_TXT` con `electroventilador|ventilador|bomba de (?:bencina|combustible)|inyector|cuerpo de aceleraci[oó]n|ramal|arn[eé]s|alzavidrio|motor de arranque|fluj[oó]metro|compresor|aire acondicionado|limpiaparabrisas|panel de instrumentos|sin[oó]ptico|cierre centralizado|bocina|comando|chapa de contacto`. En L508 pasar `esElectrica: electrica || !r` (sin pieza confirmada en sistema no se le dio condición de venta, así que no puede hablar de garantía). Pasar también el mensaje de la plantilla por `validarMensajeIA` y, si falla, usar la variante sin condición de venta.

### [importante] index.ts:470

`precioFijado` (L470) y el texto que se le pasa a la IA (L483-486) no miran `r.estado`. A una pieza vendida o no disponible se le pasa "Estado: vendido. Precio fijado por Emir: $X" y el validador autoriza ese precio. La plantilla sí exige estado disponible (L307); el camino con IA no.

**Escenario:** Conversación con product_id apuntando a una pieza ya vendida (hay 53 vendidas y 5 no_disponible con precio fijado en v_repuestos). La IA redacta "el foco sigue disponible a $45.990" y `validarMensajeIA` devuelve ok (verificado con esElectrica=true y precioPermitido=45990). Queda un borrador que afirma stock y precio de algo que no está a la venta. Latente hoy: 0 conversaciones abiertas con pieza no disponible.

**Corrección:** L470: `const disponible = !!r && ["disponible","disponible_sin_publicar"].includes(String(r.estado ?? "")); const precioFijado = disponible && r!.precio_estado === "fijado" && r!.precio_final ? Number(r!.precio_final) : null;`. En L483-486, si `r && !disponible`: `"La pieza que se le cotizó YA NO está disponible (estado: " + r.estado + "): no afirme stock ni dé precio."`. Pasar `piezaDisponible: disponible` al validador (ver hallazgo de frases).

### [importante] index.ts:476

Se llama a la IA (Sonnet 5.5) para cualquier lead elegible aunque no haya conversación que leer. El prompt le pide "por qué no cerró, con evidencia del chat" y solo recibe la línea `(sin mensajes registrados...)` con `ultimo_mensaje`.

**Escenario:** Datos de producción: de los 117 vencidos, 67 no tienen ningún mensaje en crm_messages, el máximo es 2 mensajes por conversación (57 mensajes en total) y 106 no tienen last_inbound_at ni last_outbound_at. Con el cron cada hora (12 corridas, 6 llamadas) son hasta 72 llamadas pagadas al día para producir un diagnóstico sin base y un mensaje genérico equivalente a la plantilla; el motivo inventado puede terminar como loss_notes si se aprueba un cierre.

**Corrección:** L476: `const hayChat = c.msgs.some((m) => m.direction === "entrante" && (m.body ?? "").trim().length > 0); if (iaDisponible && hayChat) { ... } else d = { ...plantilla(), origen: "plantilla" };`. Como los que salen por plantilla ya no cuentan en `llamadas_ia`, agregar al inicio del bucle (L460) `if (trabajados >= MAX_PLANTILLA_POR_CORRIDA) break;` para no dejar toda la cola en una sola corrida.

### [importante] agente.ts:167

El freno falla abierto. `usoIAHoy` devuelve 0 ante cualquier error del RPC y `claudeJSON` (L246-247) llama igual a la API; `registrarUsoIA` (L206) solo escribe un console.warn. Sin la migración no hay medidor ni tope, y nada en la corrida lo deja visible.

**Escenario:** Verificado en producción: `agente_uso_hoy` y `agente_uso_registrar` no existen (pg_proc) ni la tabla agente_uso_ia. Si la función se despliega antes de aplicar 20261209_agente_uso_ia.sql, o si más adelante el RPC falla por permisos o por un error transitorio, el tope diario de 600.000 tokens no existe y el resumen de la corrida sigue diciendo ia: "disponible". El único límite real es el de 6 llamadas por corrida de seguimiento.

**Corrección:** Aplicar la migración ANTES de desplegar. En `usoIAHoy`: devolver `null` cuando hay error; en `claudeJSON`, si es `null`, usar de respaldo la suma de `tokens` de las filas de corrida de hoy en agente_tareas (`requiere_aprobacion = false`, `tokens > 0`, `created_at` desde las 00:00 de America/Santiago) y, si tampoco se puede leer, lanzar `TopeIAError`. Exportar el estado y anotarlo en el resumen de seguimiento (`medidor_ia: "ok" | "sin_migracion"`).

### [importante] index.ts:87

El tope dice medir "todos los agentes" (agente.ts L166) pero solo cuenta las llamadas que pasan por `claudeJSON` de una función desplegada con el agente.ts nuevo. radar-oportunidades llama a api.anthropic.com con su propio fetch y no registra ni consulta el medidor. catalogador-vision y estratega tienen su propia copia de agente.ts y siguen con la vieja hasta que se redesplieguen.

**Escenario:** El cron radar-oportunidades-cada-3h está activo y hace hasta 60 llamadas a claude-sonnet-5-5 por corrida (MAX_ITEMS_NUEVOS_POR_CORRIDA), 8 corridas al día: es el mayor consumidor de IA y queda fuera del tope y de v_gasto_ia. Si solo se despliega seguimiento-leads, el medidor mostrará únicamente el gasto de seguimiento y el freno nunca se activará por el gasto real.

**Corrección:** Redesplegar catalogador-vision y estratega con el agente.ts nuevo en el mismo cambio. En radar-oportunidades, antes del fetch de L87: `const { data: usados, error } = await supabase.rpc("agente_uso_hoy"); if (!error && Number(usados) >= TOPE) return null;` y después de leer la respuesta: `await supabase.rpc("agente_uso_registrar", { p_agente: "radar", p_modelo: body.model, p_entrada: u.input_tokens ?? 0, p_salida: u.output_tokens ?? 0, p_cache_lectura: u.cache_read_input_tokens ?? 0, p_cache_escritura: u.cache_creation_input_tokens ?? 0 })`. Corregir el comentario de agente.ts L166 mientras eso no esté hecho.

### [menor] index.ts:304

La plantilla mete `pieza_buscada` y `vehiculo_buscado` tal cual en el mensaje al cliente y ese texto no pasa por `validarMensajeIA`. En producción esos campos traen notas internas. Además, sin pieza, L320 escribe "de el repuesto".

**Escenario:** Con datos reales de leads vencidos (ejecutado): "Hola Juan, sobre Pieza S-Cross (ver chat) para Swift 2018 GLX gen nueva: ¿qué le falta para decidir?..." y "Hola Juan, para confirmarle (pieza de Suzuki Ignis, en audio) para Suzuki Ignis, ¿me manda la patente...". Otros valores presentes: "Culata/motor (detalle en audios)", "Módulo (según foto) Vitara 4x2", "Parachoques delantero y capot (tapabarro ofrecido)". 12 vencidos sin pieza reciben "sobre la cotización de el repuesto". La plantilla es la salida de todo lead cuando hay tope, falla de IA o descarte por validación.

**Corrección:** En `diagnosticoPlantilla` (L304-305): `const limpia = (s: string | null) => String(s ?? "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim(); const p0 = limpia(lead.pieza_buscada); const usable = !!p0 && !/ver chat|audio|seg[uú]n foto|detalle/i.test(p0); const pieza = usable ? " " + p0 : " el repuesto";` y lo mismo para `veh` (quitar además `/\bgen(?:eraci[oó]n)?\s+nuev[oa]\b/i`). En L320 usar `usable ? "de " + p0 : "del repuesto"`. Validar el resultado con `validarMensajeIA` y, si falla, usar la versión sin pieza ni vehículo.

### [menor] index.ts:552

Si después de una llamada pagada a la IA falla la escritura de la propuesta, solo queda una fila `error_lead`, que `resumirHistorial` ignora (L205). El lead no entra en espera y vuelve a ser de los primeros de la cola en la corrida siguiente, con otra llamada pagada.

**Escenario:** Fallo propio de una fila al insertar (por ejemplo un carácter \u0000 en el texto de la IA o del chat, que Postgres rechaza en text/jsonb). `anotarError` sí logra escribir, la corrida sigue, y cada hora se repite la llamada para el mismo lead sin producir nada: hasta 12 llamadas al día por lead, sin fin. El patrón de reintento ya se vio el 26-nov: 19 filas error_lead para 5 leads en medio día (esa vez sin costo, faltaba la clave).

**Corrección:** Incluir `error_lead` en la consulta de diagnósticos (L402: `.in("accion", ["diagnostico", "error_lead"])`) y en L205 tratarlo como diagnóstico con espera de 12 h. Limpiar `\u0000` de `d.mensaje` y `d.por_que_no_cerro` antes de `proponer`. Cortar la corrida si hay 2 errores de escritura seguidos.

### [menor] index.ts:26

`claudeJSON` ahora puede lanzar `TopeIAError` y ni catalogador-vision (L26, dentro del for sin try propio) ni estratega (estratega/index.ts L62) lo distinguen: cae al catch general, `fallarTarea` marca la corrida como error y responde 500.

**Escenario:** Día en que el tope ya se alcanzó cuando corre el catalogador o el estratega: la corrida queda como "error" en agente_tareas en vez de "omitida"; en el catalogador se pierde el resumen de las piezas ya leídas en esa corrida y los tokens gastados no quedan en la fila; el estratega no deja ni el dossier para pegar a mano, como sí hace cuando falta la clave.

**Corrección:** Importar `esTopeIA` en ambas. Catalogador: envolver la llamada en try/catch y, si `esTopeIA(e)`, hacer `break` y cerrar con `cerrarTarea(t, { resumen, leidas, propuestas, sin_numero: sinNumero, tope_ia: true }, { modelo: MODELO_RAPIDO, tokens }, "omitida")`. Estratega: si `esTopeIA(e)`, dejar el dossier igual que en la rama sin clave y cerrar como "omitida".

### [menor] index.ts:47

El presupuesto de tiempo deja la corrida al borde del límite de la función. Se puede empezar un lead a los 99,9 s (PRESUPUESTO_MS=100.000, L460) y esa llamada puede esperar 45 s más (TIMEOUT_IA_MS), más las escrituras finales: unos 147 s contra un límite de 150 s. `iniciarTarea` crea la fila de corrida con resultado "ok", así que una corrida cortada por la plataforma queda como "ok" sin salida ni duración.

**Escenario:** API lenta: varias respuestas de 30-40 s y la última llamada agota los 45 s. La plataforma corta la función antes de `cerrarTarea`: la fila revisar_vencidos queda en "ok" con salida vacía y no hay registro de cuántas llamadas se hicieron ni de qué quedó pendiente.

**Corrección:** Bajar a `PRESUPUESTO_MS = 60_000` y `TIMEOUT_IA_MS = 30_000` (peor caso cerca de 95 s).

## Migraciones SQL: listo con arreglos

### [importante] 20261209_cerrador_top5_sin_repetir.sql:183

cerrador_mensaje decide si una pieza es electrica solo por el nombre. Las piezas electricas que no calzan con la lista salen con la frase "original y tiene 7 dias de garantia" (linea 184 y 218). Comprobado en produccion: 57 piezas a la venta con precio fijado, de las categorias "Electrico y electronica" y "Opticos y focos", no se detectan como electricas (ej.: 775 Motor limpiaparabrisas Swift, 495 Inmovilizador SX4, 506 Bocina SX4, 68 Telecomandos Celerio, 204 Intermitente Celerio, 1371 Cinta de volante Audi). Tampoco se detectan en otras categorias: 2009 y 1412 Electroventilador, 478 Inyectores, 1418 Bomba de combustible, 2013 Compresor de A/C.

**Escenario:** Una conversacion en cotizacion_enviada queda vinculada (product_id) a la pieza 775 "Motor limpiaparabrisas Suzuki Swift 1.2 K12M", con precio fijado, primer toque. El borrador dice: "Quedo en $X, original y tiene 7 dias de garantia." Rompe la regla de nunca usar "garantia" en piezas electricas. Hoy no hay ningun caso vivo (solo 2 conversaciones tienen pieza vinculada y ninguna es de estas), pero aparece apenas se vincule una.

**Corrección:** Linea 183: usar tambien la categoria y ampliar la lista: electrica := public.es_electrica(pieza) or coalesce(p.category,'') ~* '(el[eé]ctric|electr[oó]nic|[oó]pticos|focos)' or pieza ~* '(foco|faro|[oó]ptico|neblinero|intermitente|fusible|m[oó]dulo|bcm|ecu|computador|airbag|radio|tablero|alzavidrio|bomba de (bencina|combustible)|electroventilador|inyector|inmovilizador|telecomando|bocina|parlante|antena|clockspring|climatizador|blower|actuador|compresor)'; (products.category existe). El mismo hueco esta en esElectrica de _shared/agente.ts linea 61-64 cuando no se le pasa categoria.

### [importante] 20261209_cerrador_top5_sin_repetir.sql:121

El tope de 2 seguimientos por cliente se cuenta por agente, no por cliente. El cerrador cuenta solo sus propios mensajes aprobados (agente = 'cerrador', linea 121). El seguimiento nuevo cuenta solo los suyos (seguimiento-leads/index.ts linea 396, .eq("agente","seguimiento")). Ademas el cerrador nuevo respeta los borradores vencidos o rechazados del seguimiento (linea 76), pero el seguimiento no respeta los del cerrador: solo los salta mientras estan pendientes.

**Escenario:** 76 conversaciones abiertas las ven los dos agentes (comprobado con v_leads). Caso 1: Emir aprueba 2 seguimientos del agente seguimiento a un chat en cotizacion_enviada; el cerrador calcula toques = 0 y propone "toque 1" y despues "toque 2": 4 seguimientos antes de proponer el cierre. Caso 2: los 61 borradores pendientes del cerrador vencen entre el 10-12 y el 12-12; si se enciende el cron de seguimiento (hoy esta apagado), vuelve a redactar para esos mismos chats sin esperar los 7 dias que promete la migracion.

**Corrección:** Linea 121: contar los dos agentes: where agente in ('cerrador','seguimiento') and accion = 'proponer_mensaje' and entidad_id = r.id::text and estado_aprobacion in ('aprobada','editada','ejecutada'). En seguimiento-leads/index.ts linea 396 cambiar .eq("agente","seguimiento") por .in("agente",["seguimiento","cerrador"]) para que el conteo de enviados y el enfriamiento de 7 dias incluyan al cerrador. No encender el cron seguimiento-leads-1h antes de esto.

### [importante] 20261209_cerrador_top5_sin_repetir.sql:35

La vuelta atras no esta en el repositorio. La linea 35 apunta a pendientes/rollback_cerrador.sql del scratchpad de la sesion, que es una carpeta temporal. Ningun archivo del repo tiene la definicion vigente de cerrador_revisar_h (la unica migracion con "46 hours" es esta misma). La migracion de uso de IA tampoco trae vuelta atras escrita.

**Escenario:** Se aplica la migracion, el contenedor se recicla y el cerrador nuevo da problemas: no queda de donde restaurar la funcion anterior. El archivo temporal hoy si sirve: lo compare y sus dos funciones dan los mismos md5 que produccion (010439614b626de946e1a8e322bb1871 y 31848d9896421bfcd5e2a83c673176ff).

**Corrección:** Antes de aplicar, copiar /tmp/claude-0/-home-user-autopartschile/054597e1-9d9a-52d5-af55-b5c0eaec5a1f/scratchpad/pendientes/rollback_cerrador.sql al repo fuera de migrations (ej. supabase/rollback/20261209_cerrador_top5_sin_repetir_rollback.sql), hacer commit y corregir la ruta de la linea 35. Deshacer el cerrador = ejecutar ese archivo completo (repone las dos funciones, no toca datos ni permisos). Deshacer el medidor sin borrar filas: revoke execute on function public.agente_uso_hoy(), public.agente_uso_registrar(text,text,bigint,bigint,bigint,bigint) from service_role; (la libreria lo trata como 0 usados y no registra). Quitarlo del todo, solo si Emir acepta perder el historial del medidor: drop view public.v_gasto_ia; drop function public.agente_uso_registrar(text,text,bigint,bigint,bigint,bigint); drop function public.agente_uso_hoy(); drop table public.agente_uso_ia;

### [menor] 20261209_agente_uso_ia.sql:14

El freno de gasto falla abierto y en silencio: si las funciones se despliegan antes de aplicar esta migracion, agente_uso_hoy da error, la libreria lo toma como 0 tokens usados (agente.ts lineas 169-171) y no hay tope ni registro. El orden de aplicacion es obligatorio y no esta escrito como paso.

**Escenario:** Se despliega seguimiento-leads con agente.ts nuevo y la migracion queda para despues: una corrida que se dispara gasta sin limite y v_gasto_ia no existe para verlo.

**Corrección:** Orden: 1) commit del rollback al repo. 2) Aplicar 20261209_agente_uso_ia.sql (solo agrega tabla, 2 funciones y vista; nada la llama todavia) y comprobar select public.agente_uso_hoy() = 0. 3) Aplicar 20261209_cerrador_top5_sin_repetir.sql ya corregida, lejos de las 13:40 UTC (cron cerrador-diario, lunes a sabado). Las dos migraciones son independientes entre si. 4) Recien entonces desplegar las funciones (agente.ts junto a index.ts, import "./agente.ts") y confirmar que aparece una fila en agente_uso_ia tras la primera llamada a la IA. Comprobado hoy con SELECT: los md5 del seguro de la linea 43-46 calzan con produccion, todas las tablas y columnas usadas existen, los valores de estado, etapa, categoria y direccion existen, no hay choque de nombres de variable con columnas, los precios de la vista calzan con la referencia de modelos, y las funciones nuevas quedan solo para service_role. Simulacion de hoy con la logica nueva: 76 conversaciones en etapa; fuera 5 por perdidas o cerradas, 3 gruas y 1 por el telefono [número excluido] (f14d5d7d); de las 68 restantes, 27 se tocaron hoy y 61 tienen borrador pendiente. Queda 1 candidata (31ba242c, precio cotizado 426) y cerrador_mensaje la descarta por precio raro: 0 mensajes y 0 cierres. Las 61 vuelven a ser elegibles el 17-12 (22), 18-12 (12) y 19-12 (27). Sin los filtros de repeticion, el orden daria: 3 de pago pendiente ($99.990, $39.990, $30.000), Motor K14B $1.550.000 y un lead caliente de $330.000; ningun telefono repetido.

### [menor] 20261209_cerrador_top5_sin_repetir.sql:119

El tope de 5 es por llamada, no por dia. Hay un segundo llamador que la cabecera no menciona: public.wa_auditoria_cerrar ejecuta public.cerrador_revisar_h(0) al cerrar una auditoria de WhatsApp, con 0 horas de silencio.

**Escenario:** El cron de las 13:40 UTC deja 5 borradores. Ese mismo dia se cierra una auditoria de WhatsApp: salen otros 5, y con p_horas = 0 pueden ser chats atendidos hace minutos. Desde el 27-11 solo ha corrido el cron, asi que hoy no ocurre, pero la via existe.

**Corrección:** En cerrador_revisar_h descontar lo ya propuesto hoy antes del bucle: declarar hechas int; select count(*) into hechas from agente_tareas where agente = 'cerrador' and accion in ('proponer_mensaje','proponer_cierre') and (created_at at time zone 'America/Santiago')::date = hoy; y en la linea 119 usar exit when hechas + n_msg + n_cierre >= tope;

### [menor] 20261209_cerrador_top5_sin_repetir.sql:192

El segundo toque repite el texto del primero en las etapas pago_pendiente, intencion_compra, lead_caliente, producto_reservado y las tres objeciones (lineas 192-213): solo la rama de cotizacion (linea 215) distingue p_toque = 0 de 1. Viene de antes, pero esta migracion vuelve a crear la funcion.

**Escenario:** Emir aprueba el toque 1 a un lead caliente ("sobre X que le cotizamos en $Y... ¿Lo sigue necesitando?"). Pasadas 46 horas el cerrador propone el toque 2 con el mismo texto, letra por letra. De los 67 mensajes posibles hoy, 21 estan en esas etapas.

**Corrección:** Antes de la linea 192 agregar: if p_toque = 1 and etapa in ('pago_pendiente','intencion_compra','lead_caliente','producto_reservado','objecion_precio','objecion_compatibilidad','objecion_calidad') then return jsonb_build_object('accion','enviar_mensaje','motivo','segundo toque: diagnosticar qué frena','etapa',etapa,'texto', hola || ' no quiero molestarle: ¿qué le frena con ' || pieza || ', el precio, el envío o la duda de si calza?','precio',precio,'pieza',pieza); end if;

### [menor] 20261209_agente_uso_ia.sql:149

La vista v_gasto_ia queda con todos los permisos por defecto para authenticated (insertar, modificar, borrar, etc.): la linea 149 solo los quita a public y anon. Comprobado: los permisos por defecto del esquema public dan arwdDxtm a authenticated en cada relacion nueva.

**Escenario:** Sin efecto practico hoy: la vista no es modificable y lee con los permisos de quien consulta, asi que un usuario que no es administrador ve 0 filas. Queda distinto de lo que dice la cabecera (solo lectura) y de como se dejaron las demas tablas internas.

**Corrección:** Linea 149: revoke all on public.v_gasto_ia from public, anon, authenticated; y dejar la linea 150 igual (grant select ... to authenticated, service_role).

## Reglas del negocio y textos: listo con arreglos

### [importante] index.ts:396

El seguimiento solo lee su propio historial (.eq("agente","seguimiento")), y el cerrador solo cuenta sus propios toques (migración línea 121) y su propia espera de 46 h (línea 96). El enfriamiento de 7 días y el tope de 2 seguimientos no se comparten entre los dos agentes.

**Escenario:** Verificado en producción: las 61 conversaciones con borrador pendiente del cerrador pasan los filtros del seguimiento. Cuando esos borradores venzan (10 al 12-dic) el cerrador espera 7 días, pero el seguimiento no ve nada propio y las vuelve a proponer en la corrida siguiente (22 ya tienen la próxima acción vencida hoy). Además, si Emir aprueba 2 toques del cerrador y rechaza su cierre, el seguimiento parte en enviados=0 y propone 2 mensajes más: 4 seguimientos al mismo cliente.

**Corrección:** index.ts línea 396: .in("agente", ["seguimiento","cerrador"]) en la consulta de propuestas, y que resumirHistorial cuente enviados y ultimaPropuesta de ambos. Migración línea 121: agente in ('cerrador','seguimiento'). Migración línea 96: t.agente in ('cerrador','seguimiento') and t.accion in ('proponer_mensaje','proponer_cierre').

### [importante] index.ts:304

Las plantillas pegan crm_conversations.pieza_buscada tal cual en el mensaje al cliente (index.ts 304 y 315-334; migración línea 181). Ese campo trae notas internas y precios que no son el precio fijado.

**Escenario:** 28 conversaciones abiertas tienen notas en pieza_buscada. Salidas reales de la plantilla (probadas): "Hola Juan, sobre Espejo der $140.000 + parasol der $39.990 + manilla techo para Ciaz 2018: ¿qué le falta para decidir?" y "para confirmarle ? (pidió fotos), ¿me manda la patente...". Otros valores vigentes: "(en audio)", "Renault (derivar)", "Caja de cambios (2da mala)", "Pieza S-Cross (ver chat)", "Foco trasero izq (pedido web #52)". El cerrador ya tiene borradores pendientes así en la cola.

**Corrección:** Limpiar antes de usar. TS: const limpia = (lead.pieza_buscada ?? "").replace(/\s*\([^)]*\)/g, "").trim(); const pieza = !limpia || /[$?#]|\d{5,}/.test(limpia) || limpia.length > 45 ? " el repuesto que nos consultó" : ` ${limpia}`. SQL línea 181: pieza := coalesce(p.name, nullif(btrim(regexp_replace(c.pieza_buscada, '\s*\([^)]*\)', '', 'g')), ''), 'el repuesto'); if p.id is null and (pieza ~ '[$?#]|\d{5,}' or length(pieza) > 45) then pieza := 'el repuesto que nos consultó'; end if;

### [importante] index.ts:308

El conteo de seguimientos enviados es de toda la vida y no se reinicia cuando el cliente responde (línea 211; migración línea 121). Además la plantilla revisa seguimientos >= 2 (línea 308) antes que clienteEscribioUltimo (línea 310).

**Escenario:** Probado: cliente con 2 seguimientos enviados en noviembre, respondió el 5-dic, el local contestó y quedó en silencio: decidirLead devuelve cierre_directo "2 seguimientos enviados sin respuesta" sin ningún seguimiento nuevo. Y si ese cliente escribe último y la IA no está (o su texto no pasa la validación), la plantilla propone "Cerrar como PERDIDO: 2 seguimientos sin respuesta" a un cliente que acaba de escribir. El cerrador hace lo mismo: toques >= 2 de antes lleva directo a cerrar_perdido con "Ya recibió 2 mensajes de cierre sin responder".

**Corrección:** Contar solo los enviados después del último mensaje del cliente: resumirHistorial(tareas, ultimoEntrante) con if (t.accion === "proponer_mensaje" && enviada && at > (ultimoEntrante ?? 0)) h.enviados++. Invertir el orden de las líneas 308 y 310. Migración línea 121: agregar and coalesce(decidido_at, created_at) > coalesce(r.last_inbound_at, '-infinity'::timestamptz).

### [importante] index.ts:329

El segundo seguimiento repite el mismo texto del primero en varias etapas. La variable `segundo` solo se usa en cotización e intención de compra; calificacion, necesidad_identificada, consulta_disponibilidad (línea 329), cotizacion_solicitada (331) y el caso por defecto (334) la ignoran. En cerrador_mensaje (migración líneas 192-213) pago_pendiente, intencion_compra, lead_caliente, producto_reservado y las tres objeciones ignoran p_toque.

**Escenario:** Probado: necesidad_identificada con 0 y con 1 seguimiento previo devuelve el mismo "para confirmarle Homocinética, ¿me manda la patente, el VIN o una foto del número de parte?". 75 de los 108 vencidos elegibles hoy están en calificacion o necesidad_identificada. En el cerrador, un lead en intencion_compra recibe como toque 2 el mismo texto que el toque 1.

**Corrección:** TS: justo después de definir `salida` (línea 316): if (segundo) return { etapa_real: "sin_respuesta", por_que_no_cerro: "primer seguimiento sin respuesta", accion: "enviar_mensaje", motivo_perdida: null, mensaje: salida, siguiente_contacto_horas: 72 }. SQL: después de la línea 191: if p_toque = 1 then return jsonb_build_object('accion','enviar_mensaje','motivo','segundo toque: salida fácil','etapa',etapa,'texto', hola || ' no le quiero insistir con ' || pieza || ': ¿lo sigue necesitando o lo dejamos hasta aquí?','precio',precio,'pieza',pieza); end if; y quitar el else de las líneas 225-228.

### [importante] 20261209_cerrador_top5_sin_repetir.sql:183

cerrador_mensaje decide si la pieza es eléctrica solo por el nombre, sin mirar la categoría. El seguimiento sí usa la categoría, así que los dos agentes dicen cosas distintas de la misma pieza.

**Escenario:** 71 repuestos disponibles con precio fijado de la categoría "Eléctrico y electrónica" quedan como no eléctricos en el cerrador: Motor limpiaparabrisas, Bocina, Telecomando, Cuadro de instrumentos / velocímetro, Inmovilizador, Cinta de volante (clockspring), Parlante, Panel de climatizador, Chapa de contacto con llave. Con cualquiera de ellos vinculado, el toque 1 dice "Quedó en $X, original y tiene 7 días de garantía".

**Corrección:** Línea 183: electrica := public.es_electrica(pieza) or pieza ~* '(foco|faro|[oó]ptico|neblinero|fusible|m[oó]dulo|bcm|ecu|computador|airbag|radio|tablero|sensor|alternador|motor de partida|bobina|alzavidrio|bomba de bencina)' or coalesce(p.category, '') ~* '(el[eé]ctric|electr[oó]nic)';

### [importante] index.ts:113

ES_ELECTRICA_TXT no incluye alzavidrio ni bomba de bencina, que la migración del cerrador (línea 183) y admin/promo-auto.js (línea 14) sí tratan como eléctricas. La plantilla (línea 298) y el texto que se le pasa a la IA (línea 482) usan "garantía" para esas piezas, y el validador (línea 157) no la rechaza porque esElectrica queda en false.

**Escenario:** 6 repuestos disponibles con precio fijado ("Bomba de Bencina Completa Original Suzuki Alto 800", categoría Combustible). Probado: "le recuerdo la cotización de Bomba de Bencina...: quedó en $49.990, original y tiene 7 días de garantía". También un lead sin pieza vinculada con pieza_buscada "Alzavidrio delantero": la IA puede escribir garantía y pasa.

**Corrección:** Línea 113: agregar |alzavidrio|bomba de bencina a ES_ELECTRICA_TXT. Dejar una sola lista compartida con la migración. Pendiente de decisión del dueño si electroventilador, motor de ventilador, inyector, cuerpo de aceleración e intermitente entran: hoy ninguno de los dos agentes los trata como eléctricos.

### [importante] index.ts:298

Los espejos reciben "tiene 7 días de garantía". El conocimiento cargado para el agente (conocimiento_para('seguimiento'), decisión del 1-dic) dice que los espejos se venden SIN garantía posventa y que en chats se dice "se revisa antes de la entrega". Mismo defecto en la migración línea 184 y en el texto a la IA (línea 482).

**Escenario:** 19 de los 31 espejos disponibles con precio fijado no calzan como eléctricos. Probado: "le recuerdo la cotización de Espejo retrovisor izquierdo manual Suzuki Alto: quedó en $49.990, original y tiene 7 días de garantía". Se promete una garantía que el negocio no da.

**Corrección:** TS condicionCliente: if (/espejo|retrovisor/i.test(nombre)) return esPiezaElectrica(nombre, categoria) ? "se prueba antes de la entrega y se le envía video" : "se revisa antes de la entrega"; y en la línea 480 pasar a la IA "Condición de venta: se revisa antes de la entrega. No uses la palabra garantía" para espejos. SQL línea 184: gar := case when electrica then 'se prueba antes de la entrega y se le envía video' when pieza ~* '(espejo|retrovisor)' then 'se revisa antes de la entrega' else 'tiene 7 días de garantía' end;

### [importante] index.ts:470

En el camino con IA el precio permitido no mira el estado de la pieza. precioFijado se arma solo con precio_estado = 'fijado', y a la IA se le pasa "Estado: vendido. Precio fijado por Emir: $X". El validador no tiene ninguna regla sobre stock. La plantilla sí exige estado disponible (línea 307).

**Escenario:** Lead vinculado a una pieza vendida o reservada (hay 53 vendidas con precio fijado). La IA escribe "sí lo tenemos, quedó en $84.990" y pasa la validación porque el monto coincide. También pasa "sí lo tenemos disponible y le sirve a su auto" sin ninguna pieza asociada (probado: motivos []).

**Corrección:** Línea 470: const disponible = !!r && ["disponible","disponible_sin_publicar"].includes(String(r.estado ?? "")); const precioFijado = disponible && r!.precio_estado === "fijado" && r!.precio_final ? Number(r!.precio_final) : null. En repuestoTxt, si r y no disponible: "La pieza asociada YA NO está disponible: no des precio ni digas que la tenemos". En validarMensajeIA agregar ctx.disponible y, si es false: if (/(?:sigue|est[aá]|queda|tenemos)[^.?!]{0,25}disponible|s[ií]\s+(?:lo|la|los|las)\s+tenemos|en\s+stock|nos\s+quedan?\b/i.test(t)) motivos.push("afirma_stock_sin_dato").

### [importante] index.ts:141

montosEnTexto solo reconoce precios con $, "pesos", "clp", "lucas" o "mil". Un monto con punto de miles y sin signo no se detecta, y tampoco un descuento en porcentaje.

**Escenario:** Probado: "Hola, el foco quedó en 45.000, ¿se lo envío?" devuelve motivos [] sin ningún precio permitido. "le puedo hacer un 10% de descuento si paga hoy" también pasa. La IA puede proponer un precio o descuento inventado y el borrador llega a la cola.

**Corrección:** Línea 141: aceptar el monto con punto de miles aunque no lleve moneda, salvo que siga una unidad: /(?<![\d.,])(\d{1,3}(?:\.\d{3})+)(?![\d.,])(?!\s*(?:km|kms|kil[oó]metros|cc|rpm))/gi. En validarMensajeIA agregar: if (/\d+\s*%|descuento|rebaja/i.test(t)) motivos.push("descuento_sin_autorizar").

### [importante] index.ts:129

PREGUNTA_PAGO y CONFIRMA_PAGO cubren pocas formas. No detectan "¿ya pagó?", "¿ya hizo la transferencia?", "ya nos llegó su transferencia" ni "transferencia recibida".

**Escenario:** Probado, las cuatro frases devuelven motivos []: "Hola Juan, ¿ya pagó el foco o le falta algo?", "¿ya hizo la transferencia?", "ya nos llegó su transferencia, mañana despachamos", "transferencia recibida, gracias". Rompen la regla de no preguntar por el pago ni confirmarlo.

**Corrección:** Línea 129: sumar |ya\s+(?:pag[oó]|transfiri[oó]|abon[oó]|deposit[oó]|(?:hizo|realiz[oó])\s+(?:el|la|su)\s+(?:pago|transferencia|abono|dep[oó]sito)). Línea 130: sumar |(?:pago|abono|transferencia|dep[oó]sito)\s+(?:recibid[oa]|confirmad[oa]|acreditad[oa])|(?:nos\s+)?lleg[oó]\s+(?:su|el|la)\s+(?:pago|abono|transferencia|dep[oó]sito)|ya\s+(?:tenemos|recib[ií](?:mos)?)\s+(?:su|el|la)\s+(?:pago|abono|transferencia|comprobante).

### [menor] index.ts:158

El validador solo bloquea la raíz "reserv" y tres fórmulas de escasez. No ve los sinónimos de reservar ni "es la única que tenemos", que el conocimiento del negocio permite solo con stock 1 y a la IA no se le pasa el stock.

**Escenario:** Probado, motivos []: "se lo guardo hasta mañana sin compromiso", "se lo dejo apartado hasta el viernes", "es la única que tenemos y se va rápido".

**Corrección:** Línea 158: if (/reserv|se\s+l[oa]s?\s+(?:guardo|aparto|separo|dejo\s+(?:guardad|apartad|separad))|l[oa]s?\s+(?:guardamos|apartamos|separamos)/i.test(t)) motivos.push("ofrece_reserva"). Línea 131: sumar |[uú]nic[oa]s?\s+que\s+(?:tenemos|queda|nos\s+queda)|se\s+va\s+r[aá]pido.

### [menor] index.ts:127

TUTEO no incluye las formas verbales de tú más comunes en mensajes de seguimiento.

**Escenario:** Probado, motivos []: "Hola, ¿pudiste verlo? Cualquier cosa me avisas."

**Corrección:** Línea 127: agregar a la lista pudiste|viste|alcanzaste|avisas|dices|cuentas|confirmas|escribes|podr[ií]as|prefieres|deseas|eres|vas|tuy[oa]s?.

### [menor] index.ts:166

Falsos positivos del validador. "de nuevo" y "nuevamente" pasan bien, pero "nueva generación" y "Año Nuevo" se rechazan como dice_nuevo, y "80 mil km" se rechaza como precio (línea 142).

**Escenario:** Probado: "sobre el parachoque del Swift 2018 nueva generación" da dice_nuevo; "¿retomamos después de Año Nuevo?" da dice_nuevo; "el motor tiene 80 mil km" da precio_sin_dato. Hay 2 conversaciones abiertas con vehículo "Swift 2018 GLX gen nueva" y un repuesto "Motor 1.4 K14B nueva generación": cada llamada a la IA que nombre el auto se paga y se descarta. La plantilla, que no se valida, sí escribe ese texto.

**Corrección:** Línea 166: ampliar el replace previo a /(?:^|[^a-záéíóúüñ])(?:de\s+nuevo|a[ñn]o\s+nuevo|nuev[oa]\s+generaci[oó]n|gen(?:eraci[oó]n)?\.?\s+nuev[oa])(?![a-záéíóúüñ])/gi. Línea 142: agregar (?!\s*(?:km|kms|kil[oó]metros)) después de (?:lucas|mil(?:\s+pesos)?).

### [menor] index.ts:319

"le recuerdo la cotización de X: quedó en $precio_final" usa el precio fijado de hoy, no el que se cotizó (crm_conversations.precio_cotizado, que el seguimiento no lee). El cerrador hace lo contrario: prioriza precio_cotizado (migración línea 182). Los dos agentes pueden dar precios distintos para el mismo lead.

**Escenario:** Fila real: conversación con precio_cotizado 79.990 vinculada a un foco con precio fijado 84.990. Hoy está en venta_perdida, así que no se propone, y solo hay 1 conversación abierta vinculada a un repuesto. En un lead vivo igual, el seguimiento diría "quedó en $84.990" a quien se le cotizó $79.990.

**Corrección:** Línea 392: agregar precio_cotizado al select y a Conv. En la plantilla, si conv.precio_cotizado > 0 y es distinto de r.precio_final, usar el texto sin precio (línea 320) y avisar en la propuesta a Emir: "precio cotizado $A distinto del fijado $B".

### [menor] index.ts:239

decidirLead no excluye chats con estado cerrado (crm_chat_statuses.is_closed: cerrado, spam, duplicado, archivado), duplicate_of, categoria_wa venta_cerrada o chat_cerrado, ni grúa escrita en vehiculo_buscado. La migración del cerrador sí los excluye (líneas 81-87).

**Escenario:** Hoy hay 0 filas vencidas en esos casos. Un chat marcado spam o duplicado con etapa abierta y próxima acción vencida recibiría un borrador del seguimiento.

**Corrección:** Línea 392: agregar chat_status, categoria_wa, duplicate_of, vehiculo_buscado al select. En decidirLead: saltar si conv.duplicate_of, si chat_status está en ["cerrado","spam","duplicado","archivado"], si categoria_wa está en ["venta_cerrada","chat_cerrado"], y probar /gr[uú]a/ también contra vehiculo_buscado.

### [menor] 20261209_cerrador_top5_sin_repetir.sql:177

cerrador_mensaje no descarta piezas reservadas: part_status = 'reservada' o reservado_para con valor, que v_repuestos muestra como 'reservado'.

**Escenario:** Hoy hay 0 piezas reservadas. Cuando una pieza quede reservada con abono de un cliente, a otro lead vinculado a ella se le propone "el repuesto sigue disponible a $X".

**Corrección:** Línea 177: agregar dentro del paréntesis or p.part_status = 'reservada' or p.reservado_para is not null.

### [menor] index.ts:214

La espera después de un seguimiento enviado la fija la IA (siguiente_contacto_horas) con mínimo 12 h. La regla es 24 h y 72 h.

**Escenario:** La IA devuelve 12 en el primer seguimiento: el segundo se propone 12 h después de enviado el primero. Devuelve 24 en el segundo: el cierre directo se propone a las 24 h en vez de 72 h. La plantilla sí usa 24 y 72.

**Corrección:** Línea 214: const horas = enviada && t.accion === "proponer_mensaje" ? Math.max(horasEspera(t.salida?.diagnostico?.siguiente_contacto_horas), 24) : horasEspera(...); y en decidirLead exigir ahora - h.ultima.at >= 72 * HORA antes del cierre por "2 seguimientos enviados".

### [menor] agente.ts:253

El conocimiento que se antepone al prompt como "manda sobre cualquier suposición tuya" contradice las reglas duras del seguimiento. Trae como ejemplo de cierre "¿te la reservo?" y "¿retiras o te la envío?", "te aviso apenas entre un auto", cinco menciones a autopartschile.cl y permite "Es la única que tenemos" con stock 1.

**Escenario:** Leído de conocimiento_para('seguimiento') en producción (6.120 caracteres). Si la IA sigue esos ejemplos, el validador rechaza por ofrece_reserva o tuteo y la llamada se paga igual para terminar en plantilla. "Es la única que tenemos" no la detecta el validador.

**Corrección:** En SYSTEM de index.ts (después de la línea 98) agregar: "- Si el CONOCIMIENTO DEL NEGOCIO trae ejemplos con tuteo, con '¿te la reservo?', con 'es la única que tenemos' o con autopartschile.cl, no los uses: mandan estas REGLAS DURAS." Aparte, corregir ese texto en la tabla de conocimiento (cambio de datos que debe autorizar el dueño).
