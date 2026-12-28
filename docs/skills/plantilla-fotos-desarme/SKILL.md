---
name: plantilla-fotos-desarme
description: Plantilla de fotos para autos que entran a desarme en Desarmaduría Saravia. Úsala cuando Emir mande fotos de un auto nuevo en el patio y haya que registrarlo y producir las fotos para Facebook, Instagram/Google y la galería del sitio desarmaduriasaravia.cl.
---

# Plantilla de fotos para vehículos en desarme (Desarmaduría Saravia)

Cuando Emir manda fotos de un auto que entra a desarme: registrar el vehículo y producir tres juegos de fotos.

## Marca (única válida)
- **Logo:** el de Emir, `img/logo/desarmaduria-saravia.svg` del repositorio (placa blanca con "DESARMADURÍA SARAVIA"). Es el único logo: "ese es mi logo, no hay otro".
- **No usar** la cabecera antigua "AutopartsChile | Desarmaduría Saravia" ni la fila de logos de marcas (Suzuki, KIA, Chevrolet, Hyundai). Tampoco `autopartschile.svg` ni `autopartschile-saravia-completo.svg`.
- Nunca dibujar una imitación del logo: si el SVG no está a mano, pedirlo o sacarlo del repo. Para Pillow, convertirlo a PNG (por ejemplo `rsvg-convert -w 600 desarmaduria-saravia.svg -o logo.png`).
- **Sitio:** desarmaduriasaravia.cl. No escribir autopartschile.cl en fotos nuevas.
- **Negocio multimarca:** el texto no debe sugerir que solo hay Suzuki.
- **Grúas Saravia es otro negocio.** No va en estas fotos.

## Antes de editar: datos que NO se deducen de la foto
Confirmar con Emir (o con el VIN) y nunca inventar:
- Motor exacto (ej. K12M India vs K12B: misma carrocería, motor no intercambiable).
- Transmisión (mecánica con piolas vs varillas; automática).
- Estado de motor y caja.
- Rango de años de compatibilidad (lo fija Emir; el VIN da el año del auto: posición 10, ej. J = 2018; MA3 = Maruti India).

Lo que sí se ve en la foto (daños, llantas y medida de neumático, airbags, mandos) se puede afirmar.

## Reglas de imagen
- Sin IA generativa ni retoque del auto. Solo recorte de cielo/suelo vacío, reescalado y textos de marca.
- El auto o la pieza siempre completos. En primeros planos que no caben, foto completa sobre fondo desenfocado de la misma foto.
- Fuentes: Barlow Condensed 700/600 para títulos (la misma del sitio, licencia OFL, en `fonts/` del repo como woff2: pasarla a ttf con fontTools + brotli para usarla en Pillow) y la letra del sistema para el texto chico. Si Barlow no está, Oswald 700/500 (npm @fontsource/oswald, woff2→ttf con fontTools + brotli).
- Colores: rojo (216,0,2), negro, blanco.
- Horario: Lun-Vie 10:00-18:00, Sáb 10:00-15:30. Dirección: Av. Lo Blanco 1072, La Pintana. WhatsApp +56 9 5381 7335.
- Al cliente se le habla de **usted** ("Envíenos su patente", no "mándanos").
- **Garantía:**
  - "GARANTÍA 7 DÍAS en motores completos, medio motor y cajas" solo en tomas del auto completo o de motor/caja.
  - En piezas sueltas: "PIEZA REVISADA — le enviamos fotos y video antes de que compre".
  - **Las piezas eléctricas nunca llevan la palabra "garantía".**

