/* ==========================================================
   BACEROTY · Lista de cotización (Etapa 2)
   - Cantidad de rollos y "Agregar a cotización" desde la ficha
   - Cotización rápida directa de la tela en pantalla
   - Panel lateral (escritorio) / bottom sheet (móvil) con nombre/taller y notas
   - Enlace estructurado a WhatsApp, sin precios
   ========================================================== */
(() => {
  'use strict';

  const B = window.Baceroty;
  const WA = window.BacerotyWA;
  if (!B || !WA) return;

  const { esc, safeHex } = B.util;
  const LS = 'baceroty.cotizacion.v1';
  const $ = (s, r = document) => r.querySelector(s);
  const clampQ = n => Math.max(1, Math.min(999, Math.floor(Number(n)) || 1));
  const tbd = v => !String(v ?? '').trim() || /por confirmar/i.test(String(v));
  const keyOf = it => [it.telaId, it.varianteId || '', it.tonoId, it.rib || 'none'].join('|');

  const store = { items: [], cliente: '', notas: '' };
  let qty = 1;
  let toastTimer = null;
  let toastHideTimer = null;
  let clearArmed = null;

  /* ---------------- Persistencia (solo ids; el nombre se resuelve del catálogo) ---------------- */
  function load() {
    try {
      const r = JSON.parse(localStorage.getItem(LS) || 'null');
      if (r && Array.isArray(r.items)) {
        store.items = r.items.filter(i => i && i.telaId && i.tonoId).map(i => ({
          telaId: String(i.telaId),
          varianteId: i.varianteId ? String(i.varianteId) : null,
          tonoId: String(i.tonoId),
          rib: i.rib || 'none',
          rollos: clampQ(i.rollos)
        }));
        store.cliente = String(r.cliente || '').slice(0, 80);
        store.notas = String(r.notas || '').slice(0, 500);
      }
    } catch (_) { /* sin almacenamiento: la lista vive solo en esta sesión */ }
  }
  function save() { try { localStorage.setItem(LS, JSON.stringify(store)); } catch (_) {} }

  /* ---------------- Resolución contra el catálogo vigente ---------------- */
  function resolve(it) {
    const tela = B.getTela(it.telaId);
    if (!tela) return null;
    const tono = tela.tonos.find(t => t.id === it.tonoId);
    if (!tono) return null;
    const vars = tela.variantes || [];
    const variante = vars.find(v => v.id === it.varianteId) || null;
    if (vars.length && !variante) return null;
    const ro = B.ribOpts(tela);
    const rib = ro.length ? (ro.includes(it.rib) ? it.rib : 'none') : null;
    return { key: keyOf({ ...it, rib: rib || 'none' }), telaId: it.telaId, varianteId: variante?.id || null, tonoId: tono.id, tela, tono, variante, rib, rollos: clampQ(it.rollos) };
  }
  const live = () => store.items.map(resolve).filter(Boolean);

  function waItems(list) {
    return list.map(r => {
    const est = B.tonoEstado ? B.tonoEstado(r.tono, r.tela) : (r.tono.estado || 'disponible');
    const estLabel = est === 'bajo_pedido' ? 'Bajo pedido' : 'En stock';
    return {
      nombre: r.tela.nombre,
      composicion: tbd(r.tela.composicion) ? '' : r.tela.composicion + (tbd(r.tela.acabado) ? '' : ' · ' + r.tela.acabado),
      titulo: tbd(r.tela.titulo) ? '' : r.tela.titulo,
      variante: r.variante?.nombre || '',
      tono: `${r.tono.nombre} (${estLabel})`,
      rib: r.rib,
      rollos: r.rollos
    };
});
}

  function href(list, withClient) {
    if (!list.length) return '';
    const e = B.getEmpresa();
    const msg = WA.build({
      saludo: e.saludoCotizacion,
      items: waItems(list),
      cliente: withClient ? store.cliente : '',
      notas: withClient ? store.notas : ''
    });
    return WA.link(e.whatsapp || '51922647799', msg);
  }

  /* ---------------- Acciones sobre la lista ---------------- */
  function add(sel, rollos) {
    const base = { telaId: sel.telaId, varianteId: sel.varianteId || null, tonoId: sel.tonoId, rib: sel.rib || 'none', rollos: clampQ(rollos) };
    const r = resolve(base);
    if (!r) return null;
    const found = store.items.find(i => { const x = resolve(i); return x && x.key === r.key; });
    if (found) found.rollos = clampQ(found.rollos + base.rollos);
    else store.items.push({ ...base, rib: r.rib || 'none' });
    save(); paintFab();
    return r;
  }
  const setRollos = (key, n) => { const it = store.items.find(i => resolve(i)?.key === key); if (it) { it.rollos = clampQ(n); save(); } };
  const remove = key => { store.items = store.items.filter(i => resolve(i)?.key !== key); save(); paintFab(); };
  const clearAll = () => { store.items = []; save(); paintFab(); };

  /* ---------------- Botón flotante y aviso ---------------- */
  function paintFab() {
    const n = live().length;
    const fab = $('#fab-cotizacion');
    fab.hidden = n === 0;
    $('#fab-count').textContent = String(n);
    fab.setAttribute('aria-label', `Mi cotización, ${n} ${n === 1 ? 'tela' : 'telas'}`);
  }
  function bumpFab() {
    const fab = $('#fab-cotizacion');
    fab.classList.remove('bump'); void fab.offsetWidth; fab.classList.add('bump');
  }
  function toast(text) {
    const t = $('#toast');
    if (!t) return;
    $('#toast-text').textContent = text;

    clearTimeout(toastTimer);
    clearTimeout(toastHideTimer);

    t.hidden = false;
    t.classList.add('is-hiding');
    void t.offsetWidth;
    t.classList.remove('is-hiding');

    toastTimer = setTimeout(() => {
      t.classList.add('is-hiding');
      toastHideTimer = setTimeout(() => { t.hidden = true; }, 280);
    }, 4500);
  }

  /* ---------------- Ficha: cantidad, agregar y cotizar ya ---------------- */
  const WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2z"/></svg>';

  function mountSheetActions() {
    $('#sheet-actions').innerHTML = `
      <div class="fqty">
        <label class="fqty__l mono" for="f-qty">Rollos</label>
        <div class="qty" role="group" aria-label="Cantidad de rollos">
          <button type="button" data-f-dec aria-label="Menos rollos">−</button>
          <input id="f-qty" type="number" inputmode="numeric" min="1" max="999" step="1" value="1">
          <button type="button" data-f-inc aria-label="Más rollos">+</button>
        </div>
      </div>
      <button type="button" class="btn btn--primary" id="f-add" aria-label="Agregar a la lista de cotización">Agregar<span class="hide-m">&nbsp;a cotización</span></button>
      <a class="btn btn--wa" id="f-quick" target="_blank" rel="noopener noreferrer" aria-label="Cotizar solo esta tela por WhatsApp">${WA_ICON}<span>Cotizar<span class="hide-m">&nbsp;ahora</span></span></a>`;
  }

  function paintQuick() {
    const sel = B.getSelection();
    const a = $('#f-quick');
    if (!a || !sel) return;
    const r = resolve({ telaId: sel.telaId, varianteId: sel.varianteId, tonoId: sel.tonoId, rib: sel.rib, rollos: qty });
    a.href = r ? href([r], false) : '#';
  }

  function setQty(n) {
    qty = clampQ(n);
    const i = $('#f-qty'); if (i) i.value = String(qty);
    paintQuick();
  }

  function bindSheet() {
    const box = $('#sheet-actions');
    box.addEventListener('click', e => {
      if (e.target.closest('[data-f-dec]')) return setQty(qty - 1);
      if (e.target.closest('[data-f-inc]')) return setQty(qty + 1);
      if (e.target.closest('#f-add')) {
        const sel = B.getSelection();
        if (!sel) return;
        const r = add(sel, qty);
        if (!r) return;
        $('#ficha').close();
        bumpFab();
        toast(`${r.tela.nombre} · ${qty} ${qty === 1 ? 'rollo agregado' : 'rollos agregados'}`);
      }
    });
    box.addEventListener('input', e => {
      if (e.target.id === 'f-qty') { const v = Number(e.target.value); if (v >= 1) { qty = clampQ(v); paintQuick(); } }
    });
    box.addEventListener('change', e => { if (e.target.id === 'f-qty') setQty(e.target.value); });
    document.addEventListener('baceroty:ficha-abierta', () => setQty(1));
    document.addEventListener('baceroty:seleccion', paintQuick);
  }

  /* ---------------- Panel de cotización ---------------- */
  const dlg = () => $('#cotizacion');

  function skeleton() {
    return `
      <div class="qd__head">
        <h2 id="q-titulo">Tu cotización</h2>
        <button type="button" class="icon-btn" data-q-cerrar aria-label="Cerrar cotización">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
      <div class="qd__body">
        <div id="q-list"></div>
        <div class="qd__form">
          <div class="field">
            <label for="q-cliente">Nombre del cliente / Taller <span>(opcional)</span></label>
            <input id="q-cliente" type="text" maxlength="80" autocomplete="organization" placeholder="Ej. Taller Los Andes">
          </div>
          <div class="field">
            <label for="q-notas">Notas adicionales <span>(opcional)</span></label>
            <textarea id="q-notas" rows="3" maxlength="500" placeholder="Ej. Necesito muestra o venta por kilo, fecha de entrega…"></textarea>
          </div>
        </div>
      </div>
      <div class="qd__foot">
        <p class="qd__total" id="q-total"></p>
        <p class="qd__warn" id="q-warn" hidden></p>
        <a class="btn btn--wa btn--block" id="q-send" target="_blank" rel="noopener noreferrer">${WA_ICON}Enviar por WhatsApp</a>
        <div class="qd__aux">
          <span>Sin precios en línea: te respondemos con la cotización.</span>
          <button type="button" class="btn-link" id="q-clear">Vaciar lista</button>
        </div>
      </div>`;
  }

  const qtyHTML = (key, n) => `
    <div class="qty" role="group" aria-label="Cantidad de rollos">
      <button type="button" data-q-dec="${esc(key)}" aria-label="Menos rollos">−</button>
      <input type="number" inputmode="numeric" min="1" max="999" step="1" value="${n}" data-q-input="${esc(key)}" aria-label="Rollos">
      <button type="button" data-q-inc="${esc(key)}" aria-label="Más rollos">+</button>
    </div>`;

  function itemHTML(r) {
    const meta = [r.variante?.nombre, r.tono.nombre, r.rib && r.rib !== 'none' ? `Rib ${r.rib} al tono` : ''].filter(Boolean).join(' · ');
    const swStyle = r.tono.foto
      ? `--c:${safeHex(r.tono.hex)};background-image:url('${esc(r.tono.foto)}');background-size:cover;background-position:center`
      : `--c:${safeHex(r.tono.hex)}`;
    return `
      <li class="qitem">
        <span class="qitem__sw" style="${swStyle}" aria-hidden="true"></span>
        <div class="qitem__main"><b>${esc(r.tela.nombre)}</b><span class="mono">${esc(meta)}</span></div>
        <div class="qitem__row">${qtyHTML(r.key, r.rollos)}<button type="button" class="btn-link" data-q-del="${esc(r.key)}">Quitar</button></div>
      </li>`;
  }

  function paintDrawer() {
    const list = live();
    const el = $('#q-list');
    if (!el) return;
    el.innerHTML = list.length
      ? `<ul class="qlist">${list.map(itemHTML).join('')}</ul>`
      : `<div class="qempty"><strong>Aún no agregaste telas</strong>Elige una tela, su tono y la cantidad de rollos, y agrégala aquí para cotizar varias a la vez.<button type="button" class="btn btn--ghost" data-q-cerrar>Ver catálogo</button></div>`;

    const rollos = list.reduce((a, r) => a + r.rollos, 0);
    $('#q-total').innerHTML = list.length
      ? `<span class="mono">${list.length} ${list.length === 1 ? 'tela' : 'telas'}</span> · <span class="mono">${rollos} ${rollos === 1 ? 'rollo' : 'rollos'}</span>`
      : '';
    paintSend();
    $('#q-clear').hidden = !list.length;
  }

  function paintSend() {
    const list = live();
    const a = $('#q-send');
    const warn = $('#q-warn');
    if (!list.length) { a.removeAttribute('href'); a.classList.add('is-disabled'); a.setAttribute('aria-disabled', 'true'); }
    else { a.href = href(list, true); a.classList.remove('is-disabled'); a.removeAttribute('aria-disabled'); }
    const over = list.length > WA.MAX_ITEMS;
    warn.hidden = !over;
    if (over) warn.textContent = `Tu lista tiene más de ${WA.MAX_ITEMS} telas: en este mensaje se envían las primeras ${WA.MAX_ITEMS}. Envía el resto en un segundo mensaje.`;
  }

  function openDrawer() {
    const d = dlg();
    if (d.open) return;
    d.innerHTML = skeleton();
    $('#q-cliente').value = store.cliente;
    $('#q-notas').value = store.notas;
    paintDrawer();
    clearTimeout(toastTimer);
    clearTimeout(toastHideTimer);
    const t = $('#toast');
    if (t) { t.classList.remove('is-hiding'); t.hidden = true; }
    d.showModal();
    document.body.classList.add('lock');
  }

  function refocus(sel) { const el = $(sel, dlg()); if (el) el.focus(); }

  function bindDrawer() {
    const d = dlg();

    d.addEventListener('click', e => {
      if (e.target === d || e.target.closest('[data-q-cerrar]')) return d.close();

      const dec = e.target.closest('[data-q-dec]');
      const inc = e.target.closest('[data-q-inc]');
      const del = e.target.closest('[data-q-del]');
      if (dec || inc) {
        const key = (dec || inc).dataset.qDec ?? (dec || inc).dataset.qInc;
        const cur = live().find(r => r.key === key);
        if (!cur) return;
        setRollos(key, cur.rollos + (inc ? 1 : -1));
        paintDrawer();
        refocus(`[data-q-${inc ? 'inc' : 'dec'}="${CSS.escape(key)}"]`);
        return;
      }
      if (del) { remove(del.dataset.qDel); paintDrawer(); return; }

      if (e.target.closest('#q-send')) {
        if ($('#q-send').classList.contains('is-disabled')) e.preventDefault();
        return;
      }
      if (e.target.closest('#q-clear')) {
        const b = $('#q-clear');
        if (clearArmed) { clearTimeout(clearArmed); clearArmed = null; clearAll(); paintDrawer(); b.textContent = 'Vaciar lista'; return; }
        b.textContent = '¿Seguro? Toca otra vez';
        clearArmed = setTimeout(() => { clearArmed = null; b.textContent = 'Vaciar lista'; }, 3000);
      }
    });

    d.addEventListener('input', e => {
      if (e.target.id === 'q-cliente') { store.cliente = e.target.value.slice(0, 80); save(); paintSend(); }
      else if (e.target.id === 'q-notas') { store.notas = e.target.value.slice(0, 500); save(); paintSend(); }
      else if (e.target.matches('[data-q-input]')) {
        const v = Number(e.target.value);
        if (v >= 1) { setRollos(e.target.dataset.qInput, v); paintSend(); updateTotal(); }
      }
    });
    d.addEventListener('change', e => {
      if (e.target.matches('[data-q-input]')) { setRollos(e.target.dataset.qInput, e.target.value); paintDrawer(); }
    });

    d.addEventListener('close', () => {
      document.body.classList.remove('lock');
      clearTimeout(clearArmed); clearArmed = null;
      paintFab();
    });
  }

  function updateTotal() {
    const list = live();
    const rollos = list.reduce((a, r) => a + r.rollos, 0);
    $('#q-total').innerHTML = `<span class="mono">${list.length} ${list.length === 1 ? 'tela' : 'telas'}</span> · <span class="mono">${rollos} ${rollos === 1 ? 'rollo' : 'rollos'}</span>`;
  }

  /* ---------------- Arranque ---------------- */
  B.ready.then(ok => {
    if (!ok) return;
    load();
    // Quita de la lista telas o tonos que ya no existen en el catálogo
    store.items = store.items.filter(i => resolve(i)); save();

    mountSheetActions();
    bindSheet();
    bindDrawer();
    paintFab();

    $('#fab-cotizacion').addEventListener('click', openDrawer);
    $('#toast-ver').addEventListener('click', openDrawer);

    // Si la ficha ya se abrió desde el enlace (#tela-...), sincroniza el botón rápido
    if (B.getSelection()) setQty(1);
  });
})();
