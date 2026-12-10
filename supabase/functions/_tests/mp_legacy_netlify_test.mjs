// Prueba: el enlace antiguo de Netlify (create-mp-preference) ya no cobra ni llama a nada externo.
// Uso: node supabase/functions/_tests/mp_legacy_netlify_test.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let llamadas = 0;
globalThis.fetch = async () => { llamadas++; throw new Error("no debería llamar a la red"); };
process.env.MP_ACCESS_TOKEN = "token-de-prueba";
const { handler } = require("../../../netlify/functions/create-mp-preference.js");
let ok = 0, fallos = 0;
async function caso(n, ev, esperado) {
  llamadas = 0;
  const r = await handler(ev);
  const loc = (r.headers || {}).Location || "";
  const bien = r.statusCode === esperado.status && (!esperado.loc || esperado.loc.test(loc)) && llamadas === 0;
  bien ? ok++ : fallos++;
  console.log((bien ? "  ✓ " : "  ✗ ") + n + (bien ? "" : " → " + r.statusCode + " " + loc + " llamadas=" + llamadas));
}
await caso("SKU válido: redirige a la ficha, sin cobrar", { httpMethod: "GET", queryStringParameters: { sku: "CEL0813-011" } }, { status: 302, loc: /^https:\/\/desarmaduriasaravia\.cl\/producto\.html\?sku=CEL0813-011$/ });
await caso("Sin SKU: redirige a WhatsApp", { httpMethod: "GET", queryStringParameters: {} }, { status: 302, loc: /^https:\/\/wa\.me\/56953817335/ });
await caso("SKU con caracteres raros: WhatsApp, no se refleja en la URL", { httpMethod: "GET", queryStringParameters: { sku: "x\"><script>" } }, { status: 302, loc: /^https:\/\/wa\.me\// });
await caso("SKU que intenta otra ruta: WhatsApp", { httpMethod: "GET", queryStringParameters: { sku: "../admin" } }, { status: 302, loc: /^https:\/\/wa\.me\// });
await caso("POST: 405", { httpMethod: "POST", queryStringParameters: { sku: "A1" } }, { status: 405 });
console.log(`\n${ok} pruebas OK, ${fallos} fallidas`);
process.exit(fallos ? 1 : 0);