## Estilo vigente: estudio + ficha (aprobado por Emir el 28-dic)
Reemplaza a la "maqueta del sitio" (Emir la encontró improvisada). **Es el modelo obligatorio para todas las publicaciones de vehículos.** Generador: `scripts/fotos-desarme/generar.py` con un JSON por auto en `scripts/fotos-desarme/autos/` (instrucciones en su README).
- **E · Estudio, en tomas del auto completo:** el auto se recorta (rembg, modelo `birefnet-general`, una foto a la vez porque usa mucha memoria; reducir a 1200 px antes del recorte) y va sobre un fondo gris carbón con luz detrás, piso, sombra de contacto y reflejo tenue. **El auto no se toca:** daños, neumáticos pinchados y choques se ven igual. Siempre lleva en letra chica "Foto real del vehículo · fondo editado". Con el recorte, las tomas verticales (frontal, trasera) también sirven en la web.
- **D · Foto real, en primeros planos** (motor, tablero, palanca, asientos, llanta): la foto llena la parte de arriba y el título nombra la pieza.
- **Ficha negra abajo, igual en los dos:** línea roja arriba; marca en rojo + "VEHÍCULO EN DESARME · LA PINTANA" (o "EN DESARME" + auto y año en primeros planos); título grande en Barlow 700; datos en columnas con los íconos rojos de `img/i.svg` (año, caja, tracción o combustible, motor, color con un círculo del color); botón rojo redondo con el ícono de WhatsApp y el número; sitio y dirección. En Facebook se agrega "Envíenos su patente o el N° de pieza y le cotizamos al tiro" y el horario.
- Placa blanca con el logo arriba a la izquierda. Sin sombras de texto, píldoras ni oscurecido sobre la foto.
- **Detalles agregados (28-dic, Emir):** logo original de la marca del auto, chico, en una placa blanca junto al nombre (SVG de `simple-icons` vía npm, color oficial de la marca), solo para indicar la marca, nunca como protagonista. QR que abre WhatsApp con el mensaje prellenado (auto, o pieza + auto en primeros planos), renderizado a tamaño de módulo entero y verificado con zxing-cpp. Franja: "Envíos a todo Chile", "Webpay · Mercado Pago · Transferencia" y el sitio; dirección y horario en letra chica.
- No inventar datos de la ficha: si la tracción no está confirmada, se pone combustible en su lugar.
- Si un adhesivo del parabrisas deja leer la patente, se pixela antes del recorte.

## Tres formatos
1. **Facebook / publicación de desarme**, 1179x2556:
   - Arriba, el logo Desarmaduría Saravia sobre franja negra.
   - Al medio, la foto del auto.
   - Una caja blanca "DESARME" y una caja roja con los años.
   - Cajas negras con título (ej. "SUZUKI SWIFT 1.2 K12M INDIO" / "MECÁNICO · CAJA CON PIOLAS" / "MOTOR Y CAJA BUENOS").
   - Barra inferior de 430 px:
     - franja roja con WhatsApp y "Envíenos su patente o el N° de pieza y le cotizamos al tiro";
     - tres columnas: retiro y horario / envíos / garantía, según la regla de garantía;
     - pie blanco con **desarmaduriasaravia.cl** y los medios de pago en una línea.
2. **Instagram y Google**, 1080x1350 (4:5): foto recortada a 4:5 y barra de marca corta abajo (degradado de 210 px) con logo y desarmaduriasaravia.cl. No debe tapar el parachoques.
3. **Sitio web (galería del vehículo)**, 1500x1000 (3:2). La galería recorta todo a 3:2, así que la plantilla vertical se ve rota ahí. Versión apaisada:
   - DESARME + años + título arriba a la izquierda;
   - logo Desarmaduría Saravia arriba a la derecha, sobre el cielo;
   - franja roja abajo con WhatsApp, desarmaduriasaravia.cl y dirección.

En los primeros planos (llantas, volante, tablero) el título nombra la pieza que se ve, no el auto.

## Fotos viejas con autopartschile.cl (reemplazo solo del dominio)
Si una foto ya publicada está bien y lo único viejo es el dominio del pie:
- No rehacer la imagen ni tocar el auto.
- Tapar solo la franja del texto con un rectángulo del mismo color de fondo, medido con un cuentagotas en la propia imagen.
- Escribir encima "desarmaduriasaravia.cl" con la misma fuente, tamaño y alineación.
- Guardar con nombre nuevo (sufijo `-v2`) y cambiar la URL en `vehiculos.images` o `products.images`. El original no se borra.
- Si la foto también trae la cabecera antigua "AutopartsChile | …" o la fila de marcas, el reemplazo de dominio no alcanza: se rehace con esta plantilla.

## Verificar antes de entregar
- Hoja de contacto 3x3 de cada juego: ningún texto cortado, nada tapando el auto, tildes correctas.
- Búsqueda de texto prohibido en lo que se entrega: no debe aparecer "AutopartsChile", "autopartschile.cl" ni "garantía" en piezas eléctricas.
- Subir al sitio desde desarmaduriasaravia.cl/admin/vehiculo.html?id=<id> (input de Fotos) y actualizar `vehiculos.images` con SQL en el orden deseado (la primera es la portada).
- Mirar la ficha pública /vehiculo?slug=<slug> con captura antes de dar por terminado.
- Entregar a Emir las fotos sueltas por tanda (no solo zip) y una copia en Descargas\marketplace-apc\<auto>\ de su PC.
