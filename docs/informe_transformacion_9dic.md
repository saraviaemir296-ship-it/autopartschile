# Informe: transformación del sitio (9 de diciembre de 2026)

Todo lo de este informe está en la rama `claude/autopartschile-ai-team-64yelo`. **Nada está publicado en producción**: se publica solo con aprobación del dueño.

## Cómo se trabajó
1. Auditoría en producción con 5 especialistas: compra, catálogo y buscador, SEO, rendimiento, y seguridad/legal/analítica. Cada uno tuvo un revisor que intentó refutar sus hallazgos P0 y P1. Se descartaron 2 hallazgos y se bajó la prioridad de 9.
2. Primero se arreglaron los P0 y P1 que no necesitan decisiones del dueño. Cada arreglo se probó en un celular simulado (iPhone 13), contra la base real y sin pagar.
3. El resto quedó en `docs/BACKLOG_MAESTRO.md`: 70 hallazgos con prioridad, estado y responsable.

## Arreglado y probado

| Prioridad | Problema | Evidencia | Solución | Prueba | Archivos |
|---|---|---|---|---|---|
| P0 | Las 44 páginas fijas de autos mostraban precios viejos y piezas vendidas o inexistentes, con botón de pagar. | 237 piezas revisadas: 89 con precio distinto, 68 que no existen en la base y 11 vendidas o inactivas. | El precio y el stock se leen en vivo desde la base. Lo no vendible se oculta. "Comprar" lleva al checkout completo. Se quitaron los precios viejos del JSON-LD. | En la página Celerio 2008, el Módulo ABS figuraba a $149.990 y ahora muestra $109.990, que es el precio de la base. Las 5 vendidas quedan ocultas y el carrito recibe el precio correcto. | `js/apc-vivo.js`, `repuestos-*.html` |
| P0 | El carrito guardaba el precio del momento en que se agregó la pieza y nunca lo revisaba. | Código del checkout. | Antes de pagar, el checkout compara con la base, actualiza el precio, limita la cantidad al stock, quita lo vendido y avisa al cliente. | Carrito armado con un precio viejo, 3 unidades de una pieza única y una pieza vendida. Resultado: precio corregido, 1 unidad, la vendida quitada y aviso visible. | `checkout.html` |
| P0 | No había política de privacidad, aunque el checkout pide RUT, correo, teléfono y dirección. | `/privacidad` respondía 404. | Página `/privacidad` (Ley 19.628) enlazada en todos los pies de página y en el checkout. | Página y enlaces revisados. | `privacidad.html`, pies de página, `sitemap.xml` |
| P1 | "Pagar ahora" en las páginas de autos abría un formulario antiguo: sin despacho, sin RUT, en "tú" y prometiendo garantía en piezas eléctricas. | Captura del formulario. | Se reemplaza por "Comprar", que lleva al checkout completo. | Probado. | `js/apc-vivo.js` |
| P1 | Las fichas de piezas eléctricas usaban la palabra "garantía". | Ficha de un sensor ABS. | Ahora dicen "probada antes de la entrega, le enviamos un video de la prueba" en la ficha, en las preguntas frecuentes, en el JSON-LD y en el checkout. | Al generar la ficha del sensor ABS, la palabra "garantía" aparece 0 veces. | `netlify/functions/repuesto.js`, `checkout.html` |
| P1 | La frase "Las fotos son de esta misma pieza" aparecía aunque la foto fuera del auto y la usaran 12 piezas. | Consulta a la base. | Solo aparece si ninguna otra pieza usa esa foto. Si no, se pide la foto de la pieza por WhatsApp. | Volante motor Audi: aviso correcto. Airbag Celerio: foto propia, se mantiene la frase. | `netlify/functions/repuesto.js` |
| P1 | La nota de Google era distinta según la página (4,6, 4,8, "16 reseñas"), con estrellas autoservidas en el JSON-LD. | Portada frente a /opiniones. | Una sola nota: 4,7, el dato del 8-dic. Se quitaron AggregateRating y Review autoservidos. También "Miles de clientes", que no se puede verificar. | Búsqueda en el código. | `index.html`, `opiniones.html`, JSON-LD |
| P1 | Las descripciones de las fichas estaban en "tú". | 955 descripciones. | Se muestran en "usted" sin tocar la base. | Ficha del sensor ABS revisada. | `netlify/functions/repuesto.js` |
| P2 | Cada clic a WhatsApp enviaba la IP del visitante a un servicio externo (ipapi.co). | Código de la portada. | Se eliminó. | Búsqueda en el código. | `index.html` |
| P2 | El buscador no entendía "swfit" ni "suzuky". | 0 resultados. | Tolera dos letras cambiadas de lugar y las marcas mal escritas. | "swfit" da 223 resultados de Swift y "suzuky alto", 26. | `js/apc-store.js` |
| P2 | Mercado Pago aparecía primero y su funcionamiento de punta a punta no está confirmado. | Revisión de pedidos (detalle entregado al dueño). | Webpay pasa a ser el primer botón. | Checkout revisado. | `checkout.html` |
| P2 | Las fichas tardaban 1 a 2 segundos en responder porque la caché casi nunca respondía. | curl a una ficha. | Caché CDN durable en fichas, autos, modelos y marcas. | Pendiente de medir en producción. | `netlify/functions/*.js` |

## Lo que solo puede hacer el dueño
1. **Aprobar la publicación** de la rama.
2. **Razón social, RUT y correo de contacto** de quien vende. La ley exige mostrarlos y hoy no aparecen en el sitio. Sin estos datos, la política de privacidad queda incompleta.
3. **Mercado Pago:** revisar en su panel si alguna de las preferencias tuvo un pago real y si la URL de notificaciones está activa.
4. **Precios:** la lista de las 168 diferencias entre las páginas viejas y la base se entrega aparte. Hoy manda la base. Revise solo las que le parezcan raras.
5. **Dzire 2013:** su página listaba 68 piezas que no existen en la base. Si existen físicamente, hay que cargarlas.
6. **Fotos y N° OEM:** de unas 1.000 piezas visibles, unas 740 no tienen foto y unas 590 no tienen N° de parte. Es trabajo de bodega: partir por las piezas de más de $50.000.
7. **Dos fichas dicen "nuevo"** (Alto 800 parachoque, kit Celerio K10B): confirmar su estado real.

## Riesgos y límites
- Las métricas de rendimiento son de laboratorio. No hay datos reales de usuarios (CrUX ni Search Console).
- Las páginas fijas de autos siguen existiendo. Lo correcto a mediano plazo es redirigirlas a la página dinámica de cada auto (P2 en el backlog).
- No se probó un pago real, por la regla de no cobrar.
- Píxel de Meta apagado y competencia sin revisar (el dominio estaba bloqueado en esta sesión).
