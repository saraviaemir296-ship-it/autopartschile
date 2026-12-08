# Pedidos de Emir: listado y estado

Se actualiza cada vez que Emir pide algo. Estados: ✅ listo en la rama · 🌐 publicado · ⏳ en curso · 🔒 espera aprobación o datos de Emir.

Todo lo de la ficha de repuesto se aplica a **todos los productos**, porque todas las fichas salen de la misma plantilla (`netlify/functions/repuesto.js`).

## Envíos y despacho

| # | Pedido | Estado |
|---|---|---|
| 1 | Despacho en Santiago al otro día hábil, con valor por comuna | ✅ |
| 2 | Opción más barata sin apuro (ruta o sábado) | ✅ |
| 3 | Despacho económico **gratis en la Región Metropolitana en compras desde $40.000** | ✅ checkout, fichas, Envíos, IA de WhatsApp · 🔒 352 descripciones en la base de datos todavía dicen "sobre $50.000" |
| 4 | Varias empresas para regiones con logo: Starken, Chilexpress, Blue Express, TVP y Varmontt | ✅ |
| 5 | "Envío protegido" (video de la pieza y del embalaje, seguimiento por WhatsApp) | ✅ |
| 6 | MCP o integración con Starken, Blue Express, Chilexpress, etc. | ✅ investigado (docs/equipo-ia/envios_apis.md) · 🔒 se construye cuando Emir tenga las claves de Chilexpress y Starken Pro |

## Compra guiada

| # | Pedido | Estado |
|---|---|---|
| 7 | "Comprar ahora" y señales para cerrar la compra en la ficha | ✅ |
| 8 | Checkout guiado: pasos, barra de despacho gratis, checks verdes, total en el botón, barra fija en el celular | ✅ |
| 9 | Logos de Webpay y Mercado Pago al momento de pagar | ✅ dentro de los botones de pago |
| 10 | Mejor tipografía del resumen de la ficha | ✅ más chico, en recuadro, 3 líneas con "Leer más" y debajo del botón de compra |
| 11 | Asistente con IA en el sitio | ⏳ |
| 13 | Confirmar compatibilidad con **foto del padrón + foto de la pieza con su número de parte (OEM)**, no con patente: checkout (VIN opcional + botón para mandar las fotos por WhatsApp), todas las fichas y todo el sitio | ✅ |
| 14 | **La patente no se publica**: fuera de todo texto público (sitio, llms.txt, ficha de marca, texto de Mercado Libre). Las 1.604 descripciones de productos que dicen "confirma con tu patente" quedan en `sql_quitar_patente_descripciones.sql` | ✅ sitio · ✅ base de datos (1.613 descripciones cambiadas el 08-12) |
| 15 | Despacho gratis en la RM **sobre $40.000** en las descripciones de productos (antes $50.000) | ✅ 352 descripciones cambiadas el 08-12 (solo la frase de despacho, ningún precio) |
| 16 | Portada en celular que guíe y den ganas de comprar, con textos formales: elegir marca → modelo con un toque (cifras reales y fotos), categorías con íconos, "Continuar con su vehículo", cinta de despacho gratis, etiquetas "Pieza única" y "Envío gratis en Santiago" en todas las tarjetas | ✅ publicado 08-12 |
| 17 | "Más de 30.000 repuestos en bodega" en la portada; categorías con recortes reales de nuestras piezas; autos solo con fotos de estudio (las del patio solo en desarme); 208, Expert y Grand Cherokee agregados; lista de autos por buscar en `autos_png_a_buscar.md` | ✅ en la rama · ⏳ autos que faltan (Emir) |
| 18 | Categoría Motores destacada en la portada del celular ("Motores completos y de ensamble", cantidad y precio desde, datos reales); Jeep retirado hasta tener una foto mejor | ✅ en la rama · ⏳ foto Jeep (Emir) |
| 19 | Logos oficiales de Webpay y Mercado Pago en la portada del celular (los mismos del checkout) | ✅ publicado 08-12 |
| 20 | Más logos de tarjetas en la portada: Mastercard (logo oficial) + Visa, Débito, Crédito, Transferencia en texto. Logos de bancos NO (sugiere convenio que no existe). Visa oficial pendiente del formulario de Emir | ✅ en la rama · ⏳ formulario Visa (Emir) |
| 21 | Preguntas frecuentes y Cómo comprar: quitar Khipu, Flow, MACH, Tenpo y Amex (no están en el checkout); dejar Webpay Plus, Mercado Pago, transferencia y efectivo | ✅ publicado 08-12 |
| 22 | Ficha del repuesto: guía "Cómo comprar en 3 pasos" (confirmar compatibilidad → pagar en línea → retirar o recibir), todos los textos al cliente en usted y sin preguntas frecuentes repetidas en la descripción | ✅ publicado 08-12 (deploy 6b175f7b) |
| 23 | Urgencia real: aviso "Única unidad" junto al precio y en la barra fija (sin relojes falsos) | ✅ publicado 08-12 |
| 24 | Checkout: "Del mismo auto también tenemos" (hasta 3 piezas, prioriza las que completan el despacho gratis) + textos en usted | ✅ publicado 08-12 |
| 25 | Compra directa: sin formularios de cotización; "Cotizar" → "Consultar por WhatsApp" en 70 páginas; /cotizacion redirige al catálogo; aviso simple "¿No encuentra la pieza?" con WhatsApp | ✅ publicado 08-12 (deploy 6b176545) |
| 26 | Ofertas en piezas que no se mueven: 123 con foto y 60+ días. Falta % y fecha | ⏳ Emir |
| 27 | Compra directa en todo el sitio: Cómo comprar, home, FAQ y páginas por marca/modelo pasan de "cotiza" a comprar en línea, en usted. FAQ alineada con Garantías (sin retracto, multimarca, plazos) | ✅ publicado 08-12 |
| 28 | Pruebas Webpay 24/24 OK y política de devoluciones en usted | ✅ publicado 08-12 |

## Políticas

| # | Pedido | Estado |
|---|---|---|
| 12 | Política de devoluciones profesional para repuestos usados (anti-abuso) | ✅ borrador en la rama (docs/equipo-ia/politica_devoluciones.md, /garantias, checkout con patente) · 🔒 Emir aprueba antes de publicar |

## Pendiente de Emir

- ¿Los precios son con IVA incluido o netos? (para las etiquetas)
- Aprobar el cambio de las 352 descripciones ("sobre $50.000" → "desde $40.000").
- ✅ Funciones de Webpay y Mercado Pago subidas (08-12). Falta: compra de prueba barata de Emir.
- ✅ Web publicada (08-12, deploy 6b175e21).
