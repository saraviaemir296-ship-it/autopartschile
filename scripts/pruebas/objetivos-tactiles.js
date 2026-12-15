// Objetivos táctiles visibles bajo 44 px en iPhone 13 (SV-0195). Sale con 1 si encuentra alguno.
// Uso: [CART=json] node scripts/pruebas/objetivos-tactiles.js URL ["js a correr antes de medir"]
// Ej.: node scripts/pruebas/objetivos-tactiles.js http://localhost:8768/checkout "document.querySelector('#opt-santiago input').click()"
const { chromium, devices } = require('playwright');
(async () => {
  const url = process.argv[2], setup = process.argv[3] || '';
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  if (process.env.CART) await ctx.addInitScript(c => { try { localStorage.setItem('apc_cart_v1', c); } catch (e) {} }, process.env.CART);
  await p.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(1200);
  if (setup) await p.evaluate(setup);
  await p.waitForTimeout(500);
  const res = await p.evaluate(() => {
    const out = [];
    const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[onclick]';
    document.querySelectorAll(sel).forEach(el => {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || el.closest('[hidden],[aria-hidden=true]')) return;
      let t = el;
      if ((el.type === 'radio' || el.type === 'checkbox')) { const l = el.closest('label') || (el.id && document.querySelector('label[for="' + el.id + '"]')); if (l) t = l; else if (cs.opacity === '0') return; }
      if (el.tagName === 'INPUT' && (el.type === 'radio' || el.type === 'checkbox') && cs.opacity === '0' && t === el) return;
      const r = t.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      // Excepción WCAG 2.5.8: enlaces dentro de un párrafo de texto
      if (el.tagName === 'A' && cs.display === 'inline' && el.parentElement && /^(P|LI|SPAN|SMALL|DIV|TD|EM|B|STRONG)$/.test(el.parentElement.tagName) && [...el.parentElement.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
      if (el.closest('footer')) return;
      if (r.height < 44 || r.width < 44) {
        const name = (el.getAttribute('aria-label') || el.textContent || el.value || el.name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
        const cls = (t.className && typeof t.className === 'string' ? '.' + t.className.trim().split(/\s+/).join('.') : '');
        out.push(Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + t.tagName.toLowerCase() + cls.slice(0, 50) + ' «' + name + '»');
      }
    });
    return [...new Set(out)];
  });
  console.log(url.replace(/^https?:\/\/[^/]+/, ''), '→', res.length, 'bajo 44 px');
  res.forEach(x => console.log('  ' + x));
  await b.close();
  process.exit(res.length ? 1 : 0);
})();
