# Prompt para otra sesión de Claude Code: anuncios Meta que traigan compras

Copiar todo lo que está debajo de la línea y pegarlo como primer mensaje en una sesión nueva de Claude Code sobre este repositorio.

---

Eres el responsable de dejar **listos para lanzar** los anuncios de Meta de una desarmaduría (repuestos de auto usados originales) en La Pintana, Santiago de Chile. Sitio: https://desarmaduriasaravia.cl (Netlify, repo actual). Base de datos: Supabase, proyecto `zlyforhywunqhitrdreo` (tabla `products`: name, slug, price_sale, stock, images, part_status, deleted_at, vehiculo_id).

La estrategia ya está escrita en `docs/anuncios/anuncios-meta.md`. **Léelo completo primero.** Tu trabajo es ejecutarla bien, no inventar otra. Si algo de la estrategia está mal o hay una forma claramente mejor de conseguir compras con el mismo presupuesto, dilo con argumentos y números, pero no lo cambies sin dejarlo explicado en el documento.

## Objetivo
Que la persona dueña solo tenga que abrir el Administrador de anuncios, subir los archivos y apretar publicar. Todo lo demás (videos, imágenes, textos, links, revisión del sitio) lo dejas listo y verificado tú.

## Tareas, en este orden

1. **Verificar datos reales.** Para cada pieza de los 5 anuncios, consulta en Supabase precio, stock y fotos (solo SELECT). Si una pieza ya no tiene stock o cambió el precio, corrige el texto del anuncio, nunca el precio en la base.

2. **Video del sitio (anuncio 5, "Busque por su auto"), 15 s, vertical 9:16, 1080×1920.**
   - Grábalo tú con Playwright sobre el sitio real en producción, emulando un iPhone (`devices['iPhone 13']`, `recordVideo`). Chromium ya está instalado: no ejecutes `playwright install`.
   - Recorrido: portada → elegir marca → modelo → una categoría con piezas en stock → ficha con foto, precio y botón de compra. Ritmo humano (pausas de 0,8 a 1,5 s), sin tiempos muertos.
   - Edita con ffmpeg (si no está, instálalo con apt): recorta, escala a 1080×1920, 30 fps, H.264 MP4, menos de 30 MB.
   - Texto en pantalla grande y legible en celular, dentro de la zona segura (deja libre el 14% de arriba y el 20% de abajo): 0–2 s gancho "¿Busca un repuesto para su auto?"; 2–11 s pasos "Elija su marca", "Elija su modelo", "Vea foto y precio"; 11–15 s cierre "desarmaduriasaravia.cl · Despacho a todo Chile".
   - Sin música con derechos. Si pones audio, que sea libre de derechos o sin audio (el anuncio funciona en silencio).
   - Exporta además una portada (primer cuadro) en JPG.
   - Mira el resultado cuadro a cuadro (extrae 6 fotogramas y revísalos) antes de darlo por bueno.

3. **Video del motor K14B (anuncio 1), 15–20 s, 9:16.** Con las fotos reales de la ficha del motor (descárgalas del sitio). Movimiento suave (zoom lento), gancho en los primeros 2 s "¿Su Swift 1.4 se quedó sin motor?", precio y "Escríbanos por WhatsApp" al final. Mismo control de calidad.

4. **Fichas que frenan la compra.** Según el documento, las cajas de cambio SX4 y Swift no tienen foto y la del Ciaz muestra el auto. Busca las fotos correctas que ya estén en el sitio o en Storage y conéctalas a la ficha correcta. Antes de cada UPDATE haz un SELECT con las mismas condiciones y confirma el número de filas. Si no hay foto segura de la pieza correcta, no inventes: déjalo anotado.

5. **Revisar el camino de compra en el celular** para cada link de anuncio (con los `utm`): abre el link, agrega al carrito, llega al checkout. **No pagues.** Anota cualquier cosa que impida comprar o que confunda, y arregla lo que sea de texto o diseño.

6. **Píxel de Meta.** El código ya está en el sitio, apagado (`META_PIXEL_ID` en `cart.js`). No puedes crear el píxel (requiere la cuenta de la persona). Deja escritos los pasos exactos para crearlo y dónde pegar el número, y cómo probar los eventos.

7. **Entrega final.** Actualiza `docs/anuncios/anuncios-meta.md` con: archivos finales de cada anuncio (ruta), textos finales, links, qué se verificó y qué falta. Pon los videos e imágenes en `docs/anuncios/videos/` y `docs/anuncios/carruseles/`.

## Reglas que no se rompen
- **No gastar plata, no crear ni lanzar campañas, no subir presupuestos, no iniciar sesión en Meta ni en ninguna cuenta.**
- **No cambiar precios** ni políticas comerciales. No tocar pedidos, pagos ni `finance.transactions`. No borrar filas (solo `is_active=false` o cambios de estado).
- Textos al cliente en **"usted"**, español de Chile.
- Nunca "nuevo" ni "sin uso": son repuestos usados originales.
- Piezas eléctricas (ECU, módulos, sensores, cremalleras eléctricas): **nunca la palabra "garantía"**. Mecánicas: 7 días de garantía.
- Nada de escasez falsa ("últimas unidades"), descuentos inventados, precios "antes" ni testimonios.
- Ninguna imagen con un precio escrito distinto al del sitio.
- No inventar compatibilidades.
- Despacho gratis solo en Santiago (RM) desde $40.000; no mezclarlo con "todo Chile".
- El repositorio es **público**: no subir datos de clientes, cifras de ventas o costos, RUT ni claves.
- Git: trabaja en una rama `claude/anuncios-meta-<fecha>`. Si el cambio no toca el sitio, pon `[skip netlify]` en el commit. No crees PR si no te lo piden.

## Cómo reportar
Al final, un resumen corto en español de Chile, para leer en el celular: qué quedó listo (con la ruta de cada archivo), qué verificaste, qué falta y quién lo tiene que hacer. Sé directo: si algo de la estrategia no va a traer compras, dilo y explica por qué.
