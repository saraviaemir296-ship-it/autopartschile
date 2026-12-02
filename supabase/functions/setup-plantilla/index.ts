// One-shot ya ejecutado (copiaba la plantilla de Marketplace al bucket "tools").
// Desactivado el 02-12-2026: era público y escribía con la clave de servicio. Si hace falta de nuevo, se reactiva a mano.
Deno.serve(() => new Response("Gone", { status: 410 }));
