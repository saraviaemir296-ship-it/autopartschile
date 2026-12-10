# Aprendizajes verificados (SAVI)

Solo entra lo comprobado y reutilizable. Formato: `- AAAA-MM-DD [tarea] aprendizaje`. Lo más reciente va al final.

- 2026-12-10 [reservas] En Postgres, un SELECT que mezcla una función VOLATILE con una lectura ve la foto inicial de la sentencia: cada aserción de prueba debe ser una sentencia separada.
- 2026-12-10 [reservas] Una prueba de concurrencia (xargs -P) encontró que `x is distinct from null` excluía todas las reservas manuales. Toda lógica de stock necesita prueba concurrente, no solo secuencial.
- 2026-12-10 [pagos] Los mocks de pagos estaban desfasados del comportamiento real (rpc sin boolean, error genérico en vez de PGRST202). Antes de confiar en una prueba verde, verifica que el mock imite el contrato real.
- 2026-12-10 [catálogo] La API REST de Supabase devuelve máximo 1000 filas por defecto. Cualquier conteo o auditoría por la API pública debe paginar (Range) o usar SQL.
- 2026-12-10 [seguridad] Buscar tokens con expresiones regulares en el historial da falsos positivos dentro de JPG y base64. Clasifica el contexto antes de alarmar o rotar claves.
- 2026-12-10 [inventario] Patrón de duplicados: el mismo auto con dos prefijos de SKU (CEL12 y CEL0813), con igual nombre, precio y fecha. Antes de activar una pieza inactiva, busca gemelas en el mismo vehiculo_id.
- 2026-12-10 [web] Las páginas fijas de vehículo traen precios viejos en el HTML, pero js/apc-vivo.js los corrige en el navegador. Para auditar lo que ve el cliente, renderiza con Playwright en vez de leer el HTML.
- 2026-12-10 [savi] Escribir pruebas del motor antes de activarlo encontró dos bugs: el tope por turno se reiniciaba y un JSON corrupto se leía como vacío, lo que habría borrado el backlog en la siguiente escritura. Falla abierta para hooks, nunca para datos.
- 2026-12-10 Un subagente puede declarar 'completada' una tarea que la evidencia no respalda: de 86 tareas marcadas completed, 20 no cuadraban y 2 no se podían verificar. Al reconciliar, una tarea terminal sin evidencia verificada pasa a requiere_seguimiento, nunca al archivo.
- 2026-12-10 Los duplicados reales tienen otra redacción: Jaccard >= 0.6 solo detectó 6 de 15. Después de fusionar, revisa a mano los pares con >= 0.34 y busca por palabras clave (oferta, píxel, caja).
- 2026-12-10 Ante un síntoma de 'no llegan datos', revisa primero si la entrada se retiró a propósito: git log -S con el atributo o la ruta que la monta (p. ej. data-apc-ask) encontró en segundos que los formularios se quitaron por decisión del dueño. Para validar una inserción en producción sin escribir, usa un bloque DO que termina con raise exception: deshace todo e informa el resultado en el mensaje de error.
- 2026-12-10 Mercado Libre Chile: antes de declarar compatibilidades, cuenta cada año con /catalog_compatibilities/products_search/count_family_products. Si el modelo-año no está en el catálogo, ML no crea nada y responde OK (created 0); la publicación queda sin compatibilidades y ML la modera semanas después (COMPATS). Las infracciones se leen con /moderations/infractions/{user_id}?limit=20 (máximo 20 por página) y se acumulan: usa la más reciente de cada publicación.
