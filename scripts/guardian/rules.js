// Guardián: reglas que ningún cambio puede romper. Sale con código 1 si encuentra algo.
const fs = require('fs'), path = require('path'), { execSync, execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..');
const files = execSync('git ls-files', { cwd: ROOT }).toString().split('\n')
  .filter(f => /\.(js|ts|html|css|json|toml|md|sql|txt|yml|yaml|sh|py)$/.test(f) && !f.startsWith('scripts/guardian/'));
const fails = [];
const add = (f, why) => fails.push(`${f}: ${why}`);
for (const f of files) {
  let t; try { t = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { continue; }
  // 1) Claves secretas
  for (const jwt of t.match(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g) || []) {
    try { const p = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()); if (p.role && p.role !== 'anon') add(f, `JWT con rol "${p.role}" (clave privada)`); } catch (e) {}
  }
  if (/sb_secret_[A-Za-z0-9]{10,}/.test(t)) add(f, 'clave secreta de Supabase (sb_secret_)');
  if (/-----BEGIN (RSA |EC )?PRIVATE KEY-----/.test(t)) add(f, 'llave privada');
  if (/APP_USR-\d{6,}-\d{6}-[a-f0-9]{20,}/.test(t)) add(f, 'access token de Mercado Pago');
  if (/\bsk_live_[A-Za-z0-9]{10,}/.test(t)) add(f, 'clave sk_live');
  if (/\b(ghp|github_pat)_[A-Za-z0-9_]{20,}/.test(t)) add(f, 'token de GitHub');
  if (/\bEAA[A-Za-z0-9]{60,}/.test(t)) add(f, 'token de Meta/Facebook');
  if (/\bsk-ant-[A-Za-z0-9_-]{20,}/.test(t)) add(f, 'clave de Anthropic');
  // 2) Nombres internos de modelos de IA en el repo público
  if (/\.(md|html|txt)$/.test(f) && /claude-(opus|sonnet|haiku|fable)-\d/i.test(t)) add(f, 'identificador de modelo de IA');
  // 3) Migraciones destructivas
  if (/^supabase\/migrations\//.test(f) && /\b(drop\s+table|truncate|delete\s+from\s+(orders|pedidos|payments|pagos|transactions))\b/i.test(t)) add(f, 'migración destructiva (drop/truncate/delete)');
  // 4) Funciones SECURITY DEFINER nuevas (migraciones desde el 10-12-2026). Supabase deja que anon y PUBLIC ejecuten
  //    por defecto toda función nueva del esquema public vía /rest/v1/rpc. La misma migración debe revocarlo y fijar
  //    search_path. Lo que se otorgue a authenticated debe validar el rol dentro de la función.
  const mig = /^supabase\/migrations\/(\d{8})/.exec(f);
  if (mig && mig[1] >= '20261210') for (const msg of revisarDefiner(t)) add(f, msg);
  // 4b) Ventas y caja (18-12): la caja tiene cuentas de la desarmaduría (DES), Grúas (GRU), personales (PER) y SCD.
  //     Toda migración nueva que sume ingresos, gastos o plata debe filtrar por entidad, o mezcla los negocios
  //     (pasó: el historial mostró $3,4M de gastos cuando la desarmaduría tenía $1,4M). Y las ventas no se leen de
  //     v_ventas (solo pedidos web + registro antiguo: daba $0 este mes). Excepción por línea: "guardian: caja-ok".
  if (mig && f >= 'supabase/migrations/20261218e') {
    const sinOk = t.split('\n').filter((l) => !/guardian:\s*caja-ok/.test(l)).join('\n');
    if (/finance\.accounts/.test(sinOk) && /('income'|'expense'|is_money)/.test(sinOk) && !/entity/.test(sinOk)) add(f, 'suma la caja sin filtrar entity (mezcla desarmaduría, Grúas y personal)');
    if (/from\s+v_ventas\b/i.test(sinOk)) add(f, 'lee ventas de v_ventas: use la caja (public.ventas_des o finance con entity = \'DES\')');
  }
}

// 5) URLs limpias (SV-0186): toda página indexable de la raíz necesita su 301 /pagina.html -> /pagina en netlify.toml,
//    y los enlaces internos de las páginas públicas no apuntan a /pagina.html (Google las ve como alternativas).
{
  const toml = fs.readFileSync(path.join(ROOT, 'netlify.toml'), 'utf8');
  const conRegla = new Set([...toml.matchAll(/from\s*=\s*"\/([^"\/]+)\.html"/g)].map((m) => m[1]));
  const raiz = files.filter((f) => /^[^\/]+\.html$/.test(f));
  for (const f of raiz) {
    const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const noindex = /<meta\s+name="robots"\s+content="[^"]*noindex/i.test(t);
    const b = f.slice(0, -5);
    if (!noindex && !conRegla.has(b)) add(f, `página indexable sin 301 "/${b}.html" en netlify.toml`);
    const malos = [...t.matchAll(/href="\/([a-z0-9-]+)\.html(?=["#?])/gi)].map((m) => m[1]).filter((x) => raiz.includes(x + '.html'));
    if (malos.length) add(f, `enlace interno a /${malos[0]}.html (use /${malos[0] === 'index' ? '' : malos[0]})`);
  }
}

// 6) Trato de usted (SV-0185): el texto que ve el cliente no tutea. Se revisan las páginas de la raíz y el JS público
//    (sin comentarios, URLs ni href/src). Solo marcas inequívocas de "tú"; los imperativos se revisan a mano.
//    También las páginas que arma el servidor (netlify/functions) y la descripción que va a Mercado Libre (17-dic:
//    "pregúntanos" se había colado ahí). Una línea con el comentario "guardian: tuteo-ok" queda fuera (p. ej. el
//    mensaje de WhatsApp que escribe el propio cliente).
{
  const TU = /(?<![\wáéíóúñ/-])(tu|tus|tú|te|ti|contigo|tienes|puedes|quieres|necesitas|buscas|escríbenos|envíanos|mándanos|llámanos|déjanos|contáctanos|cuéntanos|pídenos|pregúntanos|tuyo|tuya|tuyos|tuyas)(?![\wáéíóúñ/-])/i;
  const publicos = files.filter((f) => /^[^\/]+\.html$/.test(f) || /^js\/apc-[\w-]+\.js$/.test(f) || f === 'cart.js' || f === 'checkout.js'
    || (/^netlify\/functions\/.+\.js$/.test(f) && !/\.test\.js$/.test(f)) || f === 'supabase/functions/meli-publish/index.ts');
  for (const f of publicos) {
    let t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    t = t.split('\n').map((l) => (/guardian:\s*tuteo-ok/.test(l) ? '' : l)).join('\n');
    t = t.replace(/<meta\s+name="keywords"[^>]*>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/\b(href|src|srcset|action|data-[\w-]+)\s*=\s*("[^"]*"|'[^']*')/gi, ' ')
      .replace(/https?:\/\/[^\s"'<>)]+/g, ' ')
      .replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\'"])\/\/[^\n]*/g, '$1');
    const lineas = t.split('\n');
    const i = lineas.findIndex((l) => TU.test(l));
    if (i >= 0) add(f, `texto en "tú" para el cliente: "${lineas[i].replace(/<[^>]+>/g, ' ').trim().slice(0, 90)}"`);
  }
}

// 7) Caché de styles.css (SV-0191): Netlify lo sirve "immutable" por un año, así que el navegador solo baja
//    el CSS nuevo si cambia el ?v=. Todas las páginas deben pedir la misma versión, y si styles.css cambió
//    respecto de main, la versión también tiene que cambiar.
{
  const vers = {};
  for (const f of files) {
    if (!/\.(html|js|ts)$/.test(f) || f.startsWith('dist/')) continue;
    const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of t.matchAll(/styles\.css\?v=([0-9A-Za-z]+)/g)) (vers[m[1]] = vers[m[1]] || []).push(f);
  }
  const lista = Object.keys(vers);
  if (lista.length > 1) add('styles.css', `páginas con versiones distintas del CSS: ${lista.map((v) => `${v} (${vers[v].length}, p. ej. ${vers[v][0]})`).join(', ')}`);
  try {
    const main = execFileSync('git', ['rev-parse', '--verify', '-q', 'origin/main'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const cambio = execFileSync('git', ['diff', '--name-only', main, '--', 'styles.css'], { cwd: ROOT }).toString().trim();
    const vMain = (execFileSync('git', ['show', `${main}:index.html`], { cwd: ROOT }).toString().match(/styles\.css\?v=([0-9A-Za-z]+)/) || [])[1];
    if (cambio && lista.length === 1 && lista[0] === vMain) add('styles.css', `cambió respecto de main pero sigue con ?v=${vMain}: súbale la versión en todas las páginas`);
  } catch (e) { /* sin origin/main (clon superficial): solo se revisa la consistencia */ }
}

// 9) Caché de cart.js y /js/*.js (SV-0194): van "immutable" un año (netlify.toml), así que toda referencia
//    debe llevar ?v=, cada archivo con una sola versión en todo el sitio, y si el archivo cambió respecto
//    de main, su versión también. /js/vendor/* queda fuera (caché de un día, se carga sin versión).
{
  const refs = {};
  for (const f of files) {
    if (!/\.(html|js|ts)$/.test(f) || f.startsWith('dist/')) continue;
    const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of t.matchAll(/["'=]\/(cart\.js|js\/(?!vendor\/)[A-Za-z0-9._-]+\.js)(\?v=([0-9A-Za-z]+))?/g)) {
      const r = (refs[m[1]] = refs[m[1]] || { vers: {}, sin: [] });
      if (m[3]) (r.vers[m[3]] = r.vers[m[3]] || []).push(f); else r.sin.push(f);
    }
  }
  let main = null;
  try { main = execFileSync('git', ['rev-parse', '--verify', '-q', 'origin/main'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) {}
  for (const [js, r] of Object.entries(refs)) {
    if (r.sin.length) add(js, `se pide sin ?v= en ${r.sin.length} archivo(s), p. ej. ${r.sin[0]}: con caché immutable no se actualizaría`);
    const lista = Object.keys(r.vers);
    if (lista.length > 1) add(js, `versiones distintas: ${lista.map((v) => `${v} (${r.vers[v].length}, p. ej. ${r.vers[v][0]})`).join(', ')}`);
    if (!main || lista.length !== 1) continue;
    try {
      const cambio = execFileSync('git', ['diff', '--name-only', main, '--', js], { cwd: ROOT }).toString().trim();
      if (!cambio) continue;
      const enMain = execFileSync('git', ['grep', '-h', '-o', '-E', `/${js.replace(/\./g, '\\.')}\\?v=[0-9A-Za-z]+`, main], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
      if (enMain.includes(`?v=${lista[0]}`)) add(js, `cambió respecto de main pero sigue con ?v=${lista[0]}: súbale la versión en todas las páginas`);
    } catch (e) { /* archivo nuevo o sin referencias versionadas en main */ }
  }
}

// 8) Páginas de pago sin JavaScript en línea (SV-0221): checkout y pago-* tienen una CSP sin 'unsafe-inline'
//    en script-src (netlify.toml), así que un <script> en línea o un onclick/onerror ahí no corre en producción.
//    Los JSON-LD (type="application/ld+json") sí se permiten: no se ejecutan.
{
  for (const f of ['checkout.html', 'pago-confirmado.html', 'pago-exitoso.html', 'pago-fallido.html', 'pago-pendiente.html']) {
    const ruta = path.join(ROOT, f);
    if (!fs.existsSync(ruta)) continue;
    const t = fs.readFileSync(ruta, 'utf8');
    const enLinea = [...t.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/gi)].filter((m) => !/ld\+json/i.test(m[1]));
    if (enLinea.length) add(f, `${enLinea.length} <script> en línea: muévalo a /js (la CSP de pago lo bloquea)`);
    const ev = t.match(/<[^>]+\son[a-z]+\s*=/gi);
    if (ev) add(f, `atributo on...= en línea (${ev[0].slice(0, 60)}…): use addEventListener en /js`);
  }
  const toml = fs.readFileSync(path.join(ROOT, 'netlify.toml'), 'utf8');
  for (const r of ['/checkout', '/checkout.html', '/pago-*']) {
    const m = toml.match(new RegExp('for = "' + r.replace(/[.*]/g, '\\$&') + '"\\n  \\[headers.values\\]\\n    Content-Security-Policy = "([^"]+)"'));
    if (!m) add('netlify.toml', `falta la CSP estricta para ${r}`);
    else if (/script-src[^;]*'unsafe-inline'/.test(m[1])) add('netlify.toml', `la CSP de ${r} volvió a permitir 'unsafe-inline' en script-src`);
  }
}

function revisarDefiner(sql) {
  const out = [];
  const re = /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?(\w+)"?\s*\(/gi;
  const hits = [...sql.matchAll(re)];
  hits.forEach((m, i) => {
    const tramo = sql.slice(m.index, i + 1 < hits.length ? hits[i + 1].index : sql.length);
    if (!/security\s+definer/i.test(tramo)) return;
    const n = m[1];
    if (!/set\s+search_path/i.test(tramo)) out.push(`función SECURITY DEFINER ${n} sin "set search_path"`);
    const revoca = new RegExp(`revoke\\s+(?:all|execute)[^;]*function\\s+(?:public\\.)?"?${n}"?\\b[^;]*\\bfrom\\b[^;]*\\bpublic\\b`, 'i');
    // Revocación en un ciclo: execute format('revoke ... on function public.%s from public, ...', f) con 'nombre(args)' en la lista.
    const enCiclo = /revoke\s+(?:all|execute)\s+on\s+function\s+(?:public\.)?%[sI][^;]*\bfrom\b[^;]*\bpublic\b/i.test(sql) && new RegExp(`'${n}\\s*\\(`).test(sql);
    // "create or replace" de una función que ya existe conserva sus permisos: se declara a mano con un comentario
    // "-- guardian: conserva-permisos <nombre>" después de verificar los permisos actuales en la base.
    const conserva = /^create\s+or\s+replace/i.test(tramo) && new RegExp(`guardian:\\s*conserva-permisos\\b[^\\n]*\\b${n}\\b`, 'i').test(sql);
    if (!revoca.test(sql) && !enCiclo && !conserva) out.push(`función SECURITY DEFINER ${n} sin "revoke execute ... from public, anon" en la misma migración`);
  });
  return out;
}
if (fails.length) { console.error('REGLAS ROTAS:\n- ' + fails.join('\n- ')); process.exit(1); }
console.log(`Reglas OK (${files.length} archivos revisados)`);
