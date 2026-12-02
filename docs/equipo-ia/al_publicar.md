# Pasos al publicar el sitio (main)

Las fotos nuevas viven en `img/repuestos/...` y solo existen en autopartschile.cl después de publicar.
Por eso las fichas guardan la lista en `metadata.fotos_pendientes` y se conectan con este paso, **después** de verificar el despliegue.

## 1. Conectar las fotos pendientes a sus fichas
```sql
update products set
  images = (metadata->'fotos_pendientes') || coalesce(
             (select jsonb_agg(x) from jsonb_array_elements(coalesce(to_jsonb(images), '[]'::jsonb)) x
              where not (metadata->'fotos_pendientes') @> jsonb_build_array(x)), '[]'::jsonb),
  imagen_promocional_url = metadata->'fotos_pendientes'->>0,
  foto_limpia = true,
  metadata = metadata - 'fotos_pendientes',
  updated_at = now()
where metadata ? 'fotos_pendientes' and deleted_at is null;
```
Al 02-12-2026 hay 3 fichas: caja Ciaz (1132), caja SX4 4x2 (455, 2 unidades) y caja Swift 1.4 (1130).
Antes de correrlo, revisar que una de las fotos abra en el navegador (código 200).

## 2. PNG de los autos (para el Diseñador)
```sql
update vehiculos set imagen_png_url = 'https://autopartschile.cl/img/repuestos/ciaz-2018-plata/suzuki-ciaz-2018-plata-auto.png' where id = 38 and imagen_png_url is null;
update vehiculos set imagen_png_url = 'https://autopartschile.cl/img/repuestos/sx4-azul-4x2/suzuki-sx4-azul-auto.png' where id = 23 and imagen_png_url is null;
update vehiculos set imagen_png_url = 'https://autopartschile.cl/img/repuestos/swift-k14b-plata/suzuki-swift-k14b-plata-auto.png' where id = 37 and imagen_png_url is null;
```

## 3. Mercado Libre
- Caja Ciaz (MLC4741270166): ya tiene el precio nuevo; al conectar las fotos, actualizar las fotos del aviso.
- Caja SX4 (455) y caja Swift 1.4 (1130): no tienen aviso. Publicarlas desde /admin/mercadolibre.html cuando tengan fotos.

## 4. Otros pendientes del mismo día
- Cambiar el slug de la ficha 699 (motor M16A sin VVT) con redirección 301 desde el slug antiguo.
- Conectar la foto del motor y caja del Swift indio (`img/repuestos/swift-k12m-gris/`) a la ficha que Emir confirme.
