#!/usr/bin/env node
/**
 * Arma dist/ con SOLO los archivos públicos del sitio (lista blanca) y lo valida.
 * Netlify publica dist/ en vez de la raíz del repo, así que un informe, CSV o
 * configuración nueva en el repo ya no puede quedar publicada por accidente.
 *
 * Si alguna validación falla, el proceso sale con código 1: Netlify marca el
 * deploy como fallido y deja el sitio anterior funcionando (no se reemplaza una
 * versión buena por una incompleta).
 *
 * Uso: node scripts/build-public.js            (arma y valida)
 *      node scripts/build-public.js --check    (solo valida un dist/ ya armado)
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

// ---- Lista blanca ----------------------------------------------------------
const DIRS_PUBLICOS = ['admin', 'fonts', 'img', 'js'];
const RAIZ_PUBLICA = [
  /^[a-z0-9-]+\.html$/,            // páginas
  /^[a-z0-9-]+\.js$/,              // cart.js, checkout.js, gallery.js, receipt.js
  /^styles\.css$/,
  /^favicon\.ico$/,
  /^robots\.txt$/,
  /^sitemap\.xml$/,
  /^llms\.txt$/,
  /^[0-9a-f]{32}\.txt$/,           // llave de IndexNow (debe ser pública)
];
// Nunca deben llegar a dist/, aunque estén dentro de una carpeta pública.
const EXT_PROHIBIDAS = /\.(md|csv|sql|py|toml|ts|env|log|sh|ya?ml|bak|zip|psd)$/i;

// Pisos mínimos: si el build queda bajo esto, algo se perdió y no se publica.
const MINIMOS = { html_raiz: 60, img: 3000 };
const OBLIGATORIOS = ['index.html', '404.html', 'sitemap.xml', 'robots.txt', 'styles.css', 'cart.js', 'checkout.js', 'catalogo.html', 'checkout.html'];

// ---- Utilidades ------------------------------------------------------------
function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

function build() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST);
  let n = 0;
  for (const f of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!f.isFile() || !RAIZ_PUBLICA.some((re) => re.test(f.name))) continue;
    fs.copyFileSync(path.join(ROOT, f.name), path.join(DIST, f.name));
    n++;
  }
  for (const d of DIRS_PUBLICOS) {
    for (const rel of walk(path.join(ROOT, d))) {
      if (EXT_PROHIBIDAS.test(rel)) continue;
      const dst = path.join(DIST, d, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(ROOT, d, rel), dst);
      n++;
    }
  }
  return n;
}

// Rutas que Netlify resuelve con redirecciones o funciones (no son archivos).
function rutasDeRedirects() {
  const toml = fs.readFileSync(path.join(ROOT, 'netlify.toml'), 'utf8');
  const out = [];
  for (const m of toml.matchAll(/^\s*from\s*=\s*"([^"]+)"/gm)) {
    let from = m[1];
    if (/^https?:/.test(from)) continue;
    out.push(from.replace(/[:][a-z]+.*$/i, '').replace(/\*.*$/, ''));
  }
  return out.filter(Boolean);
}

function validar() {
  const errores = [];
  const avisos = [];
  const files = new Set(walk(DIST));

  // 1. Nada prohibido.
  for (const f of files) if (EXT_PROHIBIDAS.test(f)) errores.push(`archivo prohibido publicado: ${f}`);
  for (const f of files) if (!f.includes('/') && !RAIZ_PUBLICA.some((re) => re.test(f))) errores.push(`archivo fuera de la lista blanca en la raíz: ${f}`);

  // 2. Obligatorios y pisos mínimos.
  for (const f of OBLIGATORIOS) if (!files.has(f)) errores.push(`falta archivo obligatorio: ${f}`);
  const htmlRaiz = [...files].filter((f) => !f.includes('/') && f.endsWith('.html')).length;
  const img = [...files].filter((f) => f.startsWith('img/')).length;
  if (htmlRaiz < MINIMOS.html_raiz) errores.push(`solo ${htmlRaiz} páginas en la raíz (mínimo ${MINIMOS.html_raiz})`);
  if (img < MINIMOS.img) errores.push(`solo ${img} imágenes (mínimo ${MINIMOS.img})`);

  // 3. Enlaces internos y sitemap: cada ruta local debe existir o estar cubierta por una redirección/función.
  const prefijos = rutasDeRedirects();
  const resuelve = (url) => {
    let p = decodeURIComponent(url.split(/[?#]/)[0]);
    if (!p || p === '/') return files.has('index.html');
    if (p.startsWith('/.netlify/')) return true;
    if (prefijos.some((pre) => pre !== '/' && (p === pre || p.startsWith(pre.endsWith('/') ? pre : pre + '/') || p === pre.replace(/\/$/, '')))) return true;
    const rel = p.replace(/^\//, '');
    return files.has(rel) || files.has(rel + '.html') || files.has(rel.replace(/\/$/, '') + '/index.html');
  };

  const rotos = new Map();
  for (const f of files) {
    if (!f.endsWith('.html')) continue;
    const html = fs.readFileSync(path.join(DIST, f), 'utf8');
    const dir = path.posix.dirname('/' + f);
    const refs = [];
    for (const m of html.matchAll(/\s(?:href|src)\s*=\s*["']([^"'<>{}$]+)["']/gi)) refs.push(m[1]);
    for (const m of html.matchAll(/\ssrcset\s*=\s*["']([^"']+)["']/gi)) for (const part of m[1].split(',')) refs.push(part.trim().split(/\s+/)[0]);
    for (let r of refs) {
      r = r.trim();
      if (!r || /^(https?:|\/\/|#|mailto:|tel:|data:|javascript:|sms:|whatsapp:|blob:)/i.test(r)) continue;
      const abs = r.startsWith('/') ? r : path.posix.normalize(path.posix.join(dir, r));
      if (!resuelve(abs)) {
        const k = abs.split(/[?#]/)[0];
        if (!rotos.has(k)) rotos.set(k, new Set());
        rotos.get(k).add(f);
      }
    }
  }

  const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  const sitemapRotos = [];
  for (const m of sitemap.matchAll(/<loc>\s*https?:\/\/[^/<]+([^<]*)<\/loc>/g)) if (!resuelve(m[1] || '/')) sitemapRotos.push(m[1]);
  for (const u of sitemapRotos) errores.push(`URL del sitemap sin archivo: ${u}`);

  return { errores, avisos, rotos, files, htmlRaiz, img };
}

// ---- Main ------------------------------------------------------------------
(async () => {
const soloCheck = process.argv.includes('--check');
const copiados = soloCheck ? null : build();
// SV-0132: precios y piezas de las páginas repuestos-*.html salen de la base en cada build.
// --sin-base (solo local, nunca en Netlify) permite construir sin red; queda avisado.
const erroresBase = [];
if (!soloCheck) {
  const sinBase = process.argv.includes('--sin-base');
  if (sinBase && process.env.NETLIFY) erroresBase.push('--sin-base no se permite en Netlify');
  else if (sinBase) console.log('build-public: AVISO, --sin-base: páginas de repuestos sin conciliar con la base (no publicar así)');
  else {
    try { erroresBase.push(...(await require('./conciliar-repuestos').conciliarDist(DIST, ROOT)).errores); }
    catch (e) { erroresBase.push('conciliación con la base falló: ' + e.message); }
  }
}
const r = validar();
r.errores.push(...erroresBase);
// Enlaces rotos: se comparan con la lista conocida (enlaces que ya estaban rotos antes del cambio).
// Un enlace roto NUEVO detiene el deploy; uno ya conocido solo se avisa.
const conocidosPath = path.join(__dirname, 'build-public.enlaces-conocidos.json');
const conocidos = new Set(fs.existsSync(conocidosPath) ? JSON.parse(fs.readFileSync(conocidosPath, 'utf8')) : []);
const nuevos = [...r.rotos.keys()].filter((k) => !conocidos.has(k)).sort();
for (const k of nuevos) r.errores.push(`enlace interno roto: ${k} (en ${[...r.rotos.get(k)].slice(0, 3).join(', ')})`);
const yaConocidos = [...r.rotos.keys()].filter((k) => conocidos.has(k));

if (process.argv.includes('--write-known')) {
  fs.writeFileSync(conocidosPath, JSON.stringify([...r.rotos.keys()].sort(), null, 2) + '\n');
  console.log(`build-public: ${r.rotos.size} enlaces rotos guardados como conocidos en ${path.relative(ROOT, conocidosPath)}`);
}

console.log(`build-public: ${copiados === null ? '(solo validación)' : copiados + ' archivos copiados'} · ${r.files.size} en dist/ · ${r.htmlRaiz} páginas · ${r.img} imágenes`);
if (yaConocidos.length) console.log(`build-public: aviso, ${yaConocidos.length} enlaces rotos que ya existían antes (no bloquean): ${yaConocidos.slice(0, 10).join(', ')}${yaConocidos.length > 10 ? '…' : ''}`);
if (r.errores.length) {
  console.error(`build-public: FALLÓ con ${r.errores.length} error(es). No se publica; Netlify mantiene el deploy anterior.`);
  for (const e of r.errores.slice(0, 50)) console.error('  - ' + e);
  process.exit(1);
}
console.log('build-public: OK');
})();
