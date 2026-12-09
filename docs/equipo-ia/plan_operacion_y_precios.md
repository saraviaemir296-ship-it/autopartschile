# Plan de operación y precios · procedimientos y reglas

Versión del 9-dic-2026. Este documento tiene solo procedimientos y reglas. No tiene cifras de ventas, costos de autos, montos de inventario ni datos de clientes: el repositorio es público.

Reglas fijas que este documento no cambia:

- Los precios los cambia solo Emir. Todo porcentaje aquí es **propuesta** hasta que él lo apruebe.
- Nunca se inventa precio, stock, compatibilidad ni número de parte.
- Piezas eléctricas o electrónicas: nunca la palabra "garantía". Se prueban antes de la entrega y se envía video.
- Mecánicas, carrocería e interior: 7 días de garantía de funcionamiento desde la entrega.
- Nunca se dice que una pieza es "nueva". Son originales usadas.
- Nada de escasez falsa ni descuentos falsos. Reserva solo con abono.
- Máximo 2 seguimientos por cliente (24 h y 72 h).
- Al cliente de "usted".
- No se borran datos.

---

## 1. Prioridades

**Regla (propuesta):** se desarma por pedido o por la lista corta del auto recién llegado. No para tener stock. Si desmontar por adelantado vende más o menos no está medido; para medirlo hay que guardar la fecha de desmonte y el estado de la pieza al momento de la venta.

Orden de precedencia. Lo de arriba va antes que lo de abajo:

1. Pieza pagada o con abono: sacar, embalar, foto, entregar.
2. Foto o video que espera un cliente con cotización. Sale el mismo día. Se termina el paso en curso y se deja todo afirmado antes de ir.
3. Cliente en el mesón.
4. Auto con menos de 14 días en el patio: sus 20 fichas más caras con foto, precio y visibles.
5. Foto de piezas caras ya desmontadas.
6. Desarmar para estante: solo si 1 a 5 están en cero.

Bloque fijo aparte: la última hora de cada día es conteo físico por zona.

### Día de Emir

- Antes de las 10:00: una sola lista al patio por WhatsApp, ordenada por monto: entregas, piezas a confirmar que existen, y fotos o videos pedidos. Segunda tanda después de almuerzo. No se piden fotos una por una.
- WhatsApp por monto, hasta terminar la lista del día, con un tope de conversaciones que se fija cronometrando. Orden:
  1. Pagos pendientes.
  2. Cotizaciones que esperan respuesta nuestra, de mayor a menor.
  3. Intenciones de compra, de mayor a menor.
  4. Seguimientos a cotizaciones ya enviadas, de mayor a menor.
- Un bloque diario fijo para chats sin primera respuesta.
- Antes de decir "sí la tengo": el patio confirma que la pieza existe.
- Un bloque de aprobaciones a hora fija. Lo primero: pasar a caja las ventas anotadas por el equipo. Fuera del bloque no se abre el Centro de Mando.
- Repartos agrupados en un solo bloque.

### Seguimientos

- Antes de escribirle a un cliente con cotización enviada se abre el chat y se cuentan los mensajes nuestros posteriores a la cotización.
  - Con 2: no se escribe. Se cierra con motivo.
  - Con 1: el siguiente es el segundo y último.
  - Con 0: se manda el primero, y el segundo y último a las 72 horas o el primer día hábil siguiente.
- Responderle a quien espera respuesta nuestra no cuenta como seguimiento.
- "Sigue disponible" se dice solo si el patio confirmó ese día que la pieza existe.
- Mientras el CRM no cargue mensajes, se anota una raya por seguimiento enviado.

### Reserva

- No se ofrece reservar ni apartar sin abono.
- Frases: "¿Le mando los datos para el abono y se la dejo reservada?" y, si viene a buscarla, "Perfecto. Para dejársela apartada necesito el abono; sin abono sigue a la venta."
- El porcentaje de abono y el plazo los fija Emir. Pendiente.
- `guion_cierre_whatsapp.md` todavía tiene dos frases que reservan sin abono (secciones 3 y 4). No se usan hasta corregirlas.

