// Guardián: reglas que ningún cambio puede romper. Sale con código 1 si encuentra algo.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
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
}
if (fails.length) { console.error('REGLAS ROTAS:\n- ' + fails.join('\n- ')); process.exit(1); }
console.log(`Reglas OK (${files.length} archivos revisados)`);
