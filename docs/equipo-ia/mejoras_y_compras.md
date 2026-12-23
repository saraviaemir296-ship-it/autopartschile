# Plan de mejoras por rondas y compras útiles · Desarmaduría Saravia (26-nov-2026)

Canaliza todo lo conversado en los chats: oficina IA, caja, inventario, GEO, Diseñador, precio de mercado, WhatsApp, anuncios, empleados. Cada ronda se apoya en la anterior. Nada aquí tiene números inventados: donde no hay dato, se dice.

## Lo que solo Emir puede hacer (26-nov, noche) · todo lo demás lo hacen los agentes

**Hoy, en el PC (10 minutos):**
1. Claude en Chrome → prompt de grupos (cola de 155 publicaciones). Ver `docs/equipo-ia/publicar_cola_grupos.md`.
2. Claude en Chrome → prompt de WhatsApp (clasificar chats). Página `/admin/wa-auditoria.html`. Si WhatsApp Web pide QR, escanearlo una vez desde el celular.
3. Centro de Mando → "Activar avisos" desde el celular.

**Respuestas cortas (se contestan en el chat y el agente las carga):**
- 4 ventas de caja sin pieza clara: foco trasero SX4 $25.000 (04-11); asientos + vidrio + brazo + gomas Swift $140.000 (16-11); 2 cajas Celerio a Bolivia $600.000 (¿CAJA-SUZ-K10B-3MT3 y CELAZ-013?); kit de encendido "Celerio negro" $122.500 (¿el CEL12 es negro?).
- Mirando los autos: dirección y frenos traseros de SX4 blanco, SX4 negro, Tracker, Ciaz y 208; frenos traseros del Swift 1.4 plata; tracción del SX4 blanco.
- Costo de compra de 14 autos: CEL-K10B-MT, ALT1423, OPT1115, CEL0814, DZI1724, CEL1523, SX4-M16A-06-15, SWI1723, SCR1721, CEL0813, CEL12, CELAZ, CIAZ18-PLATA, SWIFT-K12M-GRIS.
- Grupos de Facebook de Audi y Peugeot (37 piezas aprobadas sin grupo).
- 8 rebajas por antigüedad (-10 % a 60-89 días, -20 % a 90+): aprobar o no.
- Motor K12M (SWK12M18-100), pausado en Mercado Libre por el vendedor: ¿sigue disponible?

**Cuentas y claves (por seguridad, solo el dueño):**
- `ANTHROPIC_API_KEY` en Supabase → Edge Functions → Secrets.
- Mercado Libre: permiso de búsqueda para la app; 2 publicaciones en revisión piden corrección (Tablero Celerio MLC2416457321, Radiador calefacción SX4 MLC2416469955).
- Meta (WhatsApp por API): app + `META_APP_SECRET` + verificación. No urgente: la clasificación por Chrome funciona sin esto.

**Trabajo físico:** fotos (1.124 piezas disponibles sin foto, incluidas las 156 del Kia Optima recién listadas), reels de los autos (10 posts listos en Aprobaciones), ubicación física.

