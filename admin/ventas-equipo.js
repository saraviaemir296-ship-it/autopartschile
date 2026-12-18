// Venta del mes, "Anotar venta" y "Clientes y talleres traídos" para la pantalla Hoy.
// Reglas: una venta anotada aquí NO entra a la caja sola; queda como propuesta y Emir la aprueba (Centro de mando).
// El cliente traído se prueba con la hora del sistema: el primero que anota el teléfono se queda con el cliente.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clp = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const hora = (t) => new Date(t).toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const ORIGEN = { local: 'Llegó al local', whatsapp: 'WhatsApp del negocio', web: 'Página web', mercadolibre: 'Mercado Libre', grupos: 'Grupo de Facebook (Emir)',
  marketplace_propio: 'Mi Marketplace', estado_whatsapp: 'Estado de WhatsApp', taller: 'Taller', otro: 'Otro' };
const CANAL = { marketplace_propio: 'Mi Marketplace', estado_whatsapp: 'Estado de WhatsApp', grupos: 'Grupo de Facebook', taller_visita: 'Taller visitado', taller_telefono: 'Taller por teléfono', otro: 'Otro' };
const METODO = { efectivo: 'Efectivo', transferencia: 'Transferencia', mercadopago: 'Mercado Pago' };
const ESTADO = { 'esperando a Emir': '#fff4d6;color:#8a5a00', 'pago por confirmar: NO ENTREGAR': '#fde8e8;color:#a40000', 'en caja': '#e8f9ee;color:#0a7a2f', 'ya estaba en caja': '#e8f9ee;color:#0a7a2f', rechazada: '#fde8e8;color:#a40000' };
const CSS = `.ve{background:#fff;border:1px solid #e3e3e6;border-radius:14px;padding:.9rem 1rem;margin-bottom:.6rem;color:#111}
.ve .barra{height:14px;background:#eee;border-radius:999px;overflow:hidden;margin:.5rem 0}.ve .barra i{display:block;height:100%;background:#1f8f45}
.ve .big{font-size:1.5rem;font-weight:900}.ve .m{color:#666;font-size:.88rem;margin-top:.2rem}.ve .warn{background:#fff6e5;border:1px solid #ffd28a;border-radius:10px;padding:.5rem .7rem;font-size:.88rem;margin-top:.5rem}
.ve label{display:block;font-weight:700;font-size:.9rem;margin:.6rem 0 .2rem}.ve input,.ve select{width:100%;padding:.6rem .7rem;border:1px solid #ccc;border-radius:10px;font:inherit;font-size:.95rem;background:#fff;color:#111;box-sizing:border-box}
.ve .dos{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}.ve .seg{display:flex;gap:.35rem;flex-wrap:wrap}.ve .seg button{flex:1 1 90px;border:2px solid #ddd;background:#fff;border-radius:10px;padding:.55rem .4rem;font-weight:700;cursor:pointer;color:#111}
.ve .seg button.on{border-color:#1f8f45;background:#eefbf2}.ve .cand{display:flex;justify-content:space-between;gap:.5rem;border:2px solid #e3e3e6;border-radius:10px;padding:.45rem .6rem;margin:.3rem 0;cursor:pointer;background:#fff;width:100%;text-align:left;font:inherit;color:#111}
.ve .cand.on{border-color:#1f8f45;background:#eefbf2}.ve .cand small{color:#666}.ve .go{width:100%;margin-top:.8rem;border:none;border-radius:10px;padding:.8rem;font-weight:800;font-size:1rem;background:#1f8f45;color:#fff;cursor:pointer}
.ve .go:disabled{opacity:.6}.ve .fila{display:flex;justify-content:space-between;gap:.6rem;border-top:1px solid #eee;padding:.5rem 0;font-size:.9rem}.ve .fila:first-child{border-top:none}
.ve .chip{border-radius:6px;padding:1px 7px;font-weight:700;font-size:.8rem;white-space:nowrap}.ve .ok{background:#eefbf2;color:#14532d;border-radius:10px;padding:.6rem .8rem;font-weight:700;margin-top:.6rem}
@media (max-width:640px){.ve .dos{grid-template-columns:1fr}}`;
function css() { if (!document.getElementById('ve-css')) { const s = document.createElement('style'); s.id = 've-css'; s.textContent = CSS; document.head.appendChild(s); } }
const limpiarBusqueda = (q) => q.replace(/[,()%*\\]/g, ' ').trim();

