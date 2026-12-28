# Respaldo de vehiculos.images antes del cambio a fotos reales (28-12-2026)

Pedido de Emir: "más real sin tanto edit, mejor calidad, todos los vehículos". Categoría 2 delegada (fotos de fichas publicadas, guardando el valor anterior).
Para revertir un vehículo: `update vehiculos set images = '<arreglo de abajo>'::jsonb where id = <id>;`

- id 50 (Kia Morning): 7 fotos de estudio `img/repuestos/morning-plata-2017/kia-morning-10-mt-plata-2017-0{3,1,2,4,5,6,7}-*.jpg` + `real/kia-morning-10-mt-plata-2017-real-0{1..4}.jpg` (en ese orden; portada = 03-tres-cuartos-trasero-izquierdo).
- id 51 (Mitsubishi ASX): 11 fotos de estudio `img/repuestos/asx-gris/mitsubishi-asx-20-4b11-at-gris-01..11-*.jpg` en orden 01→11.
- id 52 (Suzuki S-Cross): 11 fotos de estudio `img/repuestos/s-cross-azul-2021/suzuki-s-cross-16-m16a-at-4x4-azul-*.jpg` en orden 03, 02, 01, 04, 05, 06, 07, 08, 09, 10, 11.

Las fotos de estudio siguen en el repo y en la ficha (sección "Fotos con fondo editado"); solo cambia el orden: las reales van primero.

## Portada editada en el listado (28-12-2026, pedido de Emir: "Foto principal la editada como desarmaduría Ipar")
Se agrega al inicio de `vehiculos.images` una portada `<slug>-00-portada.jpg` (auto real recortado sobre fondo de estudio, sin textos). El resto del arreglo queda igual.
Valor anterior de la primera imagen:
- 50 Morning: img/repuestos/morning-plata-2017/real/kia-morning-10-mt-plata-2017-real-01.jpg (14 imágenes)
- 51 ASX: img/repuestos/asx-gris/real/mitsubishi-asx-20-4b11-at-gris-real-01.jpg (22)
- 52 S-Cross: img/repuestos/s-cross-azul-2021/real/suzuki-s-cross-16-m16a-at-4x4-azul-real-01.jpg (22)
- 53 Alto 800 blanco: img/repuestos/alto-800-blanco/real/suzuki-alto-800-mt-blanco-2014-2017-real-01.jpg (16)
- 54 DFSK 500: img/repuestos/dfsk-500-gris-2022/real/dfsk-500-mt-gris-2022-real-01.jpg (9)
Revertir: `update vehiculos set images = images - 0 where id in (50,51,52,53,54) and images->>0 like '%-00-portada.jpg';`

## Peugeot 208 (vehículo 42): repuestos bajados de la web (28-12-2026, pedido de Emir: "Quita los precios del 208 y baja todos los repuestos, solo el auto publicado")
Se pasaron a `is_active = false` (precio y stock no se tocaron). El trigger pausa sus publicaciones de Mercado Libre.
Productos (id · sku · precio · ML antes): 1503 P208PT-001 $130.000 MLC4726650680 under_review · 1504 P208PT-002 $279.990 MLC2453425329 under_review · 1506 P208PT-003 $230.000 MLC4741346804 under_review · 1507 P208PT-004 $230.000 MLC4741308510 under_review · 1508 P208PT-005 $210.000 MLC4740747556 under_review · 1509 P208PT-006 $200.000 MLC4741308530 under_review · 1510 P208PT-007 $125.000 MLC4740747562 active · 1511 P208PT-008 $160.000 MLC4741346790 under_review · 1512 P208PT-009 $130.000 sin ML · 1513 P208PT-010 $1.750.000 MLC4741346794 under_review · 1514 P208PT-011 $624.990 sin ML
Revertir: `update products set is_active = true where id in (1503,1504,1506,1507,1508,1509,1510,1511,1512,1513,1514);` y reactivar en ML las que correspondan.

## Suzuki S-Cross azul 2021 (vehículo 52): solo la camioneta
La ficha ya no muestra las piezas del S-Cross mecánico (vehículo 34) ni del 13: constante `SOLO_PROPIAS = [52]` en vehiculo.html y netlify/functions/vehiculo.js. Revertir: quitar el 52 de esa lista.
