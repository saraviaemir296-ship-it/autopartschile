/**
 * Anti-copia y anti-scraping de autopartschile.cl (02-12-2026).
 *
 * Qué bloquea (403). Las fotos nunca se bloquean (las descargan ML, Meta y el lector de N° de parte con IA):
 *  - Robots de entrenamiento de IA y recolección masiva (GPTBot, ClaudeBot, CCBot, Bytespider, Meta...): todo el sitio.
 *  - Programas para copiar sitios completos (HTTrack, wget, Firecrawl, Scrapy, SiteSucker...): todo el sitio.
 *  - Navegadores automáticos y librerías de scraping (HeadlessChrome, python-requests, curl...): las páginas.
 *    Las imágenes siguen pasando, porque Mercado Libre y Meta las descargan con programas de este tipo.
 *  - Asistentes de IA que leen una página a pedido de un usuario (ChatGPT-User, Claude-User, Perplexity-User):
 *    solo la portada, el catálogo y los archivos de diseño (CSS/JS). Así no pueden "clonar el sitio",
 *    pero sí pueden leer la ficha de un repuesto cuando un cliente pregunta por él.
 *
 * Qué NO toca: navegadores normales, Google, Bing, la búsqueda de ChatGPT/Claude/Perplexity,
 * ni las vistas previas de WhatsApp, Facebook, Instagram, X y Telegram.
 *
 * Solo se ejecuta cuando el user-agent coincide con la lista (config.header), así que no agrega
 * demora ni costo a las visitas normales. Si falla, el sitio sigue funcionando (onError: bypass).
 */
const IA_ENTRENAMIENTO = /(GPTBot|ClaudeBot|Claude-Web|anthropic-ai|meta-externalagent|Amazonbot|CCBot|Bytespider|cohere-ai|cohere-training-data-crawler|Diffbot|AI2Bot|Timpibot|ImagesiftBot|omgili)/i;
const COPIADORES = /(HTTrack|wget|WebCopier|WebZIP|Teleport|Offline Explorer|SiteSucker|WebReaper|Scrapy|firecrawl|Crawl4AI|PhantomJS)/i;
const AUTOMATICOS = /(HeadlessChrome|python-requests|python-urllib|aiohttp|python-httpx|Go-http-client|node-fetch|axios\/|curl\/|libwww-perl|okhttp|Java\/)/i;
const IA_A_PEDIDO = /(ChatGPT-User|Claude-User|Perplexity-User|MistralAI-User)/i;
const PERMITIDOS = /(Googlebot|Google-InspectionTool|Storebot-Google|AdsBot-Google|Mediapartners-Google|bingbot|BingPreview|DuckDuckBot|Applebot\/|facebookexternalhit|Facebot|WhatsApp|Twitterbot|LinkedInBot|TelegramBot|Slackbot|Discordbot|Chrome-Lighthouse)/i;
const ARCHIVO = /\.(css|js|mjs|map|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|json|xml|txt|pdf)$/i;
const IMAGEN = /\.(png|jpe?g|webp|avif|gif|svg|ico)$/i;
const DISENO = /\.(css|js|mjs|map)$/i;
const PORTADA = /^\/(index\.html)?$|^\/catalogo(\.html)?$/i;

const prohibido = () =>
  new Response('Acceso no autorizado para robots, programas de copia o extracción automática de datos.\n', {
    status: 403,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });

export default async (request) => {
  const ua = request.headers.get('user-agent') || '';
  const ruta = new URL(request.url).pathname;
  // Las fotos pasan siempre: Mercado Libre, Meta y la lectura de N° de parte con IA las descargan con estos programas.
  if (IMAGEN.test(ruta)) return;
  if (IA_ENTRENAMIENTO.test(ua) || COPIADORES.test(ua)) return prohibido();
  if (PERMITIDOS.test(ua)) return; // buscadores y vistas previas: pasan
  if (AUTOMATICOS.test(ua) && !ARCHIVO.test(ruta)) return prohibido();
  if (IA_A_PEDIDO.test(ua) && (PORTADA.test(ruta) || DISENO.test(ruta))) return prohibido();
  return; // sigue normal
};

export const config = {
  path: '/*',
  excludedPath: ['/robots.txt', '/llms.txt', '/0dd62e96d86b94b582a4a8060f278d9e.txt'],
  // El router de Netlify solo invoca la función si el user-agent coincide con esta expresión.
  header: {
    'user-agent':
      '(GPTBot|ClaudeBot|Claude-Web|anthropic-ai|meta-externalagent|Amazonbot|CCBot|Bytespider|cohere-ai|cohere-training-data-crawler|Diffbot|AI2Bot|Timpibot|ImagesiftBot|omgili|HTTrack|[Ww]get|WebCopier|WebZIP|Teleport|Offline Explorer|SiteSucker|WebReaper|Scrapy|[Ff]irecrawl|Crawl4AI|PhantomJS|HeadlessChrome|python-requests|[Pp]ython-urllib|aiohttp|python-httpx|Go-http-client|node-fetch|axios/|curl/|libwww-perl|okhttp|Java/|ChatGPT-User|Claude-User|Perplexity-User|MistralAI-User)',
  },
  onError: 'bypass',
};