// Venta del mes contra la meta (lo que está en la caja).
export async function montarMeta(cont, supabase) {
  css();
  const { data: r, error } = await supabase.rpc('ventas_resumen');
  if (error || !r || r.oculto) { const sec = cont.closest('section'); if (sec) sec.remove(); return; }
  const pct = r.meta > 0 ? Math.min(100, Math.round((r.mes_total / r.meta) * 100)) : 0;
  cont.innerHTML = `<div class="ve">
    <div class="big">${clp(r.mes_total)} <span style="font-size:1rem;font-weight:600;color:#666">de ${clp(r.meta)} (${pct} %)</span></div>
    <div class="barra"><i style="width:${pct}%"></i></div>
    <div class="m">Ayer: <b>${clp(r.ayer_total)}</b> (${r.ayer_n} ventas) · Hoy: <b>${clp(r.hoy_total)}</b> (${r.hoy_n})</div>
    <div class="m">Faltan <b>${clp(r.falta)}</b>: unos <b>${clp(r.por_dia)} por día</b> (${r.dias_restantes} días de lunes a sábado).</div>
    ${r.pendientes_n ? `<div class="warn">${r.pendientes_n} venta(s) anotadas por el equipo (${clp(r.pendientes_total)}) esperan que Emir las pase a la caja: todavía no suman.</div>` : ''}
    ${r.traidas_n ? `<div class="m">Ventas de clientes traídos este mes: <b>${r.traidas_n}</b> (${clp(r.traidas_total)}).</div>` : ''}
    <div class="m">Cuenta lo anotado en la caja. Venta no anotada, no existe.</div></div>`;
}

