# Estación de foto y etiquetado: de la pieza en el auto a la pieza lista para vender

Para el equipo del taller. La limpieza y las fotos de cada tipo de pieza están en `protocolo_limpieza_fotos.md`; aquí va el orden del trabajo y quién hace qué.

## La estación (una sola, siempre armada)
- **Mesa** contra la pared con **fondo blanco** curvo (sin quiebre entre la mesa y la pared).
- **Foco LED** a 45°, por delante de la pieza. Si hay sombras duras, se rebota en una cartulina blanca al otro lado.
- **Celular en trípode**, siempre a la misma altura. Así todas las fotos salen parejas.
- **Impresora de etiquetas** al lado, con rollo de 100 × 50 mm de polipropileno y ribbon de resina. Sin ribbon de resina, la etiqueta se borra con aceite.
- **Caja de "por fotografiar"** a la izquierda y **caja de "lista"** a la derecha. Ninguna pieza sale de la estación sin etiqueta.

## Paso a paso por pieza
| # | Paso | Quién | Dónde queda registrado |
|---|---|---|---|
| 1 | Elegir qué desmontar: la lista del auto muestra "por desmontar", con lo más vendible primero. | Encargado | Carpeta del auto |
| 2 | Desmontar. Si la pieza sale dañada o no sirve, se marca **Dañada**: se oculta sola y no se fotografía. | Trabajador | Existencia: desmontada / dañada |
| 3 | Limpiar según el tipo de pieza. | Trabajador | — |
| 4 | Probar solo si hay cómo probarla, y dejar evidencia (video o medición). Sin evidencia, **no** se marca "probada". | Trabajador | Existencia: probada |
| 5 | Fotos en la estación, en el orden del protocolo. Si la pieza tiene etiqueta del fabricante, se saca la foto del **número de parte**. | Trabajador | Fotos del producto |
| 6 | Imprimir la etiqueta en `/admin/etiquetas.html` (100 × 50) y pegarla en una cara limpia que **no** salga en la foto principal. | Trabajador | Etiqueta impresa |
| 7 | Guardar en el estante y escanear el QR de la etiqueta para anotar el estante. | Trabajador | Estante |
| 8 | Precio: lo fija **solo Emir**. La pieza queda "lista para publicar" cuando tiene existencia confirmada, foto, estante y precio. | Emir | Precio fijado |
| 9 | Publicar: **solo Emir** aprueba. | Emir | Publicada |

## Reglas que no se rompen
- La lista del auto es **teórica**: muestra lo que el modelo debería tener. Si una pieza no está en el auto, se marca **No comercializable**; no se inventa.
- Una pieza teórica **no se puede publicar**: el sistema lo bloquea. Primero hay que confirmarla en el auto.
- Las piezas eléctricas nunca llevan la palabra "garantía".
- No se escribe un número de parte que no se haya leído en la pieza.
- Una pieza vendida o reservada no se vuelve a ofrecer.

## Estado actual (16-12-2026)
- Los estados de existencia y el bloqueo de publicación están preparados en la base, pero **todavía no están aplicados**: esperan la aprobación de Emir (SV-0316).
- Faltan los botones de existencia en la carpeta del auto, y que la página de etiquetas marque "impresa" sola. Se hacen después de aplicar la migración.
- El equipo no está comprado (SV-0312). Este procedimiento se prueba con una pieza real cuando llegue, y ahí se ajusta.
