# Cambio de dominio: autopartschile.cl → desarmaduriasaravia.cl

Preparado el 03-12-2026. Decisión de Emir: el sitio pasa a llamarse por su nombre real.

## Por qué ahora es el mejor momento

Google casi no trae visitas hoy: ninguna página está en el top 10 y la mejor posición es la 20.
Al cambiar de dominio siempre se pierde posición algunas semanas, aunque haya redirección 301.
Con casi nada que perder, el costo es mínimo ahora y sería mucho mayor más adelante.

## Orden de los pasos

| # | Paso | Quién | Listo cuando |
|---|------|-------|--------------|
| 1 | Comprar **desarmaduriasaravia.cl** en nic.cl, a nombre de la empresa o de Emir. Comprar también **desarmaduria-saravia.cl** si está libre, para que nadie lo use. | Emir | Llega el correo de NIC Chile |
| 2 | En NIC Chile, poner los DNS de Netlify. Netlify los muestra en *Domain management → Add domain*. | Emir (Claude guía en pantalla) | Netlify muestra el dominio "verificado" |
| 3 | En Netlify, dejar desarmaduriasaravia.cl como **dominio principal** (*Set as primary domain*). autopartschile.cl queda como alias y redirige solo con 301. | Emir | Abrir autopartschile.cl/catalogo lleva a desarmaduriasaravia.cl/catalogo |
| 4 | Esperar el certificado HTTPS. Netlify lo pide solo y tarda de minutos a 24 horas. | Netlify | https://desarmaduriasaravia.cl abre con candado |
| 5 | Correr `python3 scripts/cambiar-dominio.py` para revisar y luego `--aplicar`. Hacer commit y publicar. Cambia canonical, sitemap, JSON-LD, robots, llms y feeds. | Claude | El sitemap nuevo muestra el dominio nuevo |
| 6 | Google Search Console: agregar la propiedad de dominio nueva (verificación TXT en NIC Chile), enviar el sitemap y usar **Cambio de dirección** desde la propiedad vieja. | Emir (Claude guía) | Search Console dice "Cambio de dirección en curso" |
| 7 | Perfil de Google (Maps): cambiar el sitio web. | Emir | |
| 8 | Instagram, Facebook, WhatsApp Business, Mercado Libre: cambiar el link en la bio o el perfil. | Emir | |
| 9 | Catálogo de Meta y Google Merchant: cambiar la URL del feed a `https://desarmaduriasaravia.cl/feed.xml`. | Emir (Claude guía) | El feed se procesa sin errores |
| 10 | Pagos y logins (Webpay, Mercado Pago, Mercado Libre, WhatsApp de Meta): pasar de uno en uno al dominio nuevo, **cada uno con una compra o conexión de prueba**. **Corrección 04-12:** NO siguen funcionando solos: webpay-create-transaction, mp-create-preference y webpay-receipt solo aceptan llamadas desde https://autopartschile.cl (cabecera Access-Control-Allow-Origin). Si el dominio nuevo pasa a ser el principal y autopartschile.cl redirige a él, el navegador bloquea todos los pagos ("No pudimos generar el link de pago (Failed to fetch)"). Antes del paso 3: desplegar esas 3 funciones aceptando ambos dominios y probar con una compra. | Claude + Emir | Compra de prueba aprobada; va ANTES de cambiar el dominio principal |
| 11 | Material impreso nuevo (tarjetas, etiquetas, letreros) con el dominio nuevo. | Emir | |

## Reglas

- **No soltar autopartschile.cl.** Hay que renovarlo al menos 2 años más: es lo que mantiene las redirecciones, los links viejos en grupos de Facebook y los correos.
- Los correos @autopartschile.cl no cambian con este paso. Mover el correo es otro trabajo y no es urgente.
- No cambiar URLs de páginas al mismo tiempo. Solo cambia el dominio; las rutas (/catalogo, /repuesto/...) quedan iguales.
- Revisar Search Console a las 2 y a las 6 semanas: páginas indexadas en el dominio nuevo y errores 404.
