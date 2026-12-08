# APIs de las empresas de envío (investigación 2026-12-08)

Fuente: búsquedas en los dominios oficiales. Las páginas no se pudieron abrir enteras desde la sesión, así que endpoints y precios hay que confirmarlos al crear la cuenta. No se creó ninguna cuenta.

| Empresa | ¿API? | Cómo se obtiene | Qué permite | Límite de peso |
|---|---|---|---|---|
| Chilexpress | Sí (developers.wschilexpress.com) | Claves de prueba gratis en el portal. Producción: cuenta empresa (soporteintegraciones@chilexpress.cl) | Cotizar, crear OT y etiqueta, seguimiento | 50 kg, 120×80×80 cm |
| Starken | Sí (developers.starken.cl) | Token desde Starken Pro (formulario "Solicitud Plugins"). Para pagar el flete uno mismo se necesita cuenta corriente | Cotizar, emitir orden de flete, seguimiento | Según servicio; tiene carga sobredimensionada |
| Blue Express | Sí (developers.bluex.cl) | Solo con cuenta empresa (ejecutivo o formulario) | Crear orden de servicio, precios, coberturas | 16–20 kg en puntos; 100 kg en servicio tradicional |
| TVP | Solo en Plan L (mínimo $1.000.000/mes) | Contrato empresa | No publicado | Carga |
| Varmontt | No se encontró API pública | Teléfono y cotizador web | Cotizar y seguir en la web | Carga, piezas largas |
| Shipit (agregador) | Sí, con registro propio | Cuenta gratis más plan mensual | Cotizar, crear y seguir envíos en varias empresas | **25 kg**: no sirve para motores ni puertas |
| Envíame (agregador) | Sí | Cuenta empresa creada por soporte | 50+ empresas en Chile | Según empresa |

No existe ningún MCP oficial para estas empresas. Solo hay uno comunitario (no oficial) para Envia.com.

## Recomendación

1. Con pocos envíos a la semana y muchas piezas pesadas, una integración todavía no paga. Lo práctico es cotizar en la web de cada empresa.
2. Si se automatiza, se parte por **Chilexpress** (es la única con claves de prueba propias) para piezas chicas, y **Starken Pro** para las pesadas.
3. Un MCP propio (Chilexpress + Starken) se construye cuando Emir tenga las claves: cotizar, crear OT, etiqueta y seguimiento, con el número de seguimiento enviado al cliente por WhatsApp.

## Qué tiene que hacer Emir para activarlo

- Chilexpress: suscribirse en developers.wschilexpress.com (claves de prueba) y pedir la cuenta empresa.
- Starken: crear la cuenta Starken Pro y pedir el token en "Solicitud Plugins".
- Después, cargar las claves con el formulario seguro de la sesión (nunca pegarlas en el chat).
