# Agente buscador de clientes en grupos de Facebook

**Qué hace:** recorre los 63 grupos donde Emir es miembro, encuentra a quien busca repuestos y le responde primero con precio, foto, link, ubicación y WhatsApp. Lo que no tenemos queda registrado como demanda (qué comprar).

**Quién hace qué:**
- Agente en el Chrome de Emir (Cowork o la extensión de Claude): lee los grupos y comenta. Facebook no permite hacerlo por API; un robot en un servidor arriesga la cuenta.
- Sistema (Supabase): busca en el stock con sinónimos, modelo y lado, arma el comentario y lleva el registro (`grupos_pedidos`).
- Emir: aprueba desde el celular en `/admin/grupos-clientes.html` (le llega un aviso por cada cliente con stock). **Desde el 29-11 el automático está encendido** (`grupos_pedidos_auto = true`): los pedidos sin dudas (hay stock, hay foto, no hay que preguntar color/versión/lado) se comentan sin esperar a Emir; los con dudas siguen esperando su aprobación. Se enciende/apaga y se cambia el tope en la tarjeta "Modo de trabajo" de la misma página (RPC `grupos_config`, solo administrador).

**Ritmo y cuidado de la cuenta:** máximo 10 comentarios al día la primera semana (`grupos_comentarios_max_dia`; subir a 20 solo tras 1-2 semanas sin avisos de Facebook), 1 a 2 minutos entre cada uno, nunca dos veces el mismo post, nunca mensajes privados, se detiene ante cualquier aviso de Facebook.

## Texto para Cowork (tarea programada cada 3 horas, 9:00 a 21:00)
> Abre https://autopartschile.cl/admin/grupos-clientes.html (sesión de Emir) y sigue "Instrucciones para el agente": Parte A con los 10 grupos que te da "Grupos a revisar" (posts de las últimas 48 h, una línea JSON por pedido, Registrar, marcar cada grupo como revisado) y luego Parte B: comenta uno por uno los comentarios aprobados hasta que diga vacía o tope, marcando el resultado de cada uno. No mandes mensajes privados ni comentes nada que no salga de esa página. Si Facebook muestra un aviso, para.

## Primera vez
Dejar que haga una ronda y revisar en Facebook los 2 o 3 primeros comentarios antes de dejarlo solo.
