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
