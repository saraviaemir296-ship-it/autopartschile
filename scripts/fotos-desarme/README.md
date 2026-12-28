# Plantilla oficial de fotos de vehículos en desarme

Aprobada por Emir el 28-12-2026. **Todas las publicaciones de vehículos (sitio web, Facebook, Marketplace, Instagram) usan este modelo.** Reglas completas: `docs/skills/plantilla-fotos-desarme/SKILL.md`.

## Cómo se usa con un auto nuevo
1. Copie un JSON de `autos/` (por ejemplo `scross.json`) a `autos/<auto>.json` y cambie:
   - `slug`, `carpeta`, `marca` (debe estar en `MARCAS` dentro de `generar.py`), `nombre`, `corto`, `modelo`, `linea`, `color`;
   - `specs`: solo datos confirmados por Emir (si la tracción no está confirmada, ponga combustible);
   - `fotos`: `archivo` (nombre del archivo original), `nombre` (NN-descripcion), `pieza` (`null` = auto completo → estudio; texto = primer plano → foto real con ese título), `fx`/`fy` (encuadre del primer plano), `formatos` (`web ig fb`), `tapar` (rectángulos a pixelar si se lee una patente).
2. Genere:
   ```
   python3 scripts/fotos-desarme/generar.py autos/<auto>.json --fotos /carpeta/de/fotos --repo
   ```
   Sale web 1500x1000, Instagram 1080x1350 y Facebook 1179x2556 en `~/.cache/saravia-fotos/salida/<auto>/`. Con `--repo` copia la galería web a `img/repuestos/<carpeta>/` con sus `.webp`.
3. Revise la hoja de contacto, actualice `vehiculos.images` (primera = portada, toma del auto completo) y publique solo con aprobación de Emir (nivel B).

## Requisitos
`pip install pillow cairosvg fonttools brotli qrcode "rembg[cpu]" zxing-cpp` y `npm` en el PATH (baja los logos de marca de `simple-icons`). El recorte usa mucha memoria: el script procesa una foto a la vez y guarda las máscaras en caché.

## Lo que no se hace
- No se retoca el auto: daños y choques se ven igual; solo cambia el fondo y siempre va el aviso "Foto real del vehículo · fondo editado".
- El logo de la marca va chico, solo para indicar la marca del auto.
- No se inventan datos de la ficha ni precios.

## Recortes sin errores (28-dic, pedido de Emir)
Revisar siempre cada recorte sobre fondo magenta antes de entregar. Campos opcionales por foto:
- `roi: [x1, y1, x2, y2]` — zona del auto con margen. Se recorta solo esa zona: los autos vecinos quedan fuera y el modelo ve más detalle (así se recuperó el espejo del Morning pegado a una furgoneta).
- `techo: [[x1, x2, y_max]]` — borra lo que asoma sobre el techo (otro auto detrás).
- El pasto verde pegado al borde inferior se quita solo (solo borde exterior, 12 % inferior; nunca toca pintura ni llantas).
- Si otro auto **tapa** parte del vehículo, esa foto no sirve para estudio: se descarta y se pide otra con 1 m de espacio. No se reconstruye el auto.
- La rueda no se limpia: el pasto alrededor es fondo y se saca; la suciedad de la llanta es el estado real.

## Portada del listado (28-dic, pedido de Emir: "foto principal la editada, como Desarmaduría Ipar")
La tarjeta de cada auto en /vehiculos-en-desarme y en la portada del sitio usa una imagen editada sin textos: el auto real recortado sobre fondo de estudio, con el aviso "Foto real del vehículo · fondo editado".
```
python3 scripts/fotos-desarme/portada.py autos/<auto>.json --fotos /carpeta/de/fotos --toma 03-lateral
```
Elija la toma donde el auto se vea más entero (normalmente el lado sin choque). Sale `img/repuestos/<carpeta>/<slug>-00-portada.jpg` con sus `.webp`. Póngala **primera** en `vehiculos.images`; la ficha del auto la omite y abre igual con las fotos reales sin editar.