---

## 2. Protocolo de llegada de un auto

### Antes de comprar (propuesta)

- No entra un auto mientras haya uno con menos de 14 días en el patio que no tenga visibles, con foto y precio, sus 20 fichas más caras.
- No cuentan las fichas marcadas "No se venden" ni las vendidas. Si al auto le quedan menos de 20 fichas porque ya vendió, valen todas las que le queden.
- Un auto sin su lista cargada no cumple.
- Después del día 14 el auto deja de bloquear compras y pasa a la cola de fotos por precio.

### Hora 0 (el mismo día)

- Emir, en `admin/ingreso-auto.html` sección 1: marca, modelo, año, motor, código, costo, fecha de compra y el bloque Mecánica completo. Sin ese bloque la lista no se arma. Después, sección 3, "Armar lista automática".
- Trabajador, antes de sacar un perno: videos por partes, uno corto por sistema.
  - Partida en frío y motor en ralentí 1 minuto, con acelerada y humo.
  - Tablero encendido: kilometraje y luces de falla.
  - Cada foco, espejos, cada alzavidrio, radio, aire acondicionado.
  - Cambios con el auto frenado.
  - Los 4 lados, los daños y el interior.
- Cada video parte mostrando un papel con el código del auto y la fecha.
- Los videos se mandan el mismo día al grupo de WhatsApp "Patio", con el código del auto.
- Si el auto no parte, se dice en el video y se anota "no se pudo probar en marcha". Sus piezas eléctricas se marcan "no se pudo probar" en la ficha y se ofrecen diciendo eso.
- 2 fotos del auto (entero y motor) en la ficha.
- Después de los videos: se desconecta la batería y se guardan computador, chapa y llave juntos, rotulados, bajo techo. No se publican ni se venden sueltos mientras motor y caja no estén vendidos, salvo decisión de Emir.
- Escáner: si no se pasó, la casilla "no mostró códigos" de la sección 2 no se marca. La sección queda pendiente y no frena lo demás.

### Día 1 (24 h)

- Emir: precio a las 20 fichas más caras, con la regla vigente, en `admin/precio-nuevo.html`.
- Emir: manda al trabajador las 20 fichas por número.
- Trabajador: Hoy → "Ingreso de autos" → el auto → sección 3 "Lista de piezas" → abre cada ficha y sube la foto con la pieza puesta en el auto. Una foto extra de la etiqueta o del número grabado. También sirve el QR de la carpeta del auto.
- "Sacar fotos" de Hoy no sirve para esto: solo muestra fichas activas y unas pocas piezas en vehículo de todo el patio. Se usa para las desmontadas.
- Emir, al final del día: activa solo las fichas que ya tienen foto. Orden fijo: primero la foto, después la activación.

### Días 2 y 3 (72 h)

- Trabajador: saca la lista corta (sección 3 de este documento), después de la foto en el auto.
- Ficha por ficha: marca, foto, estante o zona y "Marcar desmontada".
- "Desmontar primero" de Hoy no es orden de trabajo: propone las piezas más caras montadas, que son las que se quedan en el auto.
- Marca: código del auto y número de ficha con plumón por atrás de la pieza o en cinta de papel. Nunca en mica, vidrio ni pintura. Con impresora, `admin/etiquetas.html`.
- Emir: publica un "auto del día".
- **Meta: 20 fichas con foto, precio y visibles a las 72 horas.**

### Día 7

- Emir: el resto de los precios. Las piezas caras, una por una. El resto por lote, mirando 5 al azar de cada lote: si una está mal, el lote se rechaza y vuelve.
- Control: 20 o más fichas visibles con foto, costo cargado, ventas anotadas con el auto.
- Fichas 21 a 40: solo si las primeras 20 están listas.

### Día 14