**Resuelto por el agente el 26-nov:** 30 de 33 publicaciones de Mercado Libre "pausadas" estaban activas (registro corregido); homocinética del Swift marcada vendida (pedido web #57 = caja 21-11); 4 ventas de caja cerradas porque la pieza ya figuraba vendida o era de otro auto; Kia Optima: 156 piezas listadas (sin precio, no públicas); datos técnicos de Celerio rosado, Audi A4 gris, SX4 rojo y caja de 7 autos completados.

## Cómo queda la operación simple (para empleados)

- **/admin/hoy.html** es la única pantalla que necesita un empleado. Cinco listas en lenguaje simple: responder a clientes (botón WhatsApp + Listo), publicar hoy (copiar texto, abrir imagen, marcar publicada), sacar fotos (las piezas más valiosas sin foto, con botón Abrir ficha), buscar número de parte, despachar. Sin IA a la vista: la IA está detrás.
- **/admin/equipo-ia.html** (Centro de Mando) es del jefe: aprobaciones, caja, mente maestra, oficina. La cola bajó de 365 a 28 porque se sacaron de ahí los precios de piezas que no están activas en la web.
- Hoy solo existe tu cuenta de administrador. Para que un empleado entre a "Hoy" hay que crearle usuario y agregarlo a la tabla `admins`, y eso le da acceso a todo el admin. Ronda 2: rol "empleado" con permisos acotados (ver abajo).

## Ronda 1 · esta semana, sin gastar (destraba todo lo que ya está construido)

1. Cargar en Supabase → Edge Functions → Secrets: `ANTHROPIC_API_KEY`, los 3 de Meta (`META_APP_SECRET`, `META_PAGE_ACCESS_TOKEN`, `META_VERIFY_TOKEN`) y los 4 de WhatsApp (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`). Con eso corren solos: Seguimiento, Estratega, Messenger/Instagram al CRM, y el bot de WhatsApp.
2. WhatsApp: decidir entre coexistencia (app + API con el mismo número) o número nuevo para la API. La tarea `activar_bot_whatsapp` tiene los pasos.
3. Tocar "Activar avisos" en el Centro de Mando desde tu celular (hoy nadie recibe las notificaciones).
4. Pedir a Mercado Libre el permiso de búsqueda para la app (hoy responde "forbidden"); sin eso no hay precio de mercado automático.
5. Fotos: 927 piezas disponibles no tienen foto. Meta realista: 30 fotos por empleado por día desde "Hoy → Sacar fotos", partiendo por las más caras. En un mes son 600.
6. Número de parte: 615 piezas sin OEM. Misma rutina: 20 por día desde "Hoy → Buscar número de parte".
7. Cargar el costo de compra de los 21 autos antiguos (hoy solo 7 lo tienen): sin eso no se sabe qué desarme rinde.
8. Revisar las 8 ventas de caja con dos candidatos y las 4 consultas "sin stock" que quedaron para ti.

## Ronda 2 · próximas 2 a 3 semanas

1. **Rol "empleado"**: usuarios con acceso solo a "Hoy", Diseñador y fichas de producto (fotos, N° de parte, ubicación), sin ver caja, precios de costo ni aprobaciones. Se hace con una tabla de roles y políticas RLS; medio día de trabajo.
2. **Ubicación física de cada pieza**: estantes y cajas con código (A1, A2…) y el campo `ubicacion_fisica` lleno al ingresar. Es lo que convierte "¿la tenemos?" en "está en B3" en 10 segundos.
3. **Ingreso de auto en el mismo día**: foto + número de parte + precio sugerido para las 20 piezas de más valor del auto el día que entra. El Ingreso de vehículo ya genera la lista; falta la rutina humana.
4. **Anuncios con destino WhatsApp** y solo "desarme completo" (dato real: $175–$543 por conversación contra $998–$1.163 en pieza suelta). Pausar piezas sueltas.
5. **Ofertas de lote del mismo auto** (prueba con el Swift K12M gris: 210 piezas, 11 vendidas): reserva 24 h y foto real en 1 hora. Tú fijas precio y descuento.
6. **Conciliación caja ↔ web diaria** en el Cierre del día: ventas de la web que no estén en la caja y ventas de caja que no bajaron stock. Ya existen las piezas; falta mostrarlas juntas en el cierre.
7. **Contenido de desarmes en Instagram**: cada auto que entra = 1 reel de 20 segundos "llegó un X, qué piezas hay". Es lo que más conversaciones trae por peso; cuesta cero.

## Ronda 3 · 1 a 2 meses

1. **Recepcionista con IA en WhatsApp**: con la clave de Anthropic, el bot entiende mensajes libres ("tengo un swift 2015 y me falla la bomba de bencina"), extrae marca/modelo/año/pieza y cotiza solo cuando el precio está fijado. Hoy responde lo informativo y deriva el resto.
2. **Compatibilidad por patente**: el cliente manda la patente y el sistema saca marca/modelo/año (hay servicios chilenos de consulta de patente; hay que contratar uno). Reduce el 50 % de las preguntas.
3. **Red de desarmadurías** (solicitudes #ID entre desarmadurías): ya está diseñado; falta elegir la fuente (grupo de WhatsApp / formulario).
4. **Importación OEM guiada por demanda sin stock**: la lista "lo que piden y no hay" alimenta el próximo pedido a India. El agente Importaciones ya la arma.
5. **Tiempo de respuesta medido**: con WhatsApp en el CRM se mide cuánto tarda cada respuesta; meta: menos de 15 minutos en horario.
6. **Grúas Saravia dentro de la misma oficina**: hoy vive en otro proyecto; unificar leads y caja.

## Ronda 4 · 3 a 6 meses

1. **Precio por antigüedad**: a los 60 y 90 días en stock, el sistema propone bajar el precio (tú apruebas). Hoy hay 223 piezas con más de 60 días ($28,1 M a precio de venta).
2. **Programa de referidos y clientes recurrentes**: talleres y mecánicos que compran seguido; lista propia (Dan Kennedy: la lista es el activo).
3. **Clientes B2B (talleres)**: precio mayorista con mínimo de compra; es la vía de volumen que la web no da.
4. **Exportación**: ya vendiste 2 cajas de cambio a Bolivia ($600.000). Medir cuántas consultas vienen de fuera de Chile antes de invertir.
5. **Margen real por desarme**: costo del auto + horas de desarme + ventas; decide qué autos comprar. Depende de la ronda 1 (costos cargados).

## Auditoría del 1-dic: qué hacer y en qué orden

No hace falta otra auditoría: ya encontró suficiente. Lo que falta es cerrar lo encontrado. El orden va por plata en riesgo y plata que se pierde.

1. **No vender lo que ya no está (10 min de Emir).** Hay 7 ventas de caja que no descontaron stock y 4 pares de piezas duplicadas. 22 de esas piezas siguen visibles en la web (y en el catálogo de Meta) como disponibles. En Mercado Libre ya están pausadas. Si alguien paga una que ya se vendió, hay que devolver la plata y el cliente se pierde. Basta con responder "vendida / sigue / es la misma" por cada una:
   - homocinéticas 1985/1986 · cajas Bolivia 280/104/192 · kit encendido 67/132
   - puertas y vidrios Swift 804/805/954/825/820 · block Celerio 299/300 · frontal 374
   - duplicados 120/121/122, 138/151, 124/156 y 283/511
2. **Stock escondido = ventas perdidas gratis (OK para subir código a la web).**
   - El catálogo corta en 1.000 piezas y deja 53 fuera.
   - 744 fichas le dicen a Google "preventa" en vez de "en stock".
   - "Relacionados" muestra piezas vendidas.
   - Además, activar los Celerio (4, 31, 32, 33) y el Santa Fe (45) suma 259 piezas: decide Emir.
3. **Limpieza de datos sin riesgo (decir "parto ya").** Garantías con texto disparejo (150), "Compatibilidad: ." vacía (18), "N° de parte: verificar" (6), código de vehículo cruzado (517), descripciones pobres (104) y duplicadas (22).
4. **SEO de fondo (después).** Taxonomía de 13 categorías, páginas de vehículo vacías, sitemap con URL que redirige, imágenes webp y JSON-LD.

Lo que más plata mueve hoy no es código:
- **La cola de Facebook:** 1.884 publicaciones listas, cero publicadas, porque el agente de Chrome no se ha corrido.
- **Las fotos:** 745 piezas sin foto.

Diez minutos con el agente de Chrome valen más que todo el punto 4.

## Compras: la mejor opción en precio, calidad y utilidad (1-dic-2026)

Precios = referencias vistas el 1-dic en tiendas chilenas (Mercado Libre, Falabella, Lider, Easy, Sodimac, Paris). Cambian seguido: confírmelos al cotizar. "Cotizar" = no encontré un precio chileno confiable y no lo invento.

### Comprar ya, en este orden

| # | Qué | Modelo recomendado | Precio referencia | Por qué esta y no otra |
|---|---|---|---|---|
| 1 | Impresora de etiquetas | **TSC TE200** (203 dpi, transferencia térmica y térmica directa, USB) | $216.000–$237.000 (Mercado Libre) | Usa cinta de **300 m**. Las Zebra ZD220t/ZD230t, aunque cuestan igual o más, solo aceptan cinta de **74 m**: cambio de cinta 4 veces más seguido y más caro por etiqueta. La Xprinter XP-TT426B también usa 300 m, pero tiene menos soporte en Chile y no encontré precio chileno. La TE210 ($269.000–$274.000) solo agrega red: no hace falta si va por USB al PC. |
| 2 | Cinta (ribbon) | **Cera-resina**, 300 m, núcleo 1", tinta afuera (outside); ancho **64–65 mm** | Cotizar | Cera sola no se pega bien al polipropileno y se borra con grasa. Con 64–65 mm (un poco más ancha que la etiqueta de 60) se gasta casi la mitad que con la de 110 mm. Si no hay de ese ancho, la de 110 mm también sirve. |
| 3 | Etiquetas | **Polipropileno blanco para transferencia térmica**, 60×40 mm, adhesivo permanente, 1 columna, núcleo 1" (diámetro del rollo hasta 127 mm) | Cotizar | Es el tamaño que ya imprime `/admin/etiquetas.html`. Pedir que diga "para transferencia térmica", no "térmica directa". En piezas con grasa, limpiar con desengrasante antes de pegar, o pegarla en una tarjeta colgada con amarra. |
| 4 | Estanterías | Estante metálico 5 niveles 90×40×180 cm, **200 kg por nivel** | $28.000–$50.000 c/u (Sodimac, Easy) | Sin estante numerado, la etiqueta con ubicación no sirve. Fijarse que diga "por nivel", no carga total. Partir con 4. |
| 5 | Banco de prueba eléctrico | Multímetro digital + caimanes con fusible + una batería 12 V del propio stock | $7.000–$9.000 el multímetro (Sodimac) | Con eso se prueban y graban en video alzavidrios, electroventiladores, focos, bombas y sensores sueltos: es la política "se prueba antes de la entrega". Un probador de batería/alternador ($66.000, Easy) solo prueba el alternador montado en un auto andando: no sirve para piezas sueltas. |
| 6 | Celular para WhatsApp Business | **iPhone 12 de 128 GB**, usado o reacondicionado con garantía | $285.000–$328.000 reacondicionado (Lider, Falabella) | Sirve doble: número del negocio fijo en el local y cámara buena para fotos de piezas. Más barato aceptable: iPhone 11 de 128 GB (cotizar). No el 12 mini (batería chica). WhatsApp pide iOS 15.5 o más; el iPhone 11 o 12 lo cumple con años de margen. |
| 7 | Fotos | Fondo blanco de tela o vinilo de 2×3 m + 2 luces LED con softbox y trípode; caja de luz de 60 cm solo para piezas chicas | Caja de 60 cm hasta $72.990 (Falabella); kit de luces: cotizar | Las piezas grandes (puertas, parachoques, motores) no caben en una caja de luz. Con fondo parejo y buena luz, el recorte PNG queda perfecto a la primera. |
| 8 | Pesa | Pesa digital de 150 kg con visor | $6.490–$12.990 (Easy, Sodimac) | Para cotizar el envío basta con kilos enteros. Una balanza industrial de plataforma cuesta 10 veces más y hoy no se justifica. |

### Antes de pagar el iPhone usado (si falla una, no se compra)

1. **iCloud:** "Buscar mi iPhone" desactivado y teléfono borrado delante de usted. Si queda con la cuenta del dueño anterior, es un ladrillo.
2. **IMEI** (marcar `*#06#`): consultarlo en el sitio de la SUBTEL para ver que no esté bloqueado por robo.
3. **Batería:** Ajustes → Batería → Estado, **85 % o más**.
4. **Liberado:** Ajustes → General → Información → "Bloqueo del operador: sin restricciones de SIM".
5. **Piezas originales:** Ajustes → General → Información → "Historial de piezas y servicio" sin avisos de pantalla o batería no original.
6. **Bandeja de chip física.** Los iPhone 14 o más nuevos traídos de EE. UU. solo usan eSIM.
7. **Boleta y garantía** de al menos 3 meses. Ripley advierte que los reacondicionados no tienen garantía legal: vale la del vendedor.

### Después (no ahora)

| Qué | Por qué esperar |
|---|---|
| Impresora común | La TSC TE200 también imprime etiquetas de envío de 10×15 en rollo térmico directo. Una láser (Brother HL-1212W, $69.990–$89.990) solo si hay que imprimir hojas A4 seguido. |
| Escáner OBD2 (Autel AL539 ~$114.000, Thinkcar BD6 ~$92.000) | Sirve para revisar autos que llegan andando; para vender piezas sueltas aporta poco. |
| Material de embalaje (film, cartón, esquineros) | Comprar al por mayor cuando haya volumen de envíos; cotizar. |
| Crédito de API de Anthropic | Es pago por uso, no una compra fija: partir con una carga chica y medir una semana. |
| Servicio de consulta de patente | Ronda 3. |

## Lo que NO comprar todavía

- Más autos hasta recuperar el costo de los 7 cargados ($4.400.000; recuperado registrado 0).
- Software de gestión aparte: todo ya vive en una base; comprar otro sistema desparrama de nuevo.
- Anuncios de piezas sueltas.

## Recotización del 22-dic-2026 (SV-0348)

Todos los precios salen de lo que muestra el buscador. No se pudo abrir la ficha de ninguna tienda porque la red de la sesión las bloquea, así que **confirma el precio y el stock abriendo el enlace antes de pagar**. Ningún total incluye despacho. En la caja no aparece ningún gasto de equipamiento desde el 20-nov; si ya compraste algo, sácalo de la lista.

| Ítem | Mínimo | Recomendado | Comentario |
|---|---|---|---|
| Impresora TSC TE200 | $216.300 | $216.300 | Igual que el 1-dic. Acepta ribbon de 40–110 mm × 300 m, núcleo 1", tinta afuera, y etiquetas de hasta 112 mm de ancho. |
| 2 ribbons cera-resina 110×300 | $54.660 | $54.660 | No encontré de 64–65 mm con precio. Confirmar núcleo 1" y tinta afuera. |
| 6 rollos de etiqueta PP 60×40 (1.000 c/u) | $49.668 | $49.668 | Mundo Etiquetas ($6.956 + IVA). Ojo: la de Valte "S2" trae 2 etiquetas a lo ancho; si cada una mide 60 mm de ancho, no cabe en la TE200. |
| Lector Code128/QR | $27.593 | $161.738 | KC-8001 / Zebra DS2208 con soporte. |
| 4 estantes de 5 niveles, 200 kg por nivel | $111.960 | $139.960 | Acero de 0,6 mm. Para cajas de cambio y culatas conviene un rack industrial (no cotizado). |
| Multímetro | $6.990 | $14.569 | Truper MUT-830 / UNI-T UT33C+. |
| iPhone 12 de 128 GB reacondicionado | $229.990 | $269.990 | Reuse, 13 meses de garantía; varios modelos agotados. |
| Luces con softbox (×2) | $39.980 | $76.990 | El fondo blanco con soporte no tiene precio publicado. |
| Caja de luz de 60 cm | $49.990 | $109.900 | |
| Pesa de 150 kg | $34.990 | $44.991 | |
| Embalaje (film, burbujas, cinta con dispensador) | $29.904 | $46.970 | |
| **Total** | **$852.025** | **$1.185.736** | |

**Antes de pagar:** pide cotización a valte.cl y a mundoetiquetas.cl por: ribbon de 64–65 mm × 300 m de núcleo 1" con tinta afuera, etiqueta PP 60×40 con 1 etiqueta a lo ancho, el diámetro del rollo (127 mm o menos) y si conviene resina por la grasa.

## Kit esencial económico (23-dic-2026, pedido de Emir: "busca algo más económico")

Los precios salen del buscador (†), sin confirmar en la ficha ni el stock: abre cada enlace antes de pagar.

| Ítem | Opción | Precio | Qué se pierde |
|---|---|---|---|
| Impresora | Xprinter XP-420B térmica directa 203 dpi USB (Mercado Libre / Sodimac) | $79.990† | No usa ribbon; la etiqueta dura menos con grasa y sol. También imprime etiquetas de despacho 100×150. |
| Etiquetas | 5 rollos térmicos 60×40 de 800 u (Lider) | $9.980† | Papel, no sintético. Confirmar núcleo y diámetro. |
| Protección | Bolsas ziploc 8×12 (100) + amarras (100) | $4.440† | La etiqueta va en la bolsa colgada de la pieza, no pegada sobre la grasa. |
| Lector | El celular lee el QR | $0 | Más lento en el mesón. El lector láser 1D barato NO lee QR. |
| Estantes | 2 ProChef acero 90×40×180, 5 bandejas metálicas, 875 kg total (Lider) | $51.980† | Se parte con 2. Descartados los de repisa MDF. |
| Multímetro | El mismo | $6.990 | — |
| Luz | 2 reflectores LED 50 W (Sodimac) | $21.980† | Sin trípode ni difusor. |
| Fondo | 2 cartones pluma blancos 60×40 | $7.000† | Se ensucian; las piezas grandes, contra una pared blanca. |
| Celular | El que ya tienen | $0 | Se saca el iPhone (−$229.990). |
| Pesa | Colgante digital 300 kg | $17.680† | Necesita gancho; incómoda con cajas. |
| Embalaje | 6 cintas 48 mm + film stretch | $10.214† | Sin cajas. |
| **Total kit esencial** | | **$210.254†** | Antes: mínimo $852.025, recomendado $1.185.736. |

Opcionales: 2 estantes más ($51.980†), lector QR USB ($14.680†), caja de luz chica ($12.990†), fondo PVC lavable ($13.545†), 25 cajas ($11.990†). Con todo: $315.439†.

Si solo hay $200.000: 1) impresora + etiquetas + bolsas ($94.410); 2) 2 estantes + luces + fondo ($80.960); 3) pesa ($17.680). Total $193.050.