// Anotar una venta (queda como propuesta para Emir).
export async function montarVentas(cont, supabase, { toast = () => {}, onDone = () => {} } = {}) {
  css();
  const st = { pid: null, metodo: 'efectivo' };
  cont.innerHTML = `<div class="ve">
    <label>Pieza (busca por N° de ficha o nombre)</label>
    <input data-ve="q" placeholder="ej. SWK14B-HOMO-DER o alternador swift" autocomplete="off">
    <div data-ve="cands"></div>
    <label>Si no está en el sistema, qué se vendió</label>
    <input data-ve="desc" placeholder="ej. 2 pernos de rueda" maxlength="150">
    <div class="dos"><div><label>Monto cobrado</label><input data-ve="monto" type="number" inputmode="numeric" min="500" step="10" placeholder="ej. 39990"></div>
      <div><label>Cómo llegó el cliente</label><select data-ve="origen">${Object.entries(ORIGEN).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
    <label>Cómo pagó</label>
    <div class="seg">${Object.entries(METODO).map(([k, v]) => `<button type="button" data-vem="${k}" class="${k === 'efectivo' ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div class="warn" data-ve="avisoPago" hidden style="background:#fde8e8;border-color:#f3a3a3;color:#7a0000"><b>⛔ No entregue la pieza todavía.</b> Una transferencia vale solo cuando <b>Emir ve la plata abonada en la app del banco</b>. La foto, el PDF o el correo del comprobante <b>no sirven</b>: se falsifican en segundos. Si el cliente tiene apuro, que pague en efectivo o espere el aviso de Emir.</div>
    <div class="dos"><div><label>Nombre del cliente</label><input data-ve="cn" maxlength="80" placeholder="opcional"></div>
      <div><label>Teléfono del cliente</label><input data-ve="ct" inputmode="tel" maxlength="16" placeholder="pídelo siempre"></div></div>
    <div class="m">Con el teléfono se le vuelve a escribir y, si alguien del equipo lo anotó antes como cliente traído, la venta queda a su nombre.</div>
    <button class="go" data-ve="anotar">Anotar venta</button>
    <div data-ve="res"></div>
  </div>
  <h3 style="font-size:.95rem;margin:.8rem 0 .3rem">Ventas anotadas (7 días)</h3><div data-ve="lista"></div>`;
  const $ = (k) => cont.querySelector(`[data-ve="${k}"]`);
  async function lista() {
    const { data, error } = await supabase.rpc('ventas_equipo_lista', { p_dias: 7 });
    if (error) { $('lista').innerHTML = `<div class="empty">No pude cargar: ${esc(error.message)}</div>`; return; }
    const L = data || [];
    $('lista').innerHTML = L.length ? `<div class="ve">${L.map((v) => `<div class="fila"><div><b>${esc(v.descripcion)}</b><div class="m">${hora(v.fecha)} · ${esc(v.quien)} · ${esc(METODO[v.metodo] || v.metodo)} · ${esc(ORIGEN[v.origen] || v.origen)}${v.cliente ? ' · ' + esc(v.cliente) : ''}${v.traido_por ? ' · <b>traído por ' + esc(v.traido_por) + '</b>' : ''}</div></div>
      <div style="text-align:right"><b>${clp(v.monto)}</b><div><span class="chip" style="background:${ESTADO[v.estado] || '#eee;color:#333'}">${esc(v.estado)}</span></div></div></div>`).join('')}</div>`
      : '<div class="empty">Todavía no hay ventas anotadas desde aquí.</div>';
  }
  let tBusca;
  $('q').addEventListener('input', () => {
    clearTimeout(tBusca); st.pid = null;
    const q = limpiarBusqueda($('q').value);
    if (q.length < 3) { $('cands').innerHTML = ''; return; }
    tBusca = setTimeout(async () => {
      const { data } = await supabase.from('products').select('id,sku,name,price_sale,stock,part_status').is('deleted_at', null)
        .or(`sku.ilike.%${q}%,name.ilike.%${q}%`).order('stock', { ascending: false }).limit(6);
      const C = data || [];
      $('cands').innerHTML = C.length ? C.map((p) => `<button type="button" class="cand" data-vep="${p.id}" data-precio="${Number(p.price_sale) || ''}">
        <span>${esc(p.name)}<br><small>${esc(p.sku || '')}${p.part_status === 'vendida' || !(p.stock > 0) ? ' · <b style="color:#a40000">figura vendida o sin stock</b>' : ''}</small></span><b>${p.price_sale ? clp(p.price_sale) : ''}</b></button>`).join('')
        : '<div class="m">No encontré esa pieza. Escríbela abajo en "qué se vendió".</div>';
    }, 300);
  });
  cont.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-vep]');
    if (c) { cont.querySelectorAll('[data-vep]').forEach((x) => x.classList.toggle('on', x === c)); st.pid = Number(c.dataset.vep); if (c.dataset.precio && !$('monto').value) $('monto').value = c.dataset.precio; return; }
    const m = e.target.closest('[data-vem]');
    if (m) { st.metodo = m.dataset.vem; cont.querySelectorAll('[data-vem]').forEach((x) => x.classList.toggle('on', x === m)); $('avisoPago').hidden = st.metodo === 'efectivo'; return; }
    const b = e.target.closest('[data-ve="anotar"]'); if (!b) return;
    const monto = Math.round(Number($('monto').value));
    const desc = $('desc').value.trim();
    if (!st.pid && desc.length < 3) { toast('Elige la pieza o escribe qué se vendió'); return; }
    if (!(monto >= 500)) { toast('Falta el monto'); return; }
    b.disabled = true; b.textContent = 'Anotando…';
    const { data: r, error } = await supabase.rpc('venta_equipo_anotar', { p_product_id: st.pid, p_descripcion: desc || null, p_monto: monto, p_metodo: st.metodo,
      p_origen: $('origen').value, p_cliente_nombre: $('cn').value.trim() || null, p_cliente_telefono: $('ct').value.trim() || null });
    b.disabled = false; b.textContent = 'Anotar venta';
    if (error) { toast('Error: ' + error.message); $('res').innerHTML = `<div class="warn">${esc(error.message)}</div>`; return; }
    $('res').innerHTML = `<div class="ok">${r.estado === 'ya_estaba' ? 'Ya estaba en la caja: quedó ligada con el cliente.' : 'Anotada. Emir la pasa a la caja.'}${r.traido_por ? ' Cliente traído por ' + esc(r.traido_por) + '.' : ''}</div>${st.metodo !== 'efectivo' && r.estado !== 'ya_estaba' ? '<div class="warn" style="background:#fde8e8;border-color:#f3a3a3;color:#7a0000"><b>⛔ Pago por confirmar: NO entregue la pieza</b> hasta que Emir confirme que la plata llegó a la cuenta. El comprobante del cliente no cuenta.</div>' : ''}`;
    ['q', 'desc', 'monto', 'cn', 'ct'].forEach((k) => ($(k).value = '')); $('cands').innerHTML = ''; st.pid = null;
    st.metodo = 'efectivo'; cont.querySelectorAll('[data-vem]').forEach((x) => x.classList.toggle('on', x.dataset.vem === 'efectivo')); $('avisoPago').hidden = true;
    toast('Venta anotada'); lista(); onDone();
  });
  await lista();
}

// Clientes y talleres traídos (prueba con la hora del sistema).
export async function montarTraidos(cont, supabase, { toast = () => {} } = {}) {
  css();
  let tipo = 'cliente';
  cont.innerHTML = `<div class="ve">
    <div class="seg"><button type="button" data-vet="cliente" class="on">Cliente</button><button type="button" data-vet="taller">Taller o mecánico</button></div>
    <div class="dos"><div><label>Nombre</label><input data-vt="n" maxlength="80" placeholder="ej. Taller Los Aromos"></div>
      <div><label>Teléfono</label><input data-vt="t" inputmode="tel" maxlength="16" placeholder="+56 9 ..."></div></div>
    <div class="dos"><div><label>Por dónde llegó</label><select data-vt="c">${Object.entries(CANAL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label>Qué busca (opcional)</label><input data-vt="nota" maxlength="150" placeholder="ej. caja Swift 1.4"></div></div>
    <div class="m">Anótalo <b>apenas te escribe o lo visitas</b>, antes de que compre. Queda con fecha y hora: esa es la prueba. Cliente: cuenta 30 días; taller: 90 días.</div>
    <button class="go" data-vt="go">Anotar como traído por mí</button>
  </div>
  <h3 style="font-size:.95rem;margin:.8rem 0 .3rem">Traídos (30 días)</h3><div data-vt="lista"></div>`;
  const $ = (k) => cont.querySelector(`[data-vt="${k}"]`);
  async function lista() {
    const { data, error } = await supabase.rpc('prospectos_lista', { p_dias: 30 });
    if (error) { $('lista').innerHTML = `<div class="empty">No pude cargar: ${esc(error.message)}</div>`; return; }
    const L = data || [];
    $('lista').innerHTML = L.length ? `<div class="ve">${L.map((x) => `<div class="fila"><div><b>${esc(x.nombre)}</b> <span class="chip" style="background:#eef2ff;color:#1f3a8a">${x.tipo === 'taller' ? 'taller' : 'cliente'}</span>
      <div class="m">${hora(x.fecha)} · ${esc(x.quien)} · ${esc(CANAL[x.canal] || x.canal)} · ${esc(x.telefono)}${x.nota ? ' · ' + esc(x.nota) : ''}</div></div>
      <div style="text-align:right">${x.compras ? `<b>${clp(x.total)}</b><div class="m">${x.compras} compra(s)</div>` : '<div class="m">sin compras aún</div>'}</div></div>`).join('')}</div>`
      : '<div class="empty">Nadie anotado todavía.</div>';
  }
  cont.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-vet]');
    if (t) { tipo = t.dataset.vet; cont.querySelectorAll('[data-vet]').forEach((x) => x.classList.toggle('on', x === t)); $('c').value = tipo === 'taller' ? 'taller_telefono' : 'marketplace_propio'; return; }
    const b = e.target.closest('[data-vt="go"]'); if (!b) return;
    const n = $('n').value.trim(), tel = $('t').value.trim();
    if (n.length < 2) { toast('Falta el nombre'); return; }
    if (tel.replace(/\D/g, '').length < 8) { toast('Falta el teléfono'); return; }
    b.disabled = true;
    const { error } = await supabase.rpc('prospecto_anotar', { p_tipo: tipo, p_nombre: n, p_telefono: tel, p_canal: $('c').value, p_nota: $('nota').value.trim() || null });
    b.disabled = false;
    if (error) { toast(error.message); return; }
    ['n', 't', 'nota'].forEach((k) => ($(k).value = ''));
    toast('Anotado con la hora de ahora'); lista();
  });
  await lista();
}