- Primera lectura de plata contra costo. Con consultas y sin cierre, el freno es respuesta o foto. Sin consultas, es publicación. Todavía no es precio.
- Día 15: se sacan los focos delanteros si el frontal no se vendió entero.

### Día 30

- Vara de partida (propuesta, sin calibrar): el auto recuperó su costo.
- Si no llegó, se revisa ese auto: ¿lo caro está visible con foto?, ¿hubo consultas sin cierre?, ¿no hubo consultas?
- El precio de las 10 más caras se revisa solo si hubo consultas sin cierre.
- No se descarta un modelo con menos de 3 autos del mismo modelo medidos con ventas ligadas al auto.

### Día 60 y día 90

- Día 60: primer tramo de rebaja por antigüedad, solo piezas con foto, ubicación y visibles. Emir decide si motor y caja se sacan o siguen en el auto.
- Día 90: Emir decide el casco. Umbral para chatarrear: no medido.

---

## 3. Criterio de desarme

Criterio (propuesta): se saca por adelantado solo lo que cumple dos de tres. (a) Se vende caro y rápido según los datos propios. (b) Se daña con agua o se lo roban puesto. (c) Sale con herramienta de mano en poco tiempo (por cronometrar).

| Grupo | Qué | Cuándo |
|---|---|---|
| Se guarda, no se publica suelto | Batería desconectada. Computador, chapa y llave juntos y rotulados | Día 0, después de los videos |
| Lista corta | Focos traseros, espejos, radio o pantalla, módulos a la vista | A las 72 horas, con la foto en el auto ya hecha |
| Focos delanteros | Se quedan puestos si el frente está sano, para ofrecer el frontal completo | Al venderse o el día 15 |
| Foto en el auto | Motor, caja, frontal completo, puertas, capot, máscara, tapabarros, parachoques, portalón, techo, kit de aire | Se sacan con venta o abono |
| Solo por pedido | Dirección, frenos, suspensión, interior, airbags, resto de lo eléctrico | Con venta o abono |
| No se saca ni se publica suelto | Piezas bajo el piso de precio útil, y piezas internas de un motor cerrado | Van de agregado o no se venden |

- Excepción para lo que va en el auto: si queda abierto a la lluvia por ese lado, o la pieza estorba para sacar algo vendido.
- Motores, cajas y culatas no se llevan a estante: se fotografían donde están y se anota la zona.
- Nunca se abre un motor sin orden de Emir.
- Autos de marcas sin historial de venta propio: solo lo guardado del día 0, focos traseros y espejos. Lo demás, foto en el auto.

### Ubicación

- Toda pieza desmontada lleva ubicación anotada en su ficha (recuadro Ubicación) o en Hoy junto al botón "Desmontada".
- Si no hay estantes numerados, se pintan zonas (Z1, Z2...) en muro, piso o pallet. Ese código vale igual que un estante.

---

## 4. Reglas de precio (propuesta, decide Emir)

### 4.1 Precio inicial

- Regla programada: precio del original en repuestera chilena por el factor de la categoría, terminado en 990, con piso de $14.990.
- Factores: 0,70 motor, caja, eléctrico, airbags · 0,65 ópticos, aire, dirección · 0,60 carrocería, puertas, espejos · 0,55 parachoques, interior, suspensión · 0,50 frenos.
- Orden: las 20 fichas más caras del auto en 24 horas; el resto por lote el día 7.
- Sin referencia del original la regla no corre: el precio va a criterio de Emir, marcado "sin referencia".
- Para saber si la lista está cara o barata frente al original: anotar la referencia en las 20 más caras de cada auto y guardar precio de lista y precio cobrado en cada venta.
- Primeros 14 días del auto en el patio: sin oferta ni rebaja.

### 4.2 Piso de negociación

Para todos:

