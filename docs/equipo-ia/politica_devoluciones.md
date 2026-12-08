# Política de devoluciones para repuestos usados: análisis y cambios

Fecha: 2026-12-08. Borrador en la rama. **No se publica sin aprobación de Emir** (es política comercial).

## Por qué se devuelve "de la nada"

En una desarmaduría, casi todas las devoluciones abusivas o evitables caen en 5 casos:

| Caso | Qué pasa | Cómo se corta |
|---|---|---|
| 1. Arrepentimiento | Compra en la web, encuentra otra más barata o ya no la necesita, y la devuelve usando el retracto de 10 días | **Excluir el retracto** en compras web, informándolo antes de pagar (Ley 19.496, art. 3 bis letra b, lo permite) |
| 2. "No le sirve" | Compró adivinando el modelo, sin confirmar el número de parte | **Foto del padrón y de la pieza del cliente con su número de parte (OEM)** y confirmación antes de despachar. Si lo confirmamos nosotros y fallamos, pagamos todo. Si no mandó esas fotos, solo cambio o abono, y el flete lo paga el cliente |
| 3. Cambiazo | Devuelve su pieza mala y se queda con la buena | **Etiqueta y marca de control** en cada pieza (punzón, pintura o marcador UV) que salga en el video antes de enviar. Sin marca intacta, no hay devolución |
| 4. Mala instalación | Motor sin aceite, eléctrica mal conectada, diagnóstico equivocado del mecánico | Motores, culatas y cajas instalados por taller con boleta e informe de falla. Las eléctricas se prueban con video antes de entregar: ese video es la prueba de que funcionaba |
| 5. Gastos extra | Pide que le paguen la mano de obra, la grúa o los días sin auto | Se devuelve el valor de la pieza, no los gastos asociados |

La página actual ya cubría bien los casos 3, 4 y 5. **El hueco grande era el caso 1**: la página daba 10 días de retracto en compras web, que es justo lo que permite devolver "de la nada". También faltaba el caso 2: no se pedía la patente al comprar.

## Cambios hechos en la rama

1. **Checkout:** recuadro "Te confirmamos que le sirve antes de enviarla" con un botón para mandar por WhatsApp la foto del padrón y la foto de la pieza con su número de parte, más el N° de chasis (VIN) opcional, que queda guardado en el pedido (`orders.notes → vehiculo.vin`). No se pide la patente: no se publica y no se usa para revisar. La revisión la hace el equipo comparando el número de parte.
2. **Checkout:** la casilla que hay que marcar para pagar ahora dice que las compras **no tienen retracto por arrepentimiento**. Así queda informado antes de pagar, que es lo que exige la ley.
3. **/garantias, sección 4:** se reemplazó "10 días de retracto" por:
   - Compatibilidad confirmada con foto del padrón y del número de parte: si fallamos, devolvemos el 100% con el envío.
   - Sin esas fotos: cambio o abono dentro de 5 días, sin instalar y con la marca intacta; el flete de ida y vuelta lo paga el cliente.
   - Sin retracto por arrepentimiento, con el motivo y el artículo de la ley.
4. **Todas las fichas y todo el sitio:** se quitó la patente de todo texto público; ahora se pide foto del padrón y del número de parte. Enlace "¿Le sirve a tu auto?" que abre WhatsApp con la pieza y el código ya escritos.

## Lo que no cambia

- Devolución del 100% cuando el error es nuestro (otra pieza, un estado distinto al informado, o una compatibilidad que confirmamos mal).
- 7 días de garantía de funcionamiento en piezas mecánicas, de carrocería e interior.
- Eléctricas: se prueban con video antes de la entrega y no tienen garantía posventa.

## Datos legales a tener presentes (sin alarmismo)

- El retracto solo se puede excluir si se informa **antes** de la compra, de forma clara. Por eso va en la casilla del checkout y en /garantias. Hay que agregarlo también en Mercado Libre si allí se ofrece retracto.
- El art. 14 de la Ley 19.496 libera solo de las fallas **informadas**. Para una falla escondida que no se informó, el cliente igual puede reclamar por ley. La defensa práctica es el video antes de enviar, que muestra la pieza funcionando y su estado real.
- Conviene que un abogado revise el texto final antes de publicarlo. Es una revisión de una sola vez.

## Cosas que Emir tiene que asegurar en la operación (sin esto, la política no sirve)

1. **Marca de control** en cada pieza antes de entregarla, visible en la foto o el video. Si hoy no se hace siempre, ese es el primer agujero.
2. **Video antes de enviar** guardado por pedido (número de orden en el nombre del archivo).
3. **Comparar el número de parte** de la foto del cliente con el de nuestra pieza y **confirmar por escrito** (WhatsApp). Ese mensaje es la prueba.

## Decisiones de Emir antes de publicar

- ¿Aprueba excluir el retracto en compras web? (Recomendado.)
- ¿5 días para el cambio cuando el cliente no mandó las fotos? ¿O 3?
- ¿Cobrar un cargo por reposición en ese cambio (por ejemplo, 10%)? No lo puse: es decisión comercial.
