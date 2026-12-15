// SV-0216: "Comprar ahora" manda add_to_cart (no begin_checkout) y el checkout manda
// una sola begin_checkout por sesión, aunque se recargue.
// Uso: node scripts/pruebas/eventos-embudo.js http://localhost:8766/_ficha-prueba.html
// (la ficha se renderiza antes con netlify/functions/repuesto.js; el SKU debe existir y tener stock,
// porque el checkout vacía el carrito si la pieza no está disponible).
const { chromium } = require("playwright");

const FICHA = process.argv[2];
if (!FICHA) { console.error("Falta la URL de la ficha"); process.exit(2); }
const BASE = new URL(FICHA).origin;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // Sin red a terceros (GA, Meta) y sin POST: solo contamos lo que el sitio empuja a dataLayer.
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (route.request().method() !== "GET") return route.abort();
    if (u.startsWith(BASE) || u.includes("supabase.co")) return route.continue();
    return route.abort();
  });
  await page.addInitScript(() => {
    const dl = [];
    dl.push = function (a) {
      try {
        if (a && a[0] === "event") {
          const ev = JSON.parse(sessionStorage.getItem("test_ev") || "[]");
          ev.push(a[1]);
          sessionStorage.setItem("test_ev", JSON.stringify(ev));
        }
      } catch (e) {}
      return Array.prototype.push.call(this, a);
    };
    window.dataLayer = dl;
  });

  let fallas = 0;
  const ok = (cond, msg) => { console.log((cond ? "OK  " : "FALLA ") + msg); if (!cond) fallas++; };
  const eventos = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("test_ev") || "[]"));
  const cuenta = (ev, n) => ev.filter((x) => x === n).length;

  await page.goto(FICHA, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.apcCart);
  await page.evaluate(() => localStorage.removeItem("apc_cart_v1"));
  const btn = (await page.$("#rpBuyMain")) || (await page.$("#rpBuy"));
  ok(!!btn, "la ficha tiene el botón Comprar ahora");
  await Promise.all([page.waitForURL(/\/checkout/), btn.click()]);
  await page.waitForLoadState("load");
  await page.waitForTimeout(1500);

  let ev = await eventos();
  ok(cuenta(ev, "add_to_cart") === 1, "Comprar ahora manda 1 add_to_cart (hay " + cuenta(ev, "add_to_cart") + ")");
  ok(cuenta(ev, "begin_checkout") === 1, "llegar al checkout manda 1 begin_checkout (hay " + cuenta(ev, "begin_checkout") + ")");

  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(1200);
  ev = await eventos();
  ok(cuenta(ev, "begin_checkout") === 1, "recargar el checkout no repite begin_checkout (hay " + cuenta(ev, "begin_checkout") + ")");

  // Volver a la ficha y apretar Comprar ahora con la pieza ya en el carrito: no suma otro add_to_cart.
  await page.goto(FICHA, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.apcCart);
  const btn2 = (await page.$("#rpBuyMain")) || (await page.$("#rpBuy"));
  await Promise.all([page.waitForURL(/\/checkout/), btn2.click()]);
  await page.waitForTimeout(1200);
  ev = await eventos();
  ok(cuenta(ev, "add_to_cart") === 1, "si ya estaba en el carrito no repite add_to_cart (hay " + cuenta(ev, "add_to_cart") + ")");
  ok(cuenta(ev, "begin_checkout") === 1, "sigue habiendo 1 begin_checkout en la sesión");
  const carrito = await page.evaluate(() => JSON.parse(localStorage.getItem("apc_cart_v1") || "[]"));
  ok(carrito.length === 1 && (carrito[0].qty || 1) === 1, "el carrito tiene 1 unidad, no 2");

  await browser.close();
  console.log(fallas ? fallas + " falla(s)" : "Todo OK");
  process.exit(fallas ? 1 : 0);
})();