- La primera respuesta es siempre el precio de la ficha.
- La rebaja se da solo si el cliente la pide.
- Nunca "solo por hoy" ni "oferta". Se dice: "pagando ahora se la dejo en $X".
- La rebaja es sobre el precio real de la ficha. Nunca se infla para descontar.
- Nunca bajo el piso de $14.990. Sin precio en la ficha no se cotiza.
- El descuento por transferencia que publica la web va dentro del piso, no encima.
- Toda venta se anota eligiendo la ficha, para comparar cobrado contra lista.

Trabajador:

- A precio de ficha puede vender cualquier pieza sin llamar.
- Pieza de hasta $100.000: hasta 10% si el cliente lo pide y paga ahora.
- Otra pieza del mismo auto: hasta 15% en la segunda, no en la primera.
- Auto con menos de 14 días en el patio: precio de ficha, sin rebaja.
- Pieza sobre $100.000, total sobre el tope que fije Emir, o si piden más: llama a Emir.
- Si Emir no contesta en 15 minutos: no rebaja, da el precio de ficha y anota el teléfono.

Emir:

- Sobre $100.000: hasta 20% bajo la lista. Si pasa de eso, anota el motivo en la venta.
- Con 30 ventas anotadas: si más de la mitad de las piezas caras cerró con 15% o más de rebaja, decide entre bajar la lista en esas categorías o dejar de rebajar.

Control de la facultad del trabajador:

- Cada semana: cuántas de sus ventas cerraron justo en el tope. Si son más de la mitad en 2 semanas, se baja o se quita la facultad.
- Se cuentan las llamadas por rebaja durante dos semanas para decidir si el tope sube.
- Si hay comisión, se calcula sobre precio cobrado.

### 4.3 Rebaja por antigüedad

- Solo piezas con foto, con ubicación anotada y visibles.
- No parte antes de terminar el conteo físico.
- Escala: 60 a 89 días, 10% menos; 90 días o más, 20% menos.
- El reloj corre desde que la pieza quedó con foto y visible.
- No aplica a piezas sin foto, ocultas, ni a motores y cajas sin video. Las piezas caras, caso a caso.
- Las propuestas de rebaja por antigüedad no se aprueban en bloque.
- Prueba: rebaja a las fichas de número par, las impares quedan igual. Se lee a los 90 días y se miden consultas por ficha además de ventas. Con pocos cientos de piezas, 30 días no alcanzan para concluir.
- Todo cambio de precio se registra en el historial.

### 4.4 Talleres

- Sin lista aparte.
- Taller con teléfono anotado que compra por segunda vez en 30 días: 15%, aplicado por Emir.
- Cuatro semanas anotando teléfono y "es taller" en cada venta, y se decide con datos.

### 4.5 Piezas baratas como agregado

- En toda venta sobre $50.000 se ofrece otra pieza del mismo auto: foco con el otro foco; espejo con su tapa; puerta con chapa, manilla y alzavidrio; capot con bisagras; motor con soportes; caja con palieres.
- El 15% va solo en la pieza agregada. La principal mantiene su 10%.
- Piezas bajo $20.000: ni foto individual ni publicación suelta.

### 4.6 El original como ancla

- Frase: "En repuestera este repuesto original está en $X (fuente y fecha). El nuestro es original usado, a $Y."
- Solo si el precio y la fuente están anotados en `admin/precio-nuevo.html`. Nunca de memoria.
- "No se consigue en Chile" se dice solo si está verificado y anotado.
- Eléctricas con video: "se probó en el auto antes de sacarla y le mandamos el video". Sin video: "no se pudo probar".

---

## 5. Hoja del trabajador

Va en dos mensajes de WhatsApp. "Patio" siempre. "Venta" solo si el trabajador atiende mesón.

### Hoja del Patio

