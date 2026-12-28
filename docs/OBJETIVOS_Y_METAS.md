# Objetivos y metas — Desarmaduría Saravia

Pedido de Emir (28-12-2026): tareas diarias, objetivos y metas son tres cosas distintas y van separadas.

| Lista | Qué es | Dónde vive |
|---|---|---|
| **Tareas diarias** | Lo que el equipo hace hoy: contestar chats, desmontar, fotografiar, despachar, anotar ventas. Se repite todos los días. | Panel **Hoy** (`/admin/hoy.html`) |
| **Objetivos** | Lo que la empresa quiere lograr o conseguir (contratar, comprar, abrir algo). Se cumple una vez y se cierra. | Este documento, sección Objetivos |
| **Metas** | Un número con fecha, que se mide (por ejemplo, venta del mes). | Este documento, sección Metas |

Las tareas de trabajo de Claude (código, fotos, publicaciones) siguen en `.savi/backlog.json` y no se mezclan con estas listas.

Reglas:
- Un objetivo pasa a "cumplido" solo con prueba (contrato firmado, boleta de compra, foto del equipo funcionando).
- No se escriben aquí montos de venta, sueldos ni datos financieros: el repositorio puede ser público. Esos números quedan en la base de datos o en informes privados.
- Contratar o comprar es decisión de Emir (nivel B): Claude prepara avisos, cotizaciones y comparaciones, pero no compra ni contrata.

## Objetivos

| ID | Negocio | Objetivo | Estado | Siguiente paso | Relacionado |
|---|---|---|---|---|---|
| OBJ-01 | Desarmaduría | Contratar desarmador de autos | Abierto | Emir define sueldo, jornada y fecha de ingreso; Claude prepara aviso y prueba práctica | — |
| OBJ-02 | Desarmaduría | Contratar persona de marketing y branding (part-time o por proyecto) | Abierto | Emir define presupuesto y horas; el aviso no puede pedir sexo (Código del Trabajo, art. 2) | — |
| OBJ-03 | Desarmaduría | Comprar impresora de etiquetas | Abierto | Emir elige entre las opciones ya cotizadas (kit esencial del 23-dic o kit recomendado) | SV-0203, SV-0311, `docs/equipo-ia/mejoras_y_compras.md` |
| OBJ-04 | Desarmaduría | Comprar kit para fotos (fondo, luces, trípode, caja de luz chica) | Abierto | Igual que OBJ-03: ya está cotizado | SV-0203, SV-0311, `docs/equipo-ia/mejoras_y_compras.md` |
| OBJ-05 | Grúas Saravia (negocio aparte) | Contratar conductor de grúa | Abierto | Emir define pago y licencia exigida | — |

Orden recomendado por Claude: OBJ-01 → OBJ-03 y OBJ-04 → OBJ-02. Con el desarmador y el equipo de etiquetas y fotos sube lo publicado; marketing rinde cuando hay piezas que mostrar. OBJ-05 se paga con los viajes de Grúas, no con la caja de la desarmaduría.

## Metas

| ID | Meta | Cómo se mide | Dónde se ve |
|---|---|---|---|
| META-01 | Venta mensual de la desarmaduría | Ventas registradas en caja del mes contra la meta fijada por Emir | Panel **Hoy**, sección "Venta del mes" (la cifra está guardada en la base de datos) |

Metas por definir con Emir (número y fecha los pone él, no Claude): piezas publicadas por semana, tiempo de respuesta a clientes, reseñas nuevas en Google.
