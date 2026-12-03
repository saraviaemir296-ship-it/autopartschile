/**
 * Anti-copia de autopartschile.cl (02-12-2026; abierto a la IA el 03-12-2026 por decisión de Emir: GEO al máximo).
 *
 * Qué bloquea (403). Las fotos nunca se bloquean (las descargan ML, Meta y el lector de N° de parte con IA):
 *  - Programas para copiar sitios completos (HTTrack, SiteSucker, WebCopier...): todo el sitio.
 *  - Revendedores de datos (Bytespider, Diffbot, omgili, Timpibot, ImagesiftBot): todo el sitio.
 *
 * Qué NO toca: navegadores normales, Google, Bing, todos los asistentes y buscadores de IA
 * (ChatGPT, Claude, Gemini, Perplexity, Meta AI, Apple, Copilot, Mistral), sus rastreadores de
 * entrenamiento y lectura a pedido, ni las vistas previas de WhatsApp, Facebook, Instagram, X y Telegram.
 * Que la IA conozca el catálogo hace que recomiende la desarmaduría cuando un cliente pregunta por una pieza.
 *
 * Solo se ejecuta cuando el user-agent coincide con la lista (config.header), así que no agrega
 * demora ni costo a las visitas normales. Si falla, el sitio sigue funcionando (onError: bypass).
 */
const BLOQUEADOS = /(HTTrack|WebCopier|WebZIP|Teleport|Offline Explorer|SiteSucker|WebReaper|Bytespider|Diffbot|omgili|Timpibot|ImagesiftBot)/i;
const IMAGEN = /\.(png|jpe?g|webp|avif|gif|svg|ico)$/i;

const prohibido = () =>
  new Response('Acceso no autorizado para programas de copia o reventa de datos.\n', {
    status: 403,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });

export default async (request) => {
  const ua = request.headers.get('user-agent') || '';
  const ruta = new URL(request.url).pathname;
  if (IMAGEN.test(ruta)) return;
  if (BLOQUEADOS.test(ua)) return prohibido();
  return; // sigue normal
};

export const config = {
  path: '/*',
  excludedPath: ['/robots.txt', '/llms.txt', '/llms-full.txt', '/0dd62e96d86b94b582a4a8060f278d9e.txt'],
  // El router de Netlify solo invoca la función si el user-agent coincide con esta expresión.
  header: {
    'user-agent': '(HTTrack|WebCopier|WebZIP|Teleport|Offline Explorer|SiteSucker|WebReaper|Bytespider|Diffbot|omgili|Timpibot|ImagesiftBot)',
  },
  onError: 'bypass',
};