```
HOJA DEL PATIO
1. Cliente con plata va primero. Pieza pagada o con abono se saca antes que lo demás.
2. Si Emir pide foto o video: terminas el paso en que estás, dejas todo afirmado (nada colgando ni a medio soltar) y la mandas antes de empezar otra pieza. Si estás con un cliente o entregando algo pagado, primero terminas eso.
3. Auto recién llegado no se toca hasta grabar los videos. Un video corto por cada cosa: partida y motor andando 1 minuto, tablero con kilometraje, cada foco, espejos, cada alzavidrio, radio, aire, cambios y el auto por fuera y por dentro.
4. Cada video parte mostrando un papel con el código del auto y la fecha. Los mandas el mismo día al grupo "Patio".
5. Si el auto no parte, lo dices en el video. No se inventa.
6. Auto recién llegado, el mismo día y después de los videos: desconectas la batería y guardas computador, chapa y llave juntos, con su rótulo, bajo techo.
7. Al tercer día, con las fotos hechas: sacas focos traseros, espejos y radio. Focos delanteros solo si Emir lo dice.
8. Motor, caja, puertas, capot, parachoques e interior se quedan en el auto hasta que se vendan.
9. Nunca abras un motor sin orden de Emir.
10. La lista "Desmontar primero" de la pantalla NO es orden de trabajo. Solo sacas lo de las líneas 6 y 7 o lo que Emir te mande por WhatsApp.
11. Pieza que sacas: escribes código del auto y número de ficha con plumón por atrás o en cinta de papel. Nunca en mica, vidrio ni pintura. Después foto y estante o zona. Sin las 3 cosas no está lista.
12. Fotos: pasas el trapo y sacas 3: entera, etiqueta o número, y el daño si tiene.
13. El estante o zona (ejemplo B3 o Z2) se anota en la ficha de la pieza, recuadro Ubicación, o en Hoy junto al botón "Desmontada".
14. Motores, cajas y culatas no se mueven. Foto donde están y anotas la zona.
15. Computadores y módulos: en bolsa, bajo techo, nunca en el suelo.
16. Pieza con daño: foto del daño y avisas. No se esconde.
17. Si no encuentras una pieza en 10 minutos, avisas. No sigas buscando.
18. Al cierre mandas a Emir: piezas sacadas, fotos hechas, ventas, plata recibida (efectivo y transferencias) y qué faltó.
```

### Hoja de Venta

Las líneas 5, 6 y 7 valen solo cuando Emir apruebe los porcentajes y fije el tope.

```
HOJA DE VENTA
1. Al cliente siempre de "usted".
2. Lo primero que dices es el precio de la ficha. Sin precio en la ficha no cotizas: preguntas a Emir.
3. A precio de ficha puedes vender cualquier pieza sin llamar. Efectivo en mano: entregas. Transferencia: se entrega cuando Emir confirma.
4. Rebaja solo si el cliente la pide. Nunca digas "solo por hoy" ni "oferta". Dices: "pagando ahora se la dejo en tanto".
5. Pieza de hasta 100 lucas: si el cliente pide rebaja y paga ahora, hasta 10%. Si lleva otra pieza del mismo auto, hasta 15% en la segunda, no en la primera.
6. Auto con menos de 14 días en el patio: precio de ficha. No rebajas. Si el cliente insiste, llamas a Emir.
7. Si una pieza vale más de 100 lucas, si el total pasa de [TOPE QUE FIJA EMIR] o si piden más rebaja: llamas a Emir.
8. Si Emir no contesta en 15 minutos: no rebajas. Le dices al cliente el precio de ficha y que Emir le escribe hoy. Anotas su teléfono.
9. Eléctricas son: computador, módulos, sensores, focos, radio, tablero, alternador, motor de partida, alzavidrios y espejos eléctricos. Con esas nunca dices "garantía". Dices: "se probó en el auto y le mandamos el video".
10. Eléctrica de un auto que no partió: dices "no se pudo probar". Nada más.
11. Las demás (mecánicas, carrocería, interior) tienen 7 días de garantía de funcionamiento desde la entrega. Si dudas de qué tipo es, preguntas a Emir.
12. Nunca digas que una pieza es "nueva". Son originales usadas.
13. No apartas nada de palabra. Reserva solo con abono confirmado por Emir.
14. Si no sabes si le sirve al auto del cliente, no digas que sí. Pides foto de su pieza vieja y la patente, o año y motor. No pidas el padrón.
15. Cuando vendas algo, ofreces otra pieza del mismo auto.
16. Pieza vendida: al tiro en Hoy, "Anotar venta". Buscas la ficha y la eliges. Si no tiene ficha, escribes pieza y auto en "qué se vendió". Monto cobrado real y teléfono del cliente.
17. Antes de entregar: foto de la pieza y del embalaje. Si es eléctrica, mandas el video del día que se probó en el auto, con su fecha. Si esa pieza no sale funcionando en un video, avisas a Emir antes de entregar.
```

