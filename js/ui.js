/* =====================================================================
 * Registro TAVI · Utilidades de interfaz (sin dependencias)
 * ===================================================================== */
(function () {
  'use strict';

  // h('div.clase#id', {attrs}, ...hijos)
  function h(sel, attrs, ...kids) {
    const m = sel.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i);
    const el = document.createElement((m && m[1]) || 'div');
    if (m && m[2]) m[2].replace(/([.#])([\w-]+)/g, (_, t, n) => { if (t === '.') el.classList.add(n); else el.id = n; });
    if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k in el && k !== 'list' && k !== 'form') { try { el[k] = v; } catch (e) { el.setAttribute(k, v); } }
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    kids.flat(Infinity).forEach(k => {
      if (k == null || k === false) return;
      el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
    });
    return el;
  }

  // Íconos (trazos propios, 24x24)
  const P = {
    edit: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4',
    save: 'M5 4h11l3 3v13H5zM8 4v5h8V4M8 20v-6h8v6',
    x: 'M6 6l12 12M18 6L6 18',
    check: 'M5 12l5 5 9-10',
    plus: 'M12 5v14M5 12h14',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
    folder: 'M3 6h6l2 2h10v11H3z',
    file: 'M6 3h8l4 4v14H6zM14 3v4h4',
    bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    back: 'M15 5l-7 7 7 7',
    gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12a7 7 0 0 0-.1-1l2-1.6-2-3.4-2.4 1a7 7 0 0 0-1.7-1L14.5 3h-5l-.3 2.6a7 7 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.3 2.4h5l.3-2.6a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2-1.6c.1-.3.1-.7.1-1z',
    logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
    refresh: 'M20 11a8 8 0 1 0-2 6M20 4v7h-7',
    link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
    download: 'M12 4v12M7 11l5 5 5-5M5 20h14',
    alert: 'M12 3l10 18H2zM12 10v4M12 17v1',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    calc: 'M6 3h12v18H6zM9 7h6M9 11h1M14 11h1M9 15h1M14 15h1M9 18h6',
    heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
    scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10'
  };
  function icon(name, cls) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
    s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', P[name] || P.file);
    s.appendChild(p);
    return s;
  }
  // Isotipo: válvula aórtica de tres velos
  function logo(size) {
    const d = document.createElement('div');
    d.className = 'logo';
    d.innerHTML = `<svg viewBox="0 0 48 48" width="${size || 34}" height="${size || 34}" aria-hidden="true">
      <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="3"/>
      <path d="M24 24 L24 4 M24 24 L6.7 34 M24 24 L41.3 34" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M24 24 Q14 12 24 4 Q34 12 24 24Z M24 24 Q10.5 22 6.7 34 Q20 38 24 24Z M24 24 Q28 38 41.3 34 Q37.5 22 24 24Z" fill="currentColor" opacity=".18"/>
      <circle cx="24" cy="24" r="3" fill="var(--accent)"/></svg>`;
    return d;
  }

  // ---------------- Formato ----------------
  const fmtFecha = s => {
    if (!s) return '';
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s);
  };
  const fmtNum = v => {
    if (v === '' || v == null) return '';
    const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
    if (!isFinite(n) || String(v).trim() === '' || /[a-z]/i.test(String(v))) return String(v);
    return n.toLocaleString('es-SV', { maximumFractionDigits: 2 });
  };
  function fmtValor(f, v) {
    if (v === '' || v == null) return '';
    if (f.t === 'date') return fmtFecha(v);
    if (f.t === 'num') { const s = fmtNum(v); return f.u && /^[-\d.,\s]+$/.test(s) ? s + ' ' + f.u : s; }
    return String(v);
  }
  const vacio = v => v === '' || v == null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  // ---------------- Avisos ----------------
  let toastBox;
  function toast(msg, tipo, accion) {
    if (!toastBox) { toastBox = h('div.toasts', { role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastBox); }
    const t = h('div.toast' + (tipo ? '.' + tipo : ''), h('span', msg));
    if (accion) t.appendChild(h('button.btn.sm.ghost', { onclick: () => { accion.fn(); t.remove(); } }, accion.label));
    t.appendChild(h('button.x', { 'aria-label': 'Cerrar', onclick: () => t.remove() }, '×'));
    toastBox.appendChild(t);
    while (toastBox.children.length > 3) toastBox.firstChild.remove();
    setTimeout(() => t.classList.add('out'), accion ? 9000 : 4500);
    setTimeout(() => t.remove(), accion ? 9600 : 5100);
  }

  // ---------------- Modales ----------------
  function modal(opts) {
    const prev = document.activeElement;
    const cerrar = (v) => { back.remove(); document.removeEventListener('keydown', onKey); if (prev && prev.focus) prev.focus(); if (opts.onClose) opts.onClose(v); };
    const onKey = e => { if (e.key === 'Escape' && !opts.sticky) cerrar(); };
    const body = h('div.modal-body', opts.body);
    const foot = opts.actions ? h('div.modal-foot', opts.actions.map(a => h('button.btn' + (a.cls ? '.' + a.cls.split(' ').join('.') : ''), {
      type: 'button', disabled: a.disabled, onclick: async (ev) => {
        if (a.fn) { const r = await a.fn(ev, cerrar); if (r === false) return; }
        if (a.close !== false) cerrar(a.value);
      }
    }, a.icon ? icon(a.icon) : null, a.label))) : null;
    const box = h('div.modal' + (opts.size ? '.' + opts.size : ''), { role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title || '' },
      h('div.modal-head', h('h3', opts.title || ''), opts.headExtra || null, h('button.x', { 'aria-label': 'Cerrar', onclick: () => cerrar() }, '×')),
      body, foot);
    const back = h('div.modal-back', { onclick: e => { if (e.target === back && !opts.sticky) cerrar(); } }, box);
    document.body.appendChild(back);
    document.addEventListener('keydown', onKey);
    setTimeout(() => { const f = box.querySelector('[autofocus], input, select, textarea, .modal-foot .btn.primary'); if (f) f.focus(); }, 30);
    return { close: cerrar, box, body };
  }
  function confirmar(titulo, texto, ok, peligro) {
    return new Promise(res => {
      modal({
        title: titulo, body: h('p', texto), onClose: v => res(v === true),
        actions: [{ label: 'Cancelar', cls: 'ghost', value: false }, { label: ok || 'Aceptar', cls: peligro ? 'danger' : 'primary', value: true }]
      });
    });
  }

  // Indicador de carga global
  let cargas = 0, cargaEl;
  function cargando(on, texto) {
    if (!cargaEl) { cargaEl = h('div.cargando', h('div.spinner'), h('span.cargando-txt')); document.body.appendChild(cargaEl); }
    cargas += on ? 1 : -1;
    if (cargas < 0) cargas = 0;
    cargaEl.classList.toggle('on', cargas > 0);
    if (on && texto) cargaEl.querySelector('.cargando-txt').textContent = texto;
    if (!cargas) cargaEl.querySelector('.cargando-txt').textContent = '';
  }
  async function conCarga(texto, fn) {
    cargando(true, texto);
    try { return await fn(); } finally { cargando(false); }
  }

  // ---------------- Archivos ----------------
  function leerArchivo(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(new Error('No se pudo leer el archivo.'));
      r.readAsArrayBuffer(file);
    });
  }
  function abToBase64(ab) {
    const bytes = new Uint8Array(ab);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function base64ToAb(b64) {
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  function elegirArchivo(accept) {
    return new Promise(res => {
      const inp = h('input', { type: 'file', accept: accept || '.pdf,.docx,.doc,.jpg,.jpeg,.png', style: { display: 'none' } });
      inp.addEventListener('change', () => { res(inp.files[0] || null); inp.remove(); });
      document.body.appendChild(inp);
      inp.click();
    });
  }
  function descargar(nombre, contenido, mime) {
    const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: mime || 'application/octet-stream' });
    const a = h('a', { href: URL.createObjectURL(blob), download: nombre });
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  const mimeDe = (nombre, tipo) => {
    if (tipo) return tipo;
    const e = String(nombre).toLowerCase().split('.').pop();
    return ({ pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' })[e] || '';
  };

  // Carga diferida de librerías (solo cuando se lee un reporte)
  const libs = {};
  function cargarScript(src) {
    if (libs[src]) return libs[src];
    libs[src] = new Promise((res, rej) => {
      const s = h('script', { src, async: true });
      s.onload = res; s.onerror = () => { delete libs[src]; rej(new Error('No se pudo cargar ' + src.split('/').pop() + ' (¿sin internet?).')); };
      document.head.appendChild(s);
    });
    return libs[src];
  }

  window.UI = { h, add, icon, logo, fmtFecha, fmtNum, fmtValor, vacio, esc, norm, hoy, debounce, toast, modal, confirmar, cargando, conCarga, leerArchivo, abToBase64, base64ToAb, elegirArchivo, descargar, mimeDe, cargarScript };
})();
