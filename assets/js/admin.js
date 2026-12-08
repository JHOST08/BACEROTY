(() => {
  'use strict';

  const AUTH_KEY = 'baceroty.admin.auth';
  const ADMIN_PASS = 'admin1234';
  const FIREBASE_URL = 'https://baceroty-catalogo-default-rtdb.firebaseio.com/catalogo.json';

  let catalogData = null;
  let editingTonos = [];
  let pendingTonoMedia = null; // { foto: dataURL, hex: '#...' }

  const $ = (s) => document.querySelector(s);

  /* ---------------- Notificación Toast Flotante ---------------- */
  function showAdminToast(msg, isError = false) {
    const old = document.querySelector('.adm-toast');
    if (old) old.remove();
    const el = document.createElement('div');
    el.className = 'adm-toast ' + (isError ? '' : 'adm-toast--ok');
    if (isError) el.style.borderLeft = '4px solid #EF4444';
    el.textContent = (isError ? '⚠ ' : '✓ ') + msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }

  /* ---------------- Compresión de Imágenes en Canvas + Color Promedio ---------------- */
  function processImageFile(file, { maxW = 800, maxH = 600, quality = 0.78, square = false } = {}) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        return reject(new Error('Archivo no válido'));
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Imagen dañada'));
        img.onload = () => {
          let sx = 0, sy = 0, sw = img.width, sh = img.height;
          let dw = sw, dh = sh;

          if (square) {
            const side = Math.min(sw, sh);
            sx = Math.floor((sw - side) / 2);
            sy = Math.floor((sh - side) / 2);
            sw = side;
            sh = side;
            dw = maxW;
            dh = maxW;
          } else if (dw > maxW || dh > maxH) {
            const ratio = Math.min(maxW / dw, maxH / dh);
            dw = Math.round(dw * ratio);
            dh = Math.round(dh * ratio);
          }

          const canvas = document.createElement('canvas');
          canvas.width = dw;
          canvas.height = dh;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

          // Extraer color dominante promedio para respaldo del swatch y carrito
          let hex = '#CBD5E1';
          try {
            const data = ctx.getImageData(0, 0, dw, dh).data;
            let r = 0, g = 0, b = 0, count = 0;
            for (let i = 0; i < data.length; i += 16) {
              r += data[i];
              g += data[i + 1];
              b += data[i + 2];
              count++;
            }
            if (count > 0) {
              const toHex = (n) => Math.round(n / count).toString(16).padStart(2, '0');
              hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
            }
          } catch (_) {}

          // Preferir WebP por menor peso; fallback a JPEG si el navegador no soporta WebP
          let dataUrl = canvas.toDataURL('image/webp', quality);
          if (!dataUrl.startsWith('data:image/webp')) {
            dataUrl = canvas.toDataURL('image/jpeg', quality);
          }
          resolve({ dataUrl, hex });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- Vista Previa Portada Híbrida ---------------- */
  function updateCoverPreview(val) {
    const prev = $('#t-foto-prev');
    const clearBtn = $('#t-foto-clear');
    const v = String(val || '').trim();
    if (v) {
      prev.src = v;
      prev.hidden = false;
      clearBtn.hidden = false;
    } else {
      prev.removeAttribute('src');
      prev.hidden = true;
      clearBtn.hidden = true;
    }
  }

  $('#t-foto').addEventListener('input', (e) => updateCoverPreview(e.target.value));

  $('#t-foto-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { dataUrl } = await processImageFile(file, { maxW: 800, maxH: 600, quality: 0.78, square: false });
      $('#t-foto').value = dataUrl;
      updateCoverPreview(dataUrl);
      showAdminToast('Portada optimizada y lista');
    } catch (err) {
      showAdminToast('No se pudo procesar la imagen de portada', true);
    } finally {
      e.target.value = '';
    }
  });

  $('#t-foto-clear').addEventListener('click', () => {
    $('#t-foto').value = '';
    updateCoverPreview('');
  });

  /* ---------------- Carga de Muestra Fotográfica para Nuevo Tono ---------------- */
  $('#new-tono-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { dataUrl, hex } = await processImageFile(file, { maxW: 500, maxH: 500, quality: 0.8, square: true });
      pendingTonoMedia = { foto: dataUrl, hex };
      const prev = $('#new-tono-prev');
      prev.src = dataUrl;
      prev.hidden = false;
      $('#new-tono-file-label').textContent = 'Foto lista ✓';
    } catch (_) {
      showAdminToast('No se pudo procesar la foto del tono', true);
    } finally {
      e.target.value = '';
    }
  });

  /* ---------------- Autenticación ---------------- */
  async function checkAuth() {
    if (sessionStorage.getItem(AUTH_KEY) === 'ok') {
      $('#login-view').hidden = true;
      $('#app-view').hidden = false;
      await initAdmin();
    }
  }

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const clave = $('#adm-pass').value.trim();
    if (clave === ADMIN_PASS) {
      sessionStorage.setItem(AUTH_KEY, 'ok');
      $('#login-err').hidden = true;
      checkAuth();
    } else {
      $('#login-err').hidden = false;
    }
  });

  $('#btn-logout').addEventListener('click', () => {
    sessionStorage.removeItem(AUTH_KEY);
    location.reload();
  });

  /* ---------------- Carga desde la nube o respaldo local ---------------- */
  async function initAdmin() {
    if (FIREBASE_URL && !FIREBASE_URL.includes('PEGA_AQUI')) {
      try {
        const resCloud = await fetch(FIREBASE_URL, { cache: 'no-cache' });
        if (resCloud.ok) {
          const cloudData = await resCloud.json();
          if (cloudData && Array.isArray(cloudData.telas)) {
            catalogData = cloudData;
          }
        }
      } catch (_) {}
    }

    if (!catalogData) {
      const res = await fetch('data/catalogo.json', { cache: 'no-cache' });
      catalogData = await res.json();
    }

    renderEmpresaForm();
    renderTelasList();
  }

  /* ---------------- Publicación directa en la nube ---------------- */
  async function publishToCloud(showSuccessAlert = false) {
    const btn = $('#btn-publish');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Guardando en la web...';
    }

    try {
      catalogData.actualizado = new Date().toISOString().slice(0, 10);
      const res = await fetch(FIREBASE_URL, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(catalogData)
      });
      if (!res.ok) throw new Error('Error HTTP ' + res.status);
      if (showSuccessAlert) {
        showAdminToast('Cambios publicados en vivo en la web');
      }
    } catch (err) {
      console.error(err);
      showAdminToast('Error al guardar en la nube. Verifica tu conexión.', true);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '☁ Publicar cambios en vivo';
      }
    }
  }

  $('#btn-publish')?.addEventListener('click', () => publishToCloud(true));

  /* ---------------- Datos de empresa ---------------- */
  function renderEmpresaForm() {
    const emp = catalogData.empresa || {};
    $('#emp-wa').value = emp.whatsapp || '';
    $('#emp-horario').value = emp.horario || '';
    $('#emp-dir').value = emp.direccion || '';
    $('#emp-mail').value = emp.email || '';
  }

  $('#btn-save-emp').addEventListener('click', async () => {
    catalogData.empresa.whatsapp = $('#emp-wa').value.replace(/\D/g, '');
    catalogData.empresa.horario = $('#emp-horario').value.trim();
    catalogData.empresa.direccion = $('#emp-dir').value.trim();
    catalogData.empresa.email = $('#emp-mail').value.trim();
    await publishToCloud(true);
  });

  /* ---------------- Listado CRUD ---------------- */
  function renderTelasList() {
    const list = catalogData.telas || [];
    $('#telas-count').textContent = list.length;
    $('#telas-list').innerHTML = list.map((t, idx) => {
      const nStock = (t.tonos || []).filter(x => (x.estado || 'disponible') === 'disponible').length;
      const nPedido = (t.tonos || []).filter(x => x.estado === 'bajo_pedido').length;
      const thumb = t.foto
        ? `<img src="${t.foto}" alt="" style="width:48px;height:48px;border-radius:10px;object-fit:cover;border:1px solid var(--border);flex-shrink:0">`
        : `<div style="width:48px;height:48px;border-radius:10px;background:var(--off-soft);border:1px dashed var(--border-strong);display:grid;place-items:center;font-size:.7rem;color:var(--muted);flex-shrink:0">Sin foto</div>`;
      return `
        <div class="tela-row">
          <div style="display:flex;align-items:center;gap:14px">
            ${thumb}
            <div>
              <strong>${t.nombre}</strong> <span>${t.familia} · ${t.stock}</span>
              <div>${t.composicion} · Gramaje: ${t.gramaje} · ${nStock} en stock / ${nPedido} bajo pedido</div>
            </div>
          </div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn-adm" onclick="window._editTela(${idx})">Editar</button>
            <button type="button" class="btn-adm btn-adm--danger" onclick="window._delTela(${idx})">Eliminar</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderTonosModal() {
    if (!editingTonos.length) {
      $('#t-tonos-wrap').innerHTML = '<span style="font-size:.82rem;color:var(--muted)">Aún no hay tonos agregados. Sube la foto de una muestra abajo.</span>';
      return;
    }
    $('#t-tonos-wrap').innerHTML = editingTonos.map((tn, i) => {
      const est = tn.estado === 'bajo_pedido' ? 'bajo_pedido' : 'disponible';
      const swatchStyle = tn.foto
        ? `background-image:url('${tn.foto}');background-size:cover;background-position:center;`
        : `background:${tn.hex || '#CBD5E1'};`;
      return `
        <span class="tone-pill">
          <i style="width:22px;height:22px;${swatchStyle}"></i>
          <span style="font-weight:600">${tn.nombre}</span>
          <label class="btn-adm" style="padding:2px 7px;font-size:.72rem;cursor:pointer;margin:0" title="Cambiar foto de este tono">
            📷
            <input type="file" accept="image/*" hidden onchange="window._replaceTonoFoto(${i}, this)">
          </label>
          <select onchange="window._changeTonoEstado(${i}, this.value)" style="font-size:.76rem;padding:2px 6px;border:1px solid #CBD5E1;border-radius:6px;background:${est === 'bajo_pedido' ? '#FEF3C7' : '#DCFCE7'};color:#0F172A;font-weight:600">
            <option value="disponible" ${est === 'disponible' ? 'selected' : ''}>En stock</option>
            <option value="bajo_pedido" ${est === 'bajo_pedido' ? 'selected' : ''}>Bajo pedido</option>
          </select>
          <button type="button" style="border:none;background:none;cursor:pointer;font-weight:700;color:#B91C1C;font-size:1rem;line-height:1" onclick="window._removeTono(${i})" title="Quitar tono">×</button>
        </span>
      `;
    }).join('');
  }

  window._replaceTonoFoto = async (i, inputEl) => {
    const file = inputEl.files?.[0];
    if (!file) return;
    try {
      const { dataUrl, hex } = await processImageFile(file, { maxW: 500, maxH: 500, quality: 0.8, square: true });
      editingTonos[i].foto = dataUrl;
      editingTonos[i].hex = hex;
      editingTonos[i].provisional = false;
      renderTonosModal();
      showAdminToast(`Foto actualizada para ${editingTonos[i].nombre}`);
    } catch (_) {
      showAdminToast('Error al actualizar foto del tono', true);
    }
  };

  window._changeTonoEstado = (i, val) => {
    editingTonos[i].estado = val;
    renderTonosModal();
  };

  window._removeTono = (i) => {
    editingTonos.splice(i, 1);
    renderTonosModal();
  };

  function resetNewTonoControls() {
    $('#new-tono-name').value = '';
    pendingTonoMedia = null;
    $('#new-tono-prev').hidden = true;
    $('#new-tono-prev').removeAttribute('src');
    $('#new-tono-file-label').textContent = 'Foto de muestra';
  }

  $('#btn-add-tono').addEventListener('click', () => {
    const nombre = $('#new-tono-name').value.trim();
    const estado = $('#new-tono-estado')?.value || 'disponible';
    if (!nombre) {
      showAdminToast('Escribe el nombre del tono primero', true);
      $('#new-tono-name').focus();
      return;
    }
    const id = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
    editingTonos.push({
      id,
      nombre,
      hex: pendingTonoMedia ? pendingTonoMedia.hex : '#CBD5E1',
      foto: pendingTonoMedia ? pendingTonoMedia.foto : '',
      estado,
      disponible: true,
      provisional: !pendingTonoMedia
    });
    resetNewTonoControls();
    renderTonosModal();
  });

  window._editTela = (idx) => {
    const t = catalogData.telas[idx];
    $('#modal-title').textContent = `Editar: ${t.nombre}`;
    $('#t-id').value = t.id;
    $('#t-nombre').value = t.nombre;
    $('#t-familia').value = t.familia;
    $('#t-titulo').value = t.titulo;
    $('#t-composicion').value = t.composicion;
    $('#t-acabado').value = t.acabado;
    $('#t-gramaje').value = t.gramaje;
    $('#t-stock').value = t.stock;
    $('#t-rib').value = (t.ribOpciones && t.ribOpciones[0]) || '';
    $('#t-foto').value = t.foto || '';
    updateCoverPreview(t.foto || '');
    $('#t-desc').value = t.descripcion || '';
    editingTonos = JSON.parse(JSON.stringify(t.tonos || [])).map(tn => ({
      ...tn,
      foto: tn.foto || '',
      estado: tn.estado || 'disponible'
    }));
    resetNewTonoControls();
    renderTonosModal();
    $('#tela-modal').showModal();
  };

  $('#btn-new-tela').addEventListener('click', () => {
    $('#modal-title').textContent = 'Agregar nueva tela';
    $('#tela-form').reset();
    $('#t-id').value = '';
    updateCoverPreview('');
    editingTonos = [];
    resetNewTonoControls();
    renderTonosModal();
    $('#tela-modal').showModal();
  });

  $('#btn-cancel-modal').addEventListener('click', () => $('#tela-modal').close());

  $('#tela-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const existingId = $('#t-id').value;
    const nombre = $('#t-nombre').value.trim();
    const ribVal = $('#t-rib').value;
    const obj = {
      id: existingId || nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-'),
      nombre,
      familia: $('#t-familia').value,
      textura: $('#t-familia').value === 'licrado' ? 'licra' : 'jersey',
      titulo: $('#t-titulo').value.trim() || 'Por confirmar',
      composicion: $('#t-composicion').value.trim() || 'Por confirmar',
      acabado: $('#t-acabado').value.trim() || 'Por confirmar',
      gramaje: $('#t-gramaje').value.trim() || 'Por confirmar (g/m²)',
      descripcion: $('#t-desc').value.trim(),
      foto: $('#t-foto').value.trim(),
      stock: $('#t-stock').value,
      ribOpciones: ribVal ? [ribVal] : [],
      activo: true,
      variantes: existingId ? (catalogData.telas.find(x => x.id === existingId)?.variantes || []) : [],
      tonos: editingTonos
    };

    if (existingId) {
      const idx = catalogData.telas.findIndex(x => x.id === existingId);
      if (idx > -1) catalogData.telas[idx] = obj;
    } else {
      catalogData.telas.push(obj);
    }

    renderTelasList();
    $('#tela-modal').close();
    await publishToCloud(true);
  });

  window._delTela = async (idx) => {
    if (!confirm(`¿Eliminar "${catalogData.telas[idx].nombre}" del catálogo?`)) return;
    catalogData.telas.splice(idx, 1);
    renderTelasList();
    await publishToCloud(true);
  };

  checkAuth();
})();