### Rutina del día

```
RUTINA DEL DÍA
1. Al llegar: lees la lista de Emir. Llega antes de las 10: entregas, piezas por confirmar y fotos, en orden de plata.
2. Primero lo vendido: sacas, embalas, foto de la pieza y del embalaje, y entregas.
3. Ronda de la lista: por cada pieza, existe o no existe, foto y estante o zona. Mandas todo al grupo "Patio".
4. Auto recién llegado (menos de 14 días): videos si faltan y fotos de las 20 fichas que te mandó Emir. Entras por Hoy, "Ingreso de autos", el auto, "Lista de piezas", y abres cada ficha.
5. Hoy, "Sacar fotos": las desmontadas más caras primero.
6. Después de almuerzo llega la segunda tanda de fotos de Emir. La haces en una ronda.
7. Si llega un cliente al mesón, lo atiendes con la Hoja de Venta y vuelves.
8. Última hora: conteo por zona con la lista en la mano. Por cada pieza: existe o no existe, y su estante o zona.
9. Antes de irte: todo lo sacado en su estante o zona, nada en el suelo, y mensaje de cierre a Emir.
```

### Alta del trabajador en el sistema

- Antes: confirmar que tiene correo, teléfono con cámara y datos en el patio.
- Hoy → "Crear acceso". Pide el correo del trabajador y el link vence en 1 hora.
- Entrenamiento: 45 minutos con Emir, teléfono en mano, con 2 piezas reales de punta a punta: foto desde la ficha, ubicación, "Desmontada" y una venta de prueba que Emir rechaza.

### Qué puede y qué no puede el trabajador

- Puede: marcar "Desmontada", subir fotos, anotar ubicación, anotar ventas, vender a precio de ficha, y rebajar dentro del piso aprobado.
- No puede: cambiar precios, cotizar sin precio en la ficha, rebajar en autos con menos de 14 días, reservar sin abono, abrir motores, afirmar compatibilidad, entregar una transferencia sin confirmación de Emir.
- La venta anotada en Hoy queda esperando la aprobación de Emir y no entra a la caja hasta entonces. "Venta del mes" solo cuenta lo que está en caja. Emir la pasa a caja el mismo día.
- Cierre diario: Emir cuadra la plata recibida contra "Anotar venta". Diferencia sin explicar suspende la facultad de rebajar.
- Fotos y videos van al grupo "Patio".

---

## 6. Indicadores semanales y cómo medirlos

Se leen el lunes, en 10 minutos.

