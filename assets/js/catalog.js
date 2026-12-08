/* ==========================================================
   BACEROTY · Catálogo público
   - Carga data/catalogo.json (o la nube en Firebase)
   - Búsqueda instantánea, filtros por tejido, ficha por tela
   - Selector de tonos con fotografía real y cambio dinámico en visor
   ========================================================== */
(() => {
  'use strict';

  const LS_KEY = 'baceroty.catalogo.v1';

  const FAMILIAS = [
    { id: 'todas', label: 'Todas' },
    { id: 'algodon', label: 'Algodón' },
    { id: 'poliester', label: 'Poliéster / Mezcla' },
    { id: 'licrado', label: 'Licrado / Deportivo' }
  ];
  const FAM_LABEL = Object.fromEntries(FAMILIAS.map(f => [f.id, f.label]));

  const STOCK = {
    disponible: { label: 'En stock', cls: 'ok' },
    bajo_pedido: { label: 'Bajo pedido', cls: 'warn' },
    agotado: { label: 'Agotado', cls: 'off' }
  };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeHex = h => (/^#[0-9a-f]{3,8}$/i.test(String(h)) ? h : '#CBD5E1');
  const isTBD = v => /por confirmar/i.test(String(v ?? '')) || !String(v ?? '').trim();

  // Estilo visual de un swatch: usa foto real del tono si existe, o color sólido de respaldo
  const swatchStyle = (tono) => {
    if (tono && tono.foto) {
      return `--c:${safeHex(tono.hex)};background-image:url('${esc(tono.foto)}');background-size:cover;background-position:center`;
    }
    return `--c:${safeHex(tono?.hex)}`;
  };

  // Estado efectivo de cada tono (hereda si la tela completa es bajo_pedido)
  const tonoEstado = (tono, tela) => {
    if (!tono) return 'disponible';
    if (tela && tela.stock === 'bajo_pedido') return 'bajo_pedido';
    if (tono.estado === 'bajo_pedido' || tono.estado === 'disponible') return tono.estado;
    return 'disponible';
  };

  const ribOpts = t => Array.isArray(t.ribOpciones)
    ? t.ribOpciones.filter(o => o === '1x1' || o === '2x2')
    : (t.ribComplemento ? ['1x1', '2x2'] : []);
  const joinY = a => (a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : (a[0] || ''));

  const state = { data: null, fromLocal: false, familia: 'todas', q: '', sel: null };
  let resolveReady;
  const ready = new Promise(r => { resolveReady = r; });

  /* ---------------- Texturas tejidas (SVG generado de respaldo) ---------------- */
  const texCache = new Map();
  const L = 'rgba(255,255,255,.24)';
  const D = 'rgba(0,0,0,.22)';

  const svgWrap = (defs, inner) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><defs>${defs}</defs>${inner}</svg>`;
  const noiseDef = (f, a, seed = 3) =>
    `<filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${f}" numOctaves="2" seed="${seed}"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${a} 0"/></filter>`;
  const stitchDef = (w, h, sw) =>
    `<pattern id="p" width="${w}" height="${h}" patternUnits="userSpaceOnUse">` +
    `<path d="M${w * .1} ${h * .1} L${w / 2} ${h * .8} L${w * .9} ${h * .1}" fill="none" stroke="${D}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M${w * .1} ${h * .3} L${w / 2} ${h * .95} L${w * .9} ${h * .3}" fill="none" stroke="${L}" stroke-width="${sw * .6}" stroke-linecap="round" stroke-linejoin="round"/></pattern>`;
  const sheenDef = (a1, a2) =>
    `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${a1}"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${a2}"/></linearGradient>`;
  const fillP = '<rect width="240" height="240" fill="url(#p)"/>';
  const fillG = '<rect width="240" height="240" fill="url(#g)"/>';
  const fillN = '<rect width="240" height="240" filter="url(#n)"/>';

  function textureURI(tipo, variante) {
    const key = `${tipo}|${variante || ''}`;
    if (texCache.has(key)) return texCache.get(key);
    let svg;
    switch (tipo) {
      case 'jersey':
        svg = svgWrap(stitchDef(10, 12, 1.6), fillP); break;
      case 'jerseySpun':
        svg = svgWrap(stitchDef(10, 12, 1.7) + noiseDef(0.8, 0.24), fillP + fillN); break;
      case 'franela':
        svg = svgWrap(noiseDef(0.55, 0.4), fillN + '<rect width="240" height="240" fill="rgba(255,255,255,.07)"/>'); break;
      case 'frenchTerry':
        svg = svgWrap(
          `<pattern id="p" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M2 10 Q7 1 12 10" fill="none" stroke="${D}" stroke-width="1.6" stroke-linecap="round"/><path d="M2 12.5 Q7 3.5 12 12.5" fill="none" stroke="${L}" stroke-width="1" stroke-linecap="round"/></pattern>`,
          fillP); break;
      case 'licra':
        svg = svgWrap(stitchDef(6, 8, 1.1) + sheenDef(0.24, 0.16), fillP + fillG); break;
      case 'suplex':
        svg = variante === 'delgada'
          ? svgWrap(sheenDef(0.3, 0.18) + noiseDef(1.2, 0.1, 5), fillG + fillN)
          : svgWrap(`<pattern id="p" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="${D}"/><rect x="2" y="2" width="2" height="2" fill="${L}"/></pattern>` + sheenDef(0.22, 0.14), fillP + fillG);
        break;
      case 'rib1x1':
        svg = svgWrap(`<pattern id="p" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="4" height="8" fill="${L}"/><rect x="4" width="4" height="8" fill="${D}"/></pattern>`, fillP); break;
      case 'rib2x2':
        svg = svgWrap(`<pattern id="p" width="20" height="8" patternUnits="userSpaceOnUse"><rect width="10" height="8" fill="${L}"/><rect x="4.5" width="1" height="8" fill="${D}"/><rect x="10" width="10" height="8" fill="${D}"/><rect x="14.5" width="1" height="8" fill="${L}"/></pattern>`, fillP); break;
      default:
        svg = svgWrap('', '');
    }
    const uri = 'data:image/svg+xml,' + encodeURIComponent(svg);
    texCache.set(key, uri);
    return uri;
  }

  const texStyle = (tipo, hex, variante) =>
    `background-color:${safeHex(hex)};background-image:url("${textureURI(tipo, variante)}")`;

  /* ---------------- Datos ---------------- */
  const FIREBASE_URL = 'https://baceroty-catalogo-default-rtdb.firebaseio.com/catalogo.json';

  async function loadData() {
    if (FIREBASE_URL && !FIREBASE_URL.includes('PEGA_AQUI')) {
      try {
        const resCloud = await fetch(FIREBASE_URL, { cache: 'no-cache' });
        if (resCloud.ok) {
          const cloudData = await resCloud.json();
          if (cloudData && Array.isArray(cloudData.telas)) {
            return { data: cloudData, local: false };
          }
        }
      } catch (_) {}
    }

    const res = await fetch('data/catalogo.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return { data: await res.json(), local: false };
  }

  const telas = () => (state.data?.telas || []).filter(t => t.activo !== false);
  const empresa = () => state.data?.empresa || {};
  const firstTono = t => t.tonos.find(x => x.disponible !== false && tonoEstado(x, t) === 'disponible')
    || t.tonos.find(x => x.disponible !== false)
    || t.tonos[0]
    || null;

  const waLink = msg => `https://wa.me/${String(empresa().whatsapp || '51922647799').replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`;

  function paintEmpresa() {
    const e = empresa();
    // Formatea el número de WhatsApp (ej. "51922647799" -> "922 647 799") para el footer
    const rawWa = String(e.whatsapp || '').replace(/\D/g, '');
    const localWa = rawWa.startsWith('51') && rawWa.length === 11 ? rawWa.slice(2) : rawWa;
    const whatsappTexto = localWa.length === 9
      ? localWa.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3')
      : localWa;

    const datos = { ...e, whatsappTexto };

    $$('[data-empresa]').forEach(el => {
      const v = datos[el.dataset.empresa];
      if (v) el.textContent = v;
    });
    $$('[data-empresa-mail]').forEach(a => { if (e.email) a.href = 'mailto:' + e.email; });
    $$('[data-empresa-fb]').forEach(a => { if (e.facebook) a.href = e.facebook; else a.closest('li')?.remove(); });
    $$('[data-wa="general"]').forEach(a => { a.href = waLink(e.saludoGeneral || 'Hola Baceroty, quisiera consultar por sus telas.'); });
    document.body.classList.toggle('hide-ref-tag', e.mostrarEtiquetaReferencial === false);
    const p = $('#nota-rib p');
    if (p) p.innerHTML = `<strong>Complemento Rib.</strong> ${esc(ribShort())}`;
  }

  function ribMap() {
    const m = {};
    telas().forEach(t => ribOpts(t).forEach(o => { (m[o] = m[o] || []).push(t.nombre); }));
    return m;
  }

  function ribShort() {
    const m = ribMap();
    const partes = Object.keys(m).sort().map(o => `Rib ${o} con ${joinY(m[o])}`);
    return `El Rib al tono no se vende por separado: solo se ofrece como complemento (${partes.join('; ')}).`;
  }

  function ribNote(t) {
    const o = ribOpts(t);
    const m = ribMap();
    const nombres = joinY(m[o[0]] || [t.nombre]);
    const que = joinY(o.map(x => `Rib ${x}`));
    return `${que} al tono ${o.length > 1 ? 'son' : 'es'} exclusivo de ${nombres}. No se vende por separado y se entrega en el mismo tono de la tela.`;
  }

  /* ---------------- Listado ---------------- */
  function visible() {
    const q = norm(state.q);
    const words = q ? q.split(/\s+/) : [];
    return telas().filter(t => {
      if (state.familia !== 'todas' && t.familia !== state.familia) return false;
      if (!words.length) return true;
      const hay = norm([
        t.nombre, t.titulo, t.composicion, t.acabado, t.descripcion, FAM_LABEL[t.familia],
        ...t.tonos.map(x => x.nombre), ...(t.variantes || []).map(v => v.nombre),
        ribOpts(t).map(o => 'rib ' + o).join(' ')
      ].join(' '));
      return words.every(w => hay.includes(w));
    });
  }

  function cardHTML(t) {
    const tono = firstTono(t);
    const st = STOCK[t.stock] || STOCK.disponible;
    const dots = t.tonos.slice(0, 6).map(x => `<span class="dot" style="${swatchStyle(x)}" title="${esc(x.nombre)}"></span>`).join('');
    const more = t.tonos.length > 6 ? `<span class="dots__more">+${t.tonos.length - 6}</span>` : '';
    const nVar = (t.variantes || []).length;
    const nStock = t.tonos.filter(x => tonoEstado(x, t) === 'disponible').length;
    const nPedido = t.tonos.filter(x => tonoEstado(x, t) === 'bajo_pedido').length;
    const subTonos = (nStock > 0 && nPedido > 0)
      ? `${nStock} en stock · ${nPedido} pedido`
      : `${t.tonos.length} tonos`;

    const media = t.foto
      ? `<div class="media" style="${texStyle(t.textura, tono?.hex, t.variantes?.[0]?.id)}"><img src="${esc(t.foto)}" alt="${esc(t.nombre)}" loading="lazy" decoding="async"><span class="media-tag">Foto referencial - Reemplazar desde Admin</span></div>`
      : `<div class="media media--tex" style="${texStyle(t.textura, tono?.hex, t.variantes?.[0]?.id)}" role="img" aria-label="Textura referencial de ${esc(t.nombre)}"><span class="media-tag">Foto referencial - Reemplazar desde Admin</span></div>`;
    return `
      <a class="card" href="#tela-${esc(t.id)}" aria-label="Ver ficha técnica: ${esc(t.nombre)}">
        ${media}
        <div class="card__body">
          <span class="card__fam">${esc(FAM_LABEL[t.familia] || t.familia)}</span>
          <h3>${esc(t.nombre)}</h3>
          <p class="card__comp">${esc(t.composicion)}${t.acabado && !isTBD(t.acabado) ? ' · ' + esc(t.acabado) : ''}</p>
          <div class="card__spec">
            ${!isTBD(t.titulo) ? `<span class="spec-chip">Título ${esc(t.titulo)}</span>` : ''}
            ${nVar > 1 ? `<span class="spec-chip">${nVar} variantes</span>` : ''}
          </div>
          <div class="badges">
            <span class="badge badge--${st.cls}">${st.label}</span>
            ${ribOpts(t).map(o => `<span class="badge badge--rib">Rib ${o} al tono</span>`).join('')}
          </div>
          <div class="card__foot">
            <div class="dots" aria-label="${t.tonos.length} tonos">${dots}${more}</div>
            <span class="spec-chip">${esc(subTonos)}</span>
          </div>
        </div>
      </a>`;
  }

  function renderGrid() {
    const list = visible();
    const grid = $('#grilla');
    $('#conteo').textContent = list.length === 1 ? '1 tela' : `${list.length} telas`;
    if (!list.length) {
      grid.innerHTML = `<div class="state"><strong>No encontramos telas con esa búsqueda</strong>Prueba con otro nombre o escríbenos por WhatsApp y te ayudamos a ubicar lo que necesitas.<br><button type="button" class="btn btn--ghost" id="limpiar">Limpiar búsqueda</button></div>`;
      $('#limpiar').addEventListener('click', () => {
        state.q = ''; state.familia = 'todas'; $('#buscar').value = ''; renderChips(); renderGrid(); $('#buscar').focus();
      });
      return;
    }
    grid.innerHTML = list.map(cardHTML).join('');
  }

  function renderChips() {
    $('#filtros').innerHTML = FAMILIAS.map(f =>
      `<button type="button" class="chip" data-fam="${f.id}" aria-pressed="${state.familia === f.id}">${esc(f.label)}</button>`).join('');
  }

  /* ---------------- Ficha de producto ---------------- */
  const dlg = () => $('#ficha');
  const getTela = id => telas().find(t => t.id === id);

  function selected() {
    const s = state.sel; if (!s) return null;
    const tela = getTela(s.telaId); if (!tela) return null;
    const tono = tela.tonos.find(x => x.id === s.tonoId) || null;
    return {
      ...s, tela,
      variante: (tela.variantes || []).find(v => v.id === s.varianteId) || null,
      tono,
      tonoEstado: tono ? tonoEstado(tono, tela) : 'disponible'
    };
  }

  function tonesListHTML(t, filterEst, selectedTonoId) {
    const tonosFiltrados = t.tonos.filter(x => tonoEstado(x, t) === filterEst);
    if (!tonosFiltrados.length) {
      return `<p class="provisional" style="padding:10px 0">No hay tonos marcados como "${filterEst === 'disponible' ? 'En stock' : 'Bajo pedido'}" en esta tela.</p>`;
    }
    return `<div class="tones">${tonosFiltrados.map(x => `
      <label class="tone">
        <input type="radio" name="tono" value="${esc(x.id)}" ${x.id === selectedTonoId ? 'checked' : ''} ${x.disponible === false ? 'disabled' : ''}>
        <span class="tone__sw" style="${swatchStyle(x)}"></span>
        <span class="tone__name">${esc(x.nombre)}${x.disponible === false ? '<span class="sr-only"> (no disponible)</span>' : ''}</span>
      </label>`).join('')}
    </div>`;
  }

  function detailHTML(t) {
    const st = STOCK[t.stock] || STOCK.disponible;
    const s = state.sel;
    const specRow = (k, v) => `<div><dt>${k}</dt><dd class="${isTBD(v) ? 'is-tbd' : ''}">${esc(v || 'Por confirmar')}</dd></div>`;
    const vars = (t.variantes || []).length > 1 ? `
      <fieldset class="group">
        <legend>Variante</legend>
        <div class="seg">${t.variantes.map(v => `
          <label><input type="radio" name="variante" value="${esc(v.id)}" ${v.id === s.varianteId ? 'checked' : ''}><b>${esc(v.nombre)}</b>${v.descripcion ? `<small>${esc(v.descripcion)}</small>` : ''}</label>`).join('')}
        </div>
      </fieldset>` : '';

    const nStock = t.tonos.filter(x => tonoEstado(x, t) === 'disponible').length;
    const nPedido = t.tonos.filter(x => tonoEstado(x, t) === 'bajo_pedido').length;

    const tones = `
      <fieldset class="group">
        <legend>Disponibilidad por color</legend>
        <div class="seg" style="margin-bottom:14px">
          <label>
            <input type="radio" name="tonoFilter" value="disponible" ${s.tonoFilter === 'disponible' ? 'checked' : ''}>
            <b>En stock (${nStock})</b>
            <small>Entrega inmediata</small>
          </label>
          <label>
            <input type="radio" name="tonoFilter" value="bajo_pedido" ${s.tonoFilter === 'bajo_pedido' ? 'checked' : ''}>
            <b>Bajo pedido (${nPedido})</b>
            <small>Por partida / teñido</small>
          </label>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:.85rem">
          <span style="font-weight:600;color:#334155">Tono: <span class="mono" id="tono-label"></span></span>
          <span id="tono-estado-badge" class="badge badge--ok">En stock</span>
        </div>
        <div id="tones-container">
          ${tonesListHTML(t, s.tonoFilter, s.tonoId)}
        </div>
        ${t.tonos.some(x => x.provisional) ? '<p class="provisional" style="margin-top:10px">Carta de tonos referencial. Confirmamos disponibilidad al cotizar.</p>' : ''}
      </fieldset>`;

    const ro = ribOpts(t);
    const ribBlock = ro.length ? `
      <fieldset class="group rib">
        <legend>Complemento Rib al tono</legend>
        <div class="note" role="note">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>
          <p>${esc(ribNote(t))}</p>
        </div>
        <div class="seg">
          <label><input type="radio" name="rib" value="none" checked><b>Sin Rib</b><small>Solo la tela</small></label>
          ${ro.map(o => `<label><input type="radio" name="rib" value="${o}"><b class="mono">Rib ${o}</b><small>Al tono</small></label>`).join('')}
        </div>
        <div class="rib__preview" id="rib-prev" hidden>
          <div class="rib__tile"><div id="rib-prev-tela"></div><span><b>${esc(t.nombre)}</b> · tela</span></div>
          <div class="rib__tile rib__tile--rib"><div id="rib-prev-rib"></div><span><b id="rib-prev-name">Rib 1x1</b> · mismo tono</span></div>
        </div>
      </fieldset>` : `
      <p class="rib-na">Esta tela no incluye Rib. ${esc(ribShort())}</p>`;

    return `
      <div class="sheet__media">
        <div class="media media--tex" id="det-media" role="img" aria-label="Vista referencial de ${esc(t.nombre)}">
          ${t.foto ? `<img id="det-img" src="${esc(t.foto)}" alt="${esc(t.nombre)}" decoding="async">` : ''}
          <span class="tone-chip"><i id="det-chip-sw"></i><span id="det-chip-name"></span></span>
          <span class="media-tag">Foto referencial - Reemplazar desde Admin</span>
        </div>
      </div>
      <div class="sheet__info">
        <div>
          <div class="badges">
            <span class="badge badge--${st.cls}">${st.label}</span>
            <span class="badge badge--plain">${esc(FAM_LABEL[t.familia] || t.familia)}</span>
          </div>
          <h2 id="ficha-titulo">${esc(t.nombre)}</h2>
          <p class="lead">${esc(t.descripcion)}</p>
        </div>
        <dl class="specs">
          ${specRow('Título', t.titulo)}
          ${specRow('Composición', t.composicion)}
          ${specRow('Acabado', t.acabado)}
          ${specRow('Gramaje', t.gramaje)}
          ${specRow('Presentación', 'Tubular · por rollo')}
        </dl>
        ${vars}
        ${tones}
        ${ribBlock}
      </div>`;
  }

  function paintSelection() {
    const sel = selected(); if (!sel) return;
    const { tela, tono, variante, rib, tonoEstado: est } = sel;
    const hex = tono?.hex || '#CBD5E1';
    const m = $('#det-media');

    // Cambiar dinámicamente la imagen grande del visor según el tono seleccionado
    const activeSrc = (tono && tono.foto) ? tono.foto : (tela.foto || '');
    let imgEl = $('#det-img');
    if (activeSrc) {
      if (!imgEl) {
        imgEl = document.createElement('img');
        imgEl.id = 'det-img';
        imgEl.decoding = 'async';
        m.prepend(imgEl);
      }
      imgEl.src = activeSrc;
      imgEl.alt = tono ? `${tela.nombre} · ${tono.nombre}` : tela.nombre;
      m.classList.remove('media--tex');
    } else {
      if (imgEl) imgEl.remove();
      m.classList.add('media--tex');
    }

    m.style.backgroundColor = safeHex(hex);
    m.style.backgroundImage = `url("${textureURI(tela.textura, variante?.id)}")`;

    // Chip flotante superior derecho con foto real o color
    const chipSw = $('#det-chip-sw');
    chipSw.style.setProperty('--c', safeHex(hex));
    if (tono && tono.foto) {
      chipSw.style.backgroundImage = `url('${tono.foto}')`;
      chipSw.style.backgroundSize = 'cover';
      chipSw.style.backgroundPosition = 'center';
    } else {
      chipSw.style.backgroundImage = '';
    }

    $('#det-chip-name').textContent = tono ? `${tono.nombre} (${est === 'bajo_pedido' ? 'Bajo pedido' : 'En stock'})` : '';
    $('#tono-label').textContent = tono ? `${tono.nombre}${tono.foto ? ' · Muestra real' : ' · ' + String(tono.hex).toUpperCase()}` : 'Ninguno';

    const badgeEl = $('#tono-estado-badge');
    if (badgeEl) {
      if (est === 'bajo_pedido') {
        badgeEl.className = 'badge badge--warn';
        badgeEl.textContent = 'Bajo pedido';
      } else {
        badgeEl.className = 'badge badge--ok';
        badgeEl.textContent = 'En stock';
      }
    }

    if (ribOpts(tela).length) {
      const prev = $('#rib-prev');
      prev.hidden = rib === 'none';
      if (rib !== 'none') {
        const tp = $('#rib-prev-tela'), rp = $('#rib-prev-rib');
        tp.style.cssText = tono?.foto
          ? `background-image:url('${tono.foto}');background-size:cover;background-position:center`
          : texStyle(tela.textura, hex, variante?.id);
        rp.style.cssText = texStyle('rib' + rib, hex);
        $('#rib-prev-name').textContent = `Rib ${rib}`;
      }
    }
    const parts = [tela.nombre];
    if (variante) parts.push(variante.nombre);
    if (tono) parts.push(`${tono.nombre} (${est === 'bajo_pedido' ? 'Bajo pedido' : 'En stock'})`);
    if (ribOpts(tela).length && rib !== 'none') parts.push(`Rib ${rib} al tono`);
    $('#ficha-resumen').textContent = parts.join(' · ');

    document.dispatchEvent(new CustomEvent('baceroty:seleccion', { detail: selected() }));
  }

  function openDetail(id) {
    const t = getTela(id);
    if (!t) { clearHash(); return; }
    const defTono = firstTono(t);
    const defFilter = defTono ? tonoEstado(defTono, t) : 'disponible';
    state.sel = {
      telaId: t.id,
      varianteId: t.variantes?.[0]?.id ?? null,
      tonoId: defTono?.id ?? null,
      tonoFilter: defFilter,
      rib: 'none'
    };
    $('#ficha-cuerpo').innerHTML = detailHTML(t);
    $('#ficha-cuerpo').scrollTop = 0;
    const d = dlg();
    if (!d.open) { d.showModal(); document.body.classList.add('lock'); }
    paintSelection();
    document.dispatchEvent(new CustomEvent('baceroty:ficha-abierta', { detail: selected() }));
  }

  function clearHash() {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }

  function route() {
    const m = /^#tela-([\w-]+)$/.exec(location.hash);
    if (m) openDetail(m[1]);
    else if (dlg().open) dlg().close();
  }

  /* ---------------- Eventos ---------------- */
  function bind() {
    $('#buscar').addEventListener('input', e => { state.q = e.target.value; renderGrid(); });
    $('#filtros').addEventListener('click', e => {
      const b = e.target.closest('[data-fam]'); if (!b) return;
      state.familia = b.dataset.fam; renderChips(); renderGrid();
    });

    const d = dlg();
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-cerrar]')) d.close(); });
    d.addEventListener('close', () => {
      document.body.classList.remove('lock');
      if (location.hash.startsWith('#tela-')) clearHash();
      state.sel = null;
      document.dispatchEvent(new CustomEvent('baceroty:ficha-cerrada'));
    });
    d.addEventListener('change', e => {
      if (!state.sel) return;
      const n = e.target.name;
      if (n === 'tonoFilter') {
        state.sel.tonoFilter = e.target.value;
        const tela = getTela(state.sel.telaId);
        const tonosDelFiltro = tela.tonos.filter(x => tonoEstado(x, tela) === state.sel.tonoFilter);
        state.sel.tonoId = tonosDelFiltro[0]?.id || null;
        $('#tones-container').innerHTML = tonesListHTML(tela, state.sel.tonoFilter, state.sel.tonoId);
      } else if (n === 'tono') {
        state.sel.tonoId = e.target.value;
      } else if (n === 'variante') {
        state.sel.varianteId = e.target.value;
      } else if (n === 'rib') {
        state.sel.rib = e.target.value;
      } else {
        return;
      }
      paintSelection();
    });

    window.addEventListener('hashchange', route);

    document.addEventListener('error', e => {
      const im = e.target;
      if (im && im.tagName === 'IMG') {
        const m = im.closest('.media');
        if (m) { m.classList.add('media--tex'); im.remove(); }
      }
    }, true);
    document.addEventListener('load', e => {
      const im = e.target;
      if (im && im.tagName === 'IMG') im.closest('.media')?.classList.remove('media--tex');
    }, true);
  }

  function localBanner() {
    if (!state.fromLocal) return;
    const el = $('#banner-local');
    el.innerHTML = '<div class="banner" role="status"><span>Vista previa con cambios locales sin publicar.</span><button type="button" id="descartar-local">Volver a la versión publicada</button></div>';
    $('#descartar-local').addEventListener('click', () => { try { localStorage.removeItem(LS_KEY); } catch (_) {} location.reload(); });
  }

  /* ---------------- Arranque ---------------- */
  async function init() {
    bind();
    renderChips();
    try {
      const { data, local } = await loadData();
      state.data = data; state.fromLocal = local;
    } catch (err) {
      console.error('[Baceroty] No se pudo cargar data/catalogo.json', err);
      resolveReady(false);
      $('#grilla').innerHTML = `<div class="state"><strong>No pudimos cargar el catálogo</strong>Recarga la página o escríbenos por WhatsApp. Si estás probando en local, abre el sitio con un servidor (por ejemplo Live Server) y no con doble clic.</div>`;
      return;
    }
    paintEmpresa();
    localBanner();
    renderGrid();
    route();
    resolveReady(true);
  }

  window.Baceroty = {
    getSelection: selected,
    getTela,
    ribOpts,
    tonoEstado,
    ready,
    getData: () => state.data,
    getEmpresa: empresa,
    waLink,
    util: { esc, norm, safeHex, textureURI, texStyle },
    LS_KEY
  };

  init();
})();