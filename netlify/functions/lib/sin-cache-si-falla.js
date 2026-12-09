// Si alguna consulta a Supabase falló durante la petición, la página se armó con datos
// incompletos: no debe quedar guardada en el CDN (durable la compartiría ~70 min).
// Cada invocación de Lambda atiende una petición a la vez, así que la marca global es segura.
function marcarFallo() { globalThis.__sbFallo = true; }
function envolver(handler) {
  return async (event, context) => {
    globalThis.__sbFallo = false;
    const r = await handler(event, context);
    if (globalThis.__sbFallo && r && r.headers) {
      const h = { ...r.headers, 'Cache-Control': 'no-store' };
      delete h['Netlify-CDN-Cache-Control'];
      r.headers = h;
    }
    return r;
  };
}
module.exports = { marcarFallo, envolver };
