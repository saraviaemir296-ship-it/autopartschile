// Sirve el sitio local (estáticos + funciones Netlify) en http://local.test para Playwright.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
// Estáticos: dist/ si ya se armó (igual que Netlify publica); si no, la raíz del repo.
const STATIC = fs.existsSync(path.join(ROOT, 'dist', 'index.html')) ? path.join(ROOT, 'dist') : ROOT;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.avif': 'image/avif' };
const fn = (n) => require(path.join(ROOT, 'netlify/functions', n + '.js')).handler;
const ROUTES = [
  [/^\/repuestos(\/.*)?$/, 'marca'],
  [/^\/suzuki(\/.*)?$/, 'modelo'],
  [/^\/repuesto\/.+/, 'repuesto'],
  [/^\/vehiculo$/, 'vehiculo'],
];
async function serve(route) {
  const u = new URL(route.request().url());
  let p = decodeURIComponent(u.pathname);
  for (const [re, name] of ROUTES) {
    if (re.test(p)) {
      const qs = Object.fromEntries(u.searchParams);
      const r = await fn(name)({ path: p, rawUrl: u.href, queryStringParameters: qs, headers: {}, httpMethod: 'GET' });
      return route.fulfill({ status: r.statusCode || 200, body: r.body || '', headers: Object.assign({ 'content-type': 'text/html; charset=utf-8' }, r.headers && r.headers.Location ? { location: 'http://local.test' + r.headers.Location } : {}) });
    }
  }
  if (p === '/catalogo') p = '/catalogo.html';
  if (p.endsWith('/')) p += 'index.html';
  let f = path.join(STATIC, p);
  if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!f.startsWith(STATIC) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: '' });
  route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
}
module.exports = { serve };
