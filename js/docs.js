/* =====================================================================
 * Registro TAVI · Reportes: subir, repositorio, visor y AUTOCOMPLETAR
 * ===================================================================== */
(function () {
  'use strict';
  const { h, icon, fmtFecha, vacio, toast, modal, conCarga } = UI;
  const SC = window.TAVI_SCHEMA, X = window.TAVI_X, API = window.TAVI_API, CFG = window.TAVI_CONFIG || {};
  const A = () => window.TAVI_APP;
  const LIB = { pdf: 'vendor/pdfjs/pdf.min.js', worker: 'vendor/pdfjs/pdf.worker.min.js', mammoth: 'vendor/mammoth/mammoth.browser.min.js' };

  const esPdf = m => /pdf/i.test(m || '');
  const esDocx = (m, n) => /wordprocessingml|msword/i.test(m || '') || /\.docx?$/i.test(n || '');
  const esImg = m => /^image\//i.test(m || '');
  const tipoCorto = (d) => esPdf(d.mime) ? 'PDF' : esDocx(d.mime, d.nombre) ? 'Word' : esImg(d.mime) ? 'Imagen' : 'Archivo';
  const nombreSeccion = id => (SC.SECTION[id] && SC.SECTION[id].title) || (id ? id : 'Sin sección');

  // ------------------------------------------------------------------
  // Barra de documento dentro de cada sección
  // ------------------------------------------------------------------
  function barraDocumento(s) {
    const S = A().S, p = S.edit || S.pac, ed = !!S.edit;
    const docId = p['doc_' + s.id];
    const doc = docId && S.docs.find(d => d.id === docId);
    const bar = h('div.doc-bar' + (docId ? '.has' : ''));
    if (docId) {
      bar.appendChild(h('button.doc-chip', { title: 'Ver reporte', onclick: () => ver(docId, doc && doc.nombre) }, icon('file'), h('span', doc ? doc.nombre : 'Reporte vinculado'), doc ? h('em', fmtFecha(String(doc.subido).slice(0, 10))) : null));
    } else if (!ed) {
      bar.appendChild(h('span.doc-none', icon('file'), 'Sin reporte'));
    }
    if (ed) {
      const acc = h('div.doc-actions',
        h('button.btn.sm.ghost', { title: 'Subir reporte (PDF o Word)', onclick: () => subirEnSeccion(s) }, icon('upload'), docId ? 'Reemplazar' : 'Subir reporte'),
        h('button.btn.sm.ghost', { title: 'Elegir del repositorio del paciente', onclick: () => elegirDelRepositorio(s) }, icon('folder'), 'Repositorio'));
      if (docId) acc.appendChild(h('button.btn.sm.auto', { title: 'Extraer datos del reporte', onclick: () => autocompletar(s) }, icon('bolt'), 'Autocompletar información'));
      bar.appendChild(acc);
    }
    return bar;
  }

  // ------------------------------------------------------------------
  // Subida
  // ------------------------------------------------------------------
  async function subir(expediente, seccion, file) {
    const max = (CFG.MAX_MB || 20) * 1048576;
    const mime = UI.mimeDe(file.name, file.type);
    if (!/pdf|wordprocessingml|msword|image\/(jpeg|png)/.test(mime)) { toast('Formato no admitido. Suba PDF, Word (.docx) o imagen JPG/PNG.', 'error'); return null; }
    if (file.size > max) { toast('El archivo supera ' + (CFG.MAX_MB || 20) + ' MB.', 'error'); return null; }
    try {
      return await conCarga('Subiendo ' + file.name + '…', async () => {
        const ab = await UI.leerArchivo(file);
        const r = await API.call('subirDocumento', { expediente, seccion, nombre: file.name, mime, base64: UI.abToBase64(ab) });
        const S = A().S;
        S.archivos[r.documento.id] = { ab, mime, nombre: file.name };
        if (S.pac && String(S.pac.expediente) === String(expediente)) {
          S.docs.unshift(r.documento);
          if (r.paciente) {
            S.pac = Object.assign({}, S.pac, r.paciente);
            if (S.edit) { S.edit['doc_' + seccion] = r.documento.id; S.edit.version = S.pac.version; }
          }
        }
        S.lista = null;
        return r;
      });
    } catch (e) { toast(e.message, 'error'); return null; }
  }

  async function subirEnSeccion(s) {
    const file = await UI.elegirArchivo();
    if (!file) return;
    const S = A().S;
    const r = await subir(S.pac.expediente, s.id, file);
    if (!r) return;
    A().renderVisor();
    toast('Reporte subido y vinculado a «' + s.title + '».', 'ok', s.parser ? { label: '⚡ Autocompletar', fn: () => autocompletar(s) } : null);
  }

  // ------------------------------------------------------------------
  // Repositorio del paciente
  // ------------------------------------------------------------------
  function filaDoc(d, extra) {
    const S = A().S;
    const usadoEn = SC.SECTIONS.filter(s => s.doc && (S.edit || S.pac)['doc_' + s.id] === d.id).map(s => s.title);
    return h('div.repo-item',
      h('div.repo-ic', icon('file'), h('small', tipoCorto(d))),
      h('div.repo-info',
        h('b', d.nombre),
        h('small', [fmtFecha(String(d.subido).slice(0, 10)), d.usuario, d.origen && d.origen !== 'subido' ? d.origen : ''].filter(Boolean).join(' · ')),
        usadoEn.length ? h('small.used', 'Vinculado a: ' + usadoEn.join(', ')) : (d.seccion ? h('small', 'Subido en: ' + nombreSeccion(d.seccion)) : null)),
      h('div.repo-acc', h('button.btn.sm.ghost', { onclick: () => ver(d.id, d.nombre) }, icon('eye'), 'Ver'), extra || null));
  }

  async function refrescarDocs() {
    const S = A().S;
    const r = await API.call('listDocumentos', { expediente: S.pac.expediente });
    S.docs = r.documentos || [];
  }

  async function repositorio() {
    const S = A().S;
    try { await conCarga('Cargando repositorio…', refrescarDocs); } catch (e) { toast(e.message, 'error'); return; }
    const lista = h('div.repo-list', S.docs.length ? S.docs.map(d => filaDoc(d)) : h('p.muted', 'Este paciente aún no tiene reportes en el repositorio.'));
    modal({
      title: 'Repositorio · ' + S.pac.nombre, size: 'wide', body: [lista,
        h('p.small.muted', 'Los archivos se guardan en Google Drive, en la carpeta del paciente. Para vincular un reporte a una sección, entre en modo edición (✎) y use «Repositorio» en la sección.')],
      actions: [{ label: 'Cerrar', cls: 'primary' }]
    });
  }

  async function elegirDelRepositorio(s) {
    const S = A().S;
    try { await conCarga('Cargando repositorio…', refrescarDocs); } catch (e) { toast(e.message, 'error'); return; }
    if (!S.docs.length) { toast('El repositorio está vacío. Use «Subir reporte».', 'warn'); return; }
    // primero los que parecen de esta sección
    const orden = S.docs.slice().sort((a, b) => (b.seccion === s.id) - (a.seccion === s.id));
    let m;
    const vincular = async (d) => {
      try {
        const r = await conCarga('Vinculando…', () => API.call('vincularDocumento', { expediente: S.pac.expediente, seccion: s.id, docId: d.id }));
        S.pac = Object.assign({}, S.pac, r.paciente);
        if (S.edit) { S.edit['doc_' + s.id] = d.id; S.edit.version = S.pac.version; }
        S.lista = null;
        m.close();
        A().renderVisor();
        toast('Reporte vinculado a «' + s.title + '».', 'ok', s.parser ? { label: '⚡ Autocompletar', fn: () => autocompletar(s) } : null);
      } catch (e) { toast(e.message, 'error'); }
    };
    m = modal({
      title: 'Elegir reporte para «' + s.title + '»', size: 'wide',
      body: h('div.repo-list', orden.map(d => filaDoc(d, h('button.btn.sm.primary', { onclick: () => vincular(d) }, icon('link'), 'Usar este')))),
      actions: [{ label: 'Cancelar', cls: 'ghost' }]
    });
  }

  // ------------------------------------------------------------------
  // Lectura de archivos y visor
  // ------------------------------------------------------------------
  async function bytes(docId) {
    const S = A().S;
    if (S.archivos[docId]) return S.archivos[docId];
    const r = await API.call('obtenerDocumento', { docId });
    const f = { ab: UI.base64ToAb(r.base64), mime: r.mime, nombre: r.nombre };
    S.archivos[docId] = f;
    return f;
  }

  async function libPdf() {
    await UI.cargarScript(LIB.pdf);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = LIB.worker;
    return window.pdfjsLib;
  }
  async function libMammoth() { await UI.cargarScript(LIB.mammoth); return window.mammoth; }

  async function leer(f) {
    if (esPdf(f.mime)) return X.readPdf(await libPdf(), new Uint8Array(f.ab.slice(0)));
    if (esDocx(f.mime, f.nombre)) {
      if (/msword/.test(f.mime) && !/\.docx$/i.test(f.nombre)) throw new Error('El formato .doc antiguo no se puede leer en el navegador. Guárdelo como .docx o PDF, o use «Leer con OCR».');
      return X.readDocx(await libMammoth(), f.ab.slice(0));
    }
    return X.fromText('', 'imagen'); // imagen: requiere OCR
  }

  async function ver(docId, nombre) {
    let f;
    try { f = await conCarga('Abriendo ' + (nombre || 'documento') + '…', () => bytes(docId)); } catch (e) { toast(e.message, 'error'); return; }
    const blob = new Blob([f.ab], { type: f.mime });
    const url = URL.createObjectURL(blob);
    let cuerpo;
    if (esPdf(f.mime)) cuerpo = h('iframe.visor', { src: url, title: f.nombre });
    else if (esImg(f.mime)) cuerpo = h('div.visor.img', h('img', { src: url, alt: f.nombre }));
    else if (esDocx(f.mime, f.nombre)) {
      cuerpo = h('div.visor.docx', 'Convirtiendo…');
      libMammoth().then(m => m.convertToHtml({ arrayBuffer: f.ab.slice(0) })).then(r => { cuerpo.innerHTML = r.value; }).catch(e => { cuerpo.textContent = 'No se pudo mostrar: ' + e.message; });
    } else cuerpo = h('p', 'Vista previa no disponible.');
    modal({
      title: f.nombre, size: 'full', body: cuerpo, onClose: () => setTimeout(() => URL.revokeObjectURL(url), 2000),
      actions: [{ label: 'Descargar', cls: 'ghost', icon: 'download', close: false, fn: () => UI.descargar(f.nombre, blob) }, { label: 'Cerrar', cls: 'primary' }]
    });
  }

  // ------------------------------------------------------------------
  // AUTOCOMPLETAR
  // ------------------------------------------------------------------
  async function autocompletar(s) {
    const app = A(), S = app.S;
    if (!S.edit) app.entrarEdicion();
    const docId = S.edit['doc_' + s.id];
    if (!docId) { toast('Primero suba o seleccione el reporte de esta sección.', 'warn'); return; }
    let f, doc;
    try {
      f = await conCarga('Leyendo reporte…', () => bytes(docId));
      doc = await conCarga('Analizando ' + f.nombre + '…', () => leer(f));
    } catch (e) { toast(e.message, 'error'); return; }
    revisar(s, docId, f, doc);
  }

  function revisar(s, docId, f, doc) {
    const app = A(), S = app.S;
    const res = X.extraer(doc, s, S.edit, SC);
    const props = res.props;
    const confTxt = { alta: 'Alta', media: 'Media', baja: 'Baja' };
    const cuerpo = h('div.review');
    cuerpo.appendChild(h('div.review-src', icon('file'), h('b', f.nombre), h('span.muted', ' · reconocido como ', h('b', X.TIPO_NOMBRE[res.detectado] || res.detectado), doc.kind === 'ocr' ? ' (texto por OCR)' : '')));
    if (res.alerta) cuerpo.appendChild(h('div.alert.danger', icon('alert'), h('span', res.alerta)));
    res.warn.forEach(w => cuerpo.appendChild(h('div.alert.warn', icon('alert'), h('span', w))));

    let m;
    const ocrBtn = h('button.btn.sm.ghost', {
      onclick: async () => {
        try {
          const r = await conCarga('Aplicando OCR en el servidor (puede tardar)…', () => API.call('ocrDocumento', { docId }));
          m.close();
          revisar(s, docId, f, X.fromText(r.texto, 'ocr'));
        } catch (e) { toast(e.message, 'error'); }
      }
    }, icon('scan'), 'Leer con OCR');
    if (!doc.hasText || !props.length) cuerpo.appendChild(h('div.alert.info', h('span', doc.hasText ? 'No se encontraron datos para esta sección. ' : 'El archivo no contiene texto seleccionable. '), ocrBtn));

    const filas = props.map(pr => {
      const chk = h('input', { type: 'checkbox', checked: pr.aceptar, 'aria-label': 'Aplicar ' + pr.label });
      const f2 = SC.FIELD[pr.k];
      const inp = f2.t === 'area' ? h('textarea', { rows: 2 }) : h('input', { type: f2.t === 'date' ? 'date' : 'text', value: pr.v });
      if (f2.t === 'area') inp.value = pr.v;
      inp.addEventListener('input', () => { chk.checked = true; });
      const alts = pr.alt ? h('div.alts', h('span.small.muted', 'Otras cifras en el reporte: '), pr.alt.map(a => h('button.alt', { type: 'button', title: a.ev, onclick: () => { inp.value = a.v; chk.checked = true; } }, String(a.v)))) : null;
      const tr = h('tr' + (pr.externo ? '.ext' : ''),
        h('td', chk),
        h('td', h('b', pr.label), pr.u ? h('em.small.muted', ' ' + pr.u) : null, pr.externo ? h('div.small.muted', 'Identificación / general') : null),
        h('td.actual', vacio(pr.actual) ? h('span.muted', 'vacío') : UI.fmtValor(f2, pr.actual)),
        h('td', inp, alts),
        h('td', h('span.conf.' + pr.conf, confTxt[pr.conf])),
        h('td.ev', h('small', pr.ev)));
      tr._get = () => ({ k: pr.k, on: chk.checked, v: inp.value });
      return tr;
    });
    if (props.length) {
      const todos = h('input', { type: 'checkbox', title: 'Seleccionar todos', onchange: e => filas.forEach(tr => { tr.querySelector('input[type=checkbox]').checked = e.target.checked; }) });
      cuerpo.appendChild(h('div.tabla-wrap', h('table.tabla.review-t',
        h('thead', h('tr', h('th', todos), h('th', 'Campo'), h('th', 'Valor actual'), h('th', 'Valor propuesto'), h('th', 'Confianza'), h('th', 'De dónde salió'))),
        h('tbody', filas))));
      cuerpo.appendChild(h('p.small.muted', 'Se preseleccionan solo los campos vacíos con confianza alta o media. Revise especialmente los marcados en «Baja» y las cifras discordantes. Nada se guarda hasta pulsar «Guardar cambios» en la ficha.'));
    }
    m = modal({
      title: 'Autocompletar · ' + s.title, size: 'wide', sticky: true, body: cuerpo,
      actions: [{ label: 'Cancelar', cls: 'ghost' }, props.length ? {
        label: 'Aplicar seleccionados', cls: 'primary', icon: 'check', fn: () => {
          const sel = filas.map(tr => tr._get()).filter(x => x.on);
          sel.forEach(x => {
            const fx = SC.FIELD[x.k];
            let v = x.v;
            if (fx.t === 'num') { const n = Number(String(v).replace(',', '.')); v = isFinite(n) && String(v).trim() !== '' ? n : v; }
            app.setCampo(x.k, v, 'auto');
          });
          app.renderVisor();
          const el = document.getElementById('sec-' + s.id);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          toast(sel.length + ' campo(s) completado(s). Revise y pulse «Guardar cambios».', 'ok');
          API.call('registrarAutocompletado', { expediente: S.pac.expediente, seccion: s.id, docId, campos: sel.map(x => x.k) }).catch(() => {});
        }
      } : null].filter(Boolean)
    });
  }

  window.TAVI_DOCS = { barraDocumento, subir, repositorio, ver, autocompletar, leer, bytes };
})();
