# Respaldo de vehiculos.images antes del cambio a fotos reales (28-12-2026)

Pedido de Emir: "más real sin tanto edit, mejor calidad, todos los vehículos". Categoría 2 delegada (fotos de fichas publicadas, guardando el valor anterior).
Para revertir un vehículo: `update vehiculos set images = '<arreglo de abajo>'::jsonb where id = <id>;`

- id 50 (Kia Morning): 7 fotos de estudio `img/repuestos/morning-plata-2017/kia-morning-10-mt-plata-2017-0{3,1,2,4,5,6,7}-*.jpg` + `real/kia-morning-10-mt-plata-2017-real-0{1..4}.jpg` (en ese orden; portada = 03-tres-cuartos-trasero-izquierdo).
- id 51 (Mitsubishi ASX): 11 fotos de estudio `img/repuestos/asx-gris/mitsubishi-asx-20-4b11-at-gris-01..11-*.jpg` en orden 01→11.
- id 52 (Suzuki S-Cross): 11 fotos de estudio `img/repuestos/s-cross-azul-2021/suzuki-s-cross-16-m16a-at-4x4-azul-*.jpg` en orden 03, 02, 01, 04, 05, 06, 07, 08, 09, 10, 11.

Las fotos de estudio siguen en el repo y en la ficha (sección "Fotos con fondo editado"); solo cambia el orden: las reales van primero.