| # | Indicador | Cómo se mide | Meta |
|---|---|---|---|
| 1 | Chats sin responder al cierre del día, y chats nuevos del día | Conteo a mano en el teléfono, un número diario | 0 sin primera respuesta |
| 2 | Líneas y plata vendidas en la semana | "Venta del mes" en Hoy, leído después del bloque de aprobación | Comparar contra la semana anterior |
| 3 | Cotizaciones grandes abiertas, y seguimientos enviados | CRM si está al día; si no, rayas en un papel: enviadas, seguimientos, cerradas | Ninguna esperando respuesta nuestra |
| 4 | Autos sin sus 20 fichas más caras visibles con foto y precio | Catálogo por auto | 0 entre los autos con menos de 14 días |
| 5 | Piezas caras desmontadas sin foto | Hoy → "Sacar fotos" | 0 en dos semanas |
| 6 | Piezas desmontadas con estante o zona | Campo de ubicación de la ficha | Todas |
| 7 | Ventas con ficha elegida, y descuento real | Caja contra catálogo: precio de lista y precio cobrado | 100% anotado al momento de la venta |
| 8 | Ventas del trabajador cerradas justo en el tope, y llamadas por rebaja | "Anotar venta" contra precio de ficha; las llamadas, con rayas | Menos de la mitad en el tope |

Lectura: si el indicador 1 llega a cero dos semanas seguidas y el 2 no sube, la restricción ya no es la respuesta. Cuál es entonces se decide con el canal anotado en cada venta y los chats nuevos por día.

Una vez al mes: porcentaje del costo recuperado por auto. Requiere costo cargado en todos los autos, aunque sea estimado y marcado como tal.

### Qué anotar en cada venta

- La ficha de la pieza (deja el auto y el precio de lista).
- Monto cobrado real.
- Cómo llegó el cliente y cómo pagó.
- Teléfono, solo en la base interna.
- Si es taller.
- Si Emir rebajó más que su tope, el motivo.

### Qué anotar al cerrar un lead sin venta

- Motivo corto: precio, no había, demora, compró en otro lado.

### Conteo físico

- Última hora de cada día, por zona, con la lista en la mano.
- Por cada pieza: existe o no existe, y su estante o zona.
- Se cronometra el primer día y con ese tiempo se calcula cuántos días toma.

---

## 7. Qué dejar de hacer

- Desarmar para stock, y sacar por adelantado interior, frenos, suspensión y piezas baratas.
- Comprar autos mientras haya uno recién llegado sin sus 20 fichas más caras publicadas.
- Trabajar todas las fichas de un auto. Se trabajan 20.
- Usar "Desmontar primero" de la pantalla como orden de trabajo.
- Vender suelto el computador con chapa y llave antes que el motor y la caja.
- Publicar piezas internas de motores que no se han abierto.
- Fotografiar y publicar sueltas las piezas bajo $20.000.
- Aprobar en bloque las rebajas por antigüedad, o rebajar piezas sin foto, ocultas o sin confirmar que existen.
- Activar fichas antes de que tengan foto, o con precios que Emir no revisó.
- Rebajar sin que el cliente lo pida, o decir "solo por hoy".
- Ofrecer reservar o apartar sin abono.
- Decir "sigue disponible" sin que el patio lo haya confirmado ese día.
- Escribir un tercer seguimiento.
- Pedir fotos al patio una por una.
- Revisar borradores y publicaciones uno por uno.
- Anotar ventas en tanda al final del día, sin ficha.
- Activar el bot de WhatsApp antes de corregir sus textos.

---

## Decisiones pendientes de Emir

1. Si el trabajador atiende mesón y negocia.
2. Porcentaje de abono y plazo de reserva.
3. Si hay estantes, escáner e impresora de etiquetas.
4. Tope de rebaja del trabajador por pieza, y tope total por venta.
5. Si los autos con menos de 14 días quedan sin rebaja.
6. Tope propio de Emir y dónde anota el motivo cuando lo pasa.
7. Si existe comisión y cómo se calcula.
8. Regla de compra de los 14 días.
9. Si computador, chapa y llave se venden sueltos antes que motor y caja.
10. Corrección de las frases de reserva en `guion_cierre_whatsapp.md`.
11. Precios con IVA o netos.
12. Retracto en ventas por la web: lo define un abogado.

Documentos relacionados: `guion_cierre_whatsapp.md`, `operacion_whatsapp.md`, `politica_devoluciones.md`, `mejoras_y_compras.md`, `expert_precios_original_nuevo.md`, `precios_208_original_nuevo.md`.
