/* =====================================================================
 * Registro TAVI · Aplicación (enrutador, sesión, censo, visualizador,
 * edición y módulo de preparación)
 * ===================================================================== */
(function () {
  'use strict';
  const { h, icon, logo, fmtFecha, fmtValor, vacio, norm, toast, modal, confirmar, conCarga } = UI;
  const SC = window.TAVI_SCHEMA, X = window.TAVI_X, API = window.TAVI_API, CFG = window.TAVI_CONFIG || {};

  const CENSO_CAMPOS = ['expediente', 'nombre', 'estado', 'edad', 'sexo', 'fecha_tavi', 'diagnostico', 'contacto', 'proc_valvula', 'proc_tamano',
    'eco_post_fecha', 'ekg_post_fecha', 'seg6_nueva_hosp', 'eco6_fecha', 'seg1a_nueva_hosp', 'eco1a_fecha', 'seg6_muerte', 'seg1a_muerte', 'comp_muerte_hosp',
    'prep_entrevista', 'prep_valvula', 'prep_comentarios', 'doc_ekg_pre', 'doc_eco_pre', 'doc_tac_pre', 'doc_lab_pre', 'doc_sesion', 'actualizado', 'version'];
  const ESTADO_CLS = { 'EN PREPARACIÓN': 'amber', 'PROGRAMADO': 'blue', 'REALIZADO': 'green', 'DESCARTADO': 'gray', 'FALLECIDO EN ESPERA': 'rose' };

  const S = {
    user: null, columnas: [], lista: null, docsIdx: {},
    filtro: { q: '', estado: 'TODOS' }, prepQ: '',
    pac: null, docs: [], edit: null, auto: {}, autofilled: new Set(), archivos: {},
    ultimaActividad: Date.now()
  };
  const A = window.TAVI_APP = { S, render, irA, recargarPaciente, cargarLista, puede, renderVisor, entrarEdicion, setCampo, valorActual, ESTADO_CLS };

  function puede(rol) {
    if (!S.user) return false;
    if (S.user.rol === 'admin') return true;
    return rol === 'editor' ? S.user.rol === 'editor' : rol === 'lector';
  }
  function irA(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  // ------------------------------------------------------------------
  // Arranque y sesión
  // ------------------------------------------------------------------
  API.onSesionExpirada = (msg) => { cerrarSesionLocal(); toast(msg || 'La sesión expiró.', 'warn'); render(); };

  function cerrarSesionLocal() {
    API.setToken('');
    S.user = null; S.lista = null; S.pac = null; S.edit = null; S.archivos = {};
    sessionStorage.removeItem('tavi_user');
  }
  async function logout() {
    if (S.edit && hayCambios() && !(await confirmar('Cambios sin guardar', 'Hay cambios sin guardar. ¿Salir de todos modos?', 'Salir', true))) return;
    try { await API.call('logout'); } catch (e) { /* sin importancia */ }
    cerrarSesionLocal();
    location.hash = '#/historial';
    render();
  }

  // Cierre automático por inactividad
  ['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { S.ultimaActividad = Date.now(); }, { passive: true }));
  setInterval(() => {
    if (!S.user) return;
    const lim = (CFG.INACTIVIDAD_MIN || 30) * 60000;
    if (Date.now() - S.ultimaActividad > lim && !(S.edit && hayCambios())) {
      cerrarSesionLocal();
      render();
      toast('Sesión cerrada por inactividad.', 'warn');
    }
  }, 60000);

  window.addEventListener('beforeunload', e => { if (S.edit && hayCambios()) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('hashchange', async () => {
    if (S.edit && hayCambios() && !location.hash.startsWith('#/historial/' + encodeURIComponent(S.pac && S.pac.expediente))) {
      // salió del paciente con cambios pendientes
      const volver = '#/historial/' + encodeURIComponent(S.pac.expediente);
      if (!(await confirmar('Cambios sin guardar', 'Hay cambios sin guardar en ' + S.pac.nombre + '. ¿Descartarlos?', 'Descartar', true))) { history.replaceState(null, '', volver); return; }
      S.edit = null;
    }
    render();
  });

  function init() {
    try { S.user = JSON.parse(sessionStorage.getItem('tavi_user') || 'null'); } catch (e) { S.user = null; }
    if (!API.token) S.user = null;
    if (!location.hash) history.replaceState(null, '', '#/historial');
    render();
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // ------------------------------------------------------------------
  // Render raíz
  // ------------------------------------------------------------------
  function render() {
    const root = document.getElementById('app');
    root.innerHTML = '';
    if (!S.user) { root.appendChild(vistaLogin()); return; }
    if (S.user.debe_cambiar) { root.appendChild(vistaCambioPassword(true)); return; }
    const ruta = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
    const query = new URLSearchParams(location.hash.split('?')[1] || '');
    root.appendChild(barraSuperior(ruta[0]));
    if (API.demo) root.appendChild(h('div.demo-banner', icon('alert'), ' Modo demostración: datos ficticios en memoria, nada se guarda. Configure API_URL en js/config.js para conectar con Apps Script.'));
    const main = h('main.main');
    root.appendChild(main);
    if (ruta[0] === 'preparacion') vistaPreparacion(main);
    else if (ruta[0] === 'admin' && puede('admin')) window.TAVI_ADMIN.vista(main);
    else if (ruta[0] === 'historial' && ruta[1]) vistaPaciente(main, decodeURIComponent(ruta[1]), query);
    else vistaCenso(main);
  }

  function barraSuperior(activa) {
    const tab = (hash, txt, id) => h('a.tab' + (activa === id ? '.on' : ''), { href: hash }, txt);
    return h('header.topbar',
      h('div.brand', logo(30), h('div', h('strong', 'Registro TAVI'), h('small', CFG.SERVICIO || ''))),
      h('nav.tabs', tab('#/historial', 'Historial TAVI', 'historial'), tab('#/preparacion', 'En preparación', 'preparacion')),
      h('div.userbox',
        h('span.user-chip', { title: S.user.rol }, icon('user'), h('span', S.user.nombre), h('em', S.user.rol)),
        h('button.icon-btn', { title: 'Cambiar contraseña', 'aria-label': 'Cambiar contraseña', onclick: () => modalCambioPassword() }, icon('gear')),
        h('button.icon-btn', { title: 'Cerrar sesión', 'aria-label': 'Cerrar sesión', onclick: logout }, icon('logout'))),
      puede('admin') ? h('a.admin-corner' + (activa === 'admin' ? '.on' : ''), { href: '#/admin', title: 'Administración' }, icon('gear'), h('span', 'Administración')) : null
    );
  }

  // ------------------------------------------------------------------
  // Login y contraseña
  // ------------------------------------------------------------------
  function vistaLogin() {
    const usuario = h('input', { name: 'usuario', autocomplete: 'username', required: true, value: localStorage.getItem('tavi_ultimo_usuario') || (API.demo ? 'admin' : ''), autocapitalize: 'none' });
    const pass = h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true, value: API.demo ? 'demo' : '' });
    const err = h('div.form-error');
    const btn = h('button.btn.primary.block', { type: 'submit' }, 'Ingresar');
    const form = h('form.login-card', {
      onsubmit: async e => {
        e.preventDefault();
        err.textContent = ''; btn.disabled = true; btn.textContent = 'Verificando…';
        try {
          const r = await API.call('login', { usuario: usuario.value.trim(), password: pass.value });
          API.setToken(r.token);
          S.user = r.user; S.columnas = r.columnas || [];
          sessionStorage.setItem('tavi_user', JSON.stringify(S.user));
          localStorage.setItem('tavi_ultimo_usuario', usuario.value.trim());
          S.ultimaActividad = Date.now();
          render();
        } catch (ex) {
          err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Ingresar';
        }
      }
    },
      h('div.login-logo', logo(56)),
      h('h1', 'Registro TAVI'),
      h('p.muted', (CFG.HOSPITAL || '') + (CFG.SERVICIO ? ' · ' + CFG.SERVICIO : '')),
      h('label', 'Usuario', usuario),
      h('label', 'Contraseña', pass),
      err, btn,
      API.demo ? h('p.small.muted', 'Modo demostración: cualquier contraseña funciona.') : null,
      h('p.small.muted.center', 'Acceso restringido a personal autorizado. La información clínica es confidencial.')
    );
    return h('div.login-wrap', form);
  }

  function formPassword(onOk) {
    const a = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Contraseña actual' });
    const b = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Nueva (mín. 8, letras y números)' });
    const c = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Repita la nueva contraseña' });
    const err = h('div.form-error');
    const enviar = async () => {
      err.textContent = '';
      if (b.value !== c.value) { err.textContent = 'Las contraseñas nuevas no coinciden.'; return false; }
      try { await API.call('cambiarPassword', { actual: a.value, nueva: b.value }); onOk(); return true; }
      catch (ex) { err.textContent = ex.message; return false; }
    };
    return { campos: [h('label', 'Contraseña actual', a), h('label', 'Nueva contraseña', b), h('label', 'Confirmar', c), err], enviar };
  }
  function vistaCambioPassword() {
    const f = formPassword(() => { S.user.debe_cambiar = false; sessionStorage.setItem('tavi_user', JSON.stringify(S.user)); toast('Contraseña actualizada.', 'ok'); render(); });
    return h('div.login-wrap', h('form.login-card', { onsubmit: e => { e.preventDefault(); f.enviar(); } },
      h('div.login-logo', logo(48)), h('h1', 'Cambie su contraseña'),
      h('p.muted', 'Es su primer ingreso o un administrador restableció su contraseña.'),
      f.campos, h('button.btn.primary.block', { type: 'submit' }, 'Guardar contraseña'),
      h('button.btn.ghost.block', { type: 'button', onclick: logout }, 'Cancelar y salir')));
  }
  function modalCambioPassword() {
    const f = formPassword(() => toast('Contraseña actualizada.', 'ok'));
    modal({ title: 'Cambiar contraseña', body: f.campos, actions: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Guardar', cls: 'primary', fn: () => f.enviar() }] });
  }

  // ------------------------------------------------------------------
  // Datos del censo
  // ------------------------------------------------------------------
  async function cargarLista(forzar) {
    if (S.lista && !forzar) return S.lista;
    const r = await API.call('listPacientes', { campos: CENSO_CAMPOS, conDocs: true });
    S.lista = r.pacientes;
    S.docsIdx = r.docs || {};
    S.columnas = r.columnas || S.columnas;
    return S.lista;
  }

  function badgeEstado(e) {
    return h('span.badge.' + (ESTADO_CLS[e] || 'gray'), e || 'SIN ESTADO');
  }
  const mesesDesde = (f) => { if (!f) return null; const d = new Date(f + 'T12:00:00'); return isNaN(d) ? null : (Date.now() - d) / (30.44 * 86400000); };
  function pillsSeguimiento(p) {
    if (p.estado !== 'REALIZADO') return h('span.muted', '—');
    const m = mesesDesde(p.fecha_tavi);
    const muerto = [p.seg6_muerte, p.seg1a_muerte, p.comp_muerte_hosp].some(v => /^SI/i.test(String(v || '')));
    const pill = (txt, hecho, venceMeses) => {
      const pend = !hecho && m != null && m >= venceMeses;
      return h('span.pill' + (hecho ? '.done' : pend ? '.due' : ''), { title: hecho ? 'Registrado' : pend ? 'Pendiente (ya cumplió el plazo)' : 'Aún no corresponde' }, txt);
    };
    return h('span.pills',
      pill('Alta', !vacio(p.eco_post_fecha) || !vacio(p.ekg_post_fecha), 0.3),
      pill('6 m', !vacio(p.eco6_fecha) || !vacio(p.seg6_nueva_hosp), 6),
      pill('1 a', !vacio(p.eco1a_fecha) || !vacio(p.seg1a_nueva_hosp), 12),
      muerto ? h('span.pill.dead', { title: 'Fallecido' }, '†') : null);
  }

  // ------------------------------------------------------------------
  // Censo · Historial TAVI
  // ------------------------------------------------------------------
  async function vistaCenso(main) {
    S.pac = null; S.edit = null;
    const cont = h('section.card.censo');
    main.appendChild(cont);
    cont.appendChild(h('div.skeleton', 'Cargando pacientes…'));
    try { await cargarLista(); } catch (e) { cont.innerHTML = ''; cont.appendChild(h('div.error-box', e.message, h('button.btn.sm', { onclick: () => { S.lista = null; render(); } }, 'Reintentar'))); return; }
    cont.innerHTML = '';
    const lista = S.lista;
    const conteo = {};
    lista.forEach(p => { conteo[p.estado || 'SIN ESTADO'] = (conteo[p.estado || 'SIN ESTADO'] || 0) + 1; });
    const buscar = h('input.search', { type: 'search', placeholder: 'Buscar por nombre, expediente, diagnóstico o válvula…', value: S.filtro.q, 'aria-label': 'Buscar paciente' });
    const tabla = h('div.tabla-wrap');
    const chips = h('div.chips');
    const pintarChips = () => {
      chips.innerHTML = '';
      ['TODOS'].concat(SC.ESTADOS).forEach(e => {
        const n = e === 'TODOS' ? lista.length : (conteo[e] || 0);
        if (e !== 'TODOS' && !n) return;
        chips.appendChild(h('button.chip' + (S.filtro.estado === e ? '.on' : ''), { type: 'button', onclick: () => { S.filtro.estado = e; pintarChips(); pintar(); } }, e === 'TODOS' ? 'Todos' : e.charAt(0) + e.slice(1).toLowerCase(), h('b', n)));
      });
    };
    const pintar = () => {
      const q = norm(S.filtro.q);
      const filas = lista.filter(p => (S.filtro.estado === 'TODOS' || p.estado === S.filtro.estado) &&
        (!q || norm([p.expediente, p.nombre, p.diagnostico, p.proc_valvula].join(' ')).includes(q)))
        .sort((a, b) => String(b.fecha_tavi || '0').localeCompare(String(a.fecha_tavi || '0')) || String(a.nombre).localeCompare(String(b.nombre)));
      tabla.innerHTML = '';
      if (!filas.length) {
        tabla.appendChild(h('div.vacio', lista.length ? 'Ningún paciente coincide con la búsqueda.' : 'Aún no hay pacientes registrados.',
          puede('editor') ? h('button.btn.primary', { onclick: () => modalNuevoPaciente('REALIZADO') }, icon('plus'), 'Agregar paciente') : null));
        return;
      }
      const t = h('table.tabla.clickable',
        h('thead', h('tr', ['Expediente', 'Paciente', 'Edad', 'Estado', 'Fecha TAVI', 'Válvula', 'Seguimiento'].map(x => h('th', x)))),
        h('tbody', filas.map(p => h('tr', { tabIndex: 0, onclick: () => irA('#/historial/' + encodeURIComponent(p.expediente)), onkeydown: e => { if (e.key === 'Enter') irA('#/historial/' + encodeURIComponent(p.expediente)); } },
          h('td.mono', p.expediente),
          h('td', h('div.nombre', p.nombre), p.diagnostico ? h('div.sub', String(p.diagnostico).slice(0, 80)) : null),
          h('td', vacio(p.edad) ? '—' : p.edad + (p.sexo ? ' · ' + p.sexo : '')),
          h('td', badgeEstado(p.estado)),
          h('td', fmtFecha(p.fecha_tavi) || '—'),
          h('td', p.proc_valvula ? p.proc_valvula + (p.proc_tamano ? ' ' + p.proc_tamano + ' mm' : '') : '—'),
          h('td', pillsSeguimiento(p))))));
      tabla.appendChild(t);
    };
    buscar.addEventListener('input', UI.debounce(() => { S.filtro.q = buscar.value; pintar(); }, 120));
    cont.append(
      h('div.censo-head',
        h('div', h('h2', 'Historial de pacientes TAVI'), h('p.muted', lista.length + ' pacientes registrados · seleccione uno para ver su ficha')),
        h('div.acciones',
          h('button.btn.ghost', { title: 'Actualizar', onclick: async () => { await conCarga('Actualizando…', () => cargarLista(true)); render(); } }, icon('refresh'), 'Actualizar'),
          puede('editor') ? h('button.btn.primary', { onclick: () => modalNuevoPaciente('REALIZADO') }, icon('plus'), 'Agregar paciente') : null)),
      h('div.censo-tools', h('div.search-box', icon('search'), buscar), chips),
      tabla);
    pintarChips(); pintar();
    setTimeout(() => buscar.focus(), 50);
  }

  // ------------------------------------------------------------------
  // Alta de paciente (manual)
  // ------------------------------------------------------------------
  function modalNuevoPaciente(estadoDefecto, alCrear) {
    const v = { estado: estadoDefecto || 'EN PREPARACIÓN' };
    const campos = ['expediente', 'nombre', 'estado', 'sexo', 'fecha_nac', 'edad', 'diagnostico', 'contacto'].map(k => SC.FIELD[k]);
    const cuerpo = h('div.form-grid', campos.map(f => campoEditor(f, v[f.k], val => { v[f.k] = val; })));
    const err = h('div.form-error');
    modal({
      title: 'Agregar paciente', body: [cuerpo, err, h('p.small.muted', 'Los demás datos se completan desde la ficha del paciente (botón ✎) o con los reportes.')],
      actions: [{ label: 'Cancelar', cls: 'ghost' }, {
        label: 'Crear paciente', cls: 'primary', icon: 'plus', fn: async () => {
          err.textContent = '';
          if (vacio(v.expediente) || vacio(v.nombre)) { err.textContent = 'Expediente y nombre son obligatorios.'; return false; }
          if (v.fecha_nac && vacio(v.edad)) v.edad = X.calc.edad(v.fecha_nac);
          const datos = {};
          Object.keys(v).forEach(k => { if (!vacio(v[k])) datos[k] = v[k]; });
          try {
            await conCarga('Creando…', () => API.call('crearPaciente', { datos }));
            toast('Paciente agregado.', 'ok');
            S.lista = null;
            if (alCrear) alCrear(datos); else irA('#/historial/' + encodeURIComponent(String(datos.expediente).trim()));
            return true;
          } catch (e) { err.textContent = e.message; return false; }
        }
      }]
    });
  }

  // ------------------------------------------------------------------
  // Editores de campo
  // ------------------------------------------------------------------
  function parseValor(f, raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    if (f.t === 'num') { const n = Number(s.replace(',', '.')); return isFinite(n) && /^-?\d*(?:[.,]\d+)?$/.test(s) ? n : s; }
    return s;
  }
  function campoEditor(f, valor, onChange, opts) {
    opts = opts || {};
    const id = 'f_' + f.k + (opts.sufijo || '');
    let inp;
    const val = vacio(valor) ? '' : valor;
    if (f.t === 'area') inp = h('textarea', { id, rows: 2 }, val);
    else if (f.t === 'date') inp = h('input', { id, type: 'date', value: String(val).slice(0, 10) });
    else if (f.t === 'sino' || (f.t === 'sel' && !f.free)) {
      const ops = (f.o || []).slice();
      if (val !== '' && !ops.includes(String(val))) ops.unshift(String(val));
      inp = h('select', { id }, h('option', { value: '' }, '—'), ops.map(o => h('option', { value: o, selected: String(val) === o }, o)));
    } else if (f.t === 'sel' && f.free) {
      const dl = 'dl_' + f.k;
      inp = h('input', { id, value: val, list: dl, autocomplete: 'off' });
      inp.setAttribute('list', dl);
      if (!document.getElementById(dl)) document.body.appendChild(h('datalist', { id: dl }, (f.o || []).map(o => h('option', { value: o }))));
    } else if (f.t === 'num') inp = h('input', { id, value: val, inputMode: 'decimal', autocomplete: 'off' });
    else inp = h('input', { id, value: val, autocomplete: 'off' });
    inp.dataset.k = f.k;
    const ev = (inp.tagName === 'SELECT' || f.t === 'date') ? 'change' : 'input';
    inp.addEventListener(ev, () => onChange(parseValor(f, inp.value), inp));
    if (ev === 'input' && f.t === 'num') inp.addEventListener('blur', () => { if (inp.value && typeof parseValor(f, inp.value) !== 'number') inp.classList.add('warn'); else inp.classList.remove('warn'); });
    const lab = h('label.fld' + (f.w === 2 ? '.w2' : '') + (f.calc ? '.calc' : ''), { for: id },
      h('span.fl', f.l, f.u ? h('em', ' (' + f.u + ')') : null, f.req ? h('b.req', ' *') : null, f.calc ? h('span.calc-ic', { title: 'Se calcula automáticamente; puede corregirlo' }, 'ƒ') : null),
      inp);
    return lab;
  }

  // ------------------------------------------------------------------
  // Ficha del paciente
  // ------------------------------------------------------------------
  async function recargarPaciente(exp) {
    const r = await API.call('getPaciente', { expediente: exp });
    S.pac = r.paciente; S.docs = r.documentos || [];
    return r;
  }

  async function vistaPaciente(main, exp, query) {
    const mismo = S.pac && String(S.pac.expediente) === String(exp);
    if (!mismo) {
      S.edit = null;
      main.appendChild(h('div.card.skeleton', 'Cargando ficha…'));
      try { await recargarPaciente(exp); } catch (e) {
        main.innerHTML = '';
        main.appendChild(h('div.card.error-box', e.message, h('a.btn.sm', { href: '#/historial' }, 'Volver al censo')));
        return;
      }
      main.innerHTML = '';
    }
    renderVisor(main);
    const auto = query && query.get('auto');
    if (auto && SC.SECTION[auto] && puede('editor')) {
      history.replaceState(null, '', '#/historial/' + encodeURIComponent(exp));
      if (!S.edit) entrarEdicion();
      setTimeout(() => window.TAVI_DOCS.autocompletar(SC.SECTION[auto]), 80);
    }
  }

  function valorActual(k) { return S.edit ? S.edit[k] : (S.pac ? S.pac[k] : ''); }

  const NO_DIFF = /^(version|carpeta_id|creado|actualizado|actualizado_por|doc_.*)$/;
  function hayCambios() {
    if (!S.edit || !S.pac) return false;
    return Object.keys(S.edit).some(k => !NO_DIFF.test(k) && String(S.edit[k] == null ? '' : S.edit[k]) !== String(S.pac[k] == null ? '' : S.pac[k]));
  }
  function cambiosPendientes() {
    const c = {}, o = {};
    Object.keys(S.edit).forEach(k => {
      if (NO_DIFF.test(k)) return;
      const a = S.pac[k] == null ? '' : S.pac[k], b = S.edit[k] == null ? '' : S.edit[k];
      if (String(a) !== String(b)) { c[k] = b; o[k] = a; }
    });
    return { cambios: c, originales: o };
  }

  function entrarEdicion() {
    S.edit = Object.assign({}, S.pac);
    S.auto = {}; S.autofilled = new Set();
    renderVisor();
  }
  async function salirEdicion() {
    if (hayCambios() && !(await confirmar('Descartar cambios', '¿Descartar los cambios no guardados?', 'Descartar', true))) return;
    S.edit = null; S.autofilled = new Set();
    renderVisor();
  }
  async function guardar() {
    const { cambios, originales } = cambiosPendientes();
    if (!Object.keys(cambios).length) { S.edit = null; renderVisor(); return; }
    try {
      const r = await conCarga('Guardando…', () => API.call('guardarPaciente', { expediente: S.pac.expediente, cambios, originales, version: S.pac.version }));
      S.pac = Object.assign({}, S.pac, r.paciente);
      S.edit = null; S.autofilled = new Set();
      S.lista = null;
      toast(Object.keys(cambios).length + ' campo(s) guardado(s).', 'ok');
      renderVisor();
    } catch (e) {
      if (e.code === 'CONFLICT') {
        modal({ title: 'Conflicto de edición', body: h('p', e.message), actions: [{ label: 'Entendido', cls: 'primary' }] });
      } else toast(e.message, 'error');
    }
  }

  // Cambia un campo durante la edición y recalcula derivados
  function setCampo(k, v, origen) {
    if (!S.edit) return;
    S.edit[k] = v;
    if (origen === 'auto') S.autofilled.add(k); else if (origen !== 'calc') S.autofilled.delete(k);
    const inp = document.querySelector('[data-k="' + k + '"]');
    if (inp && origen && inp.value !== String(vacio(v) ? '' : v)) {
      if (inp.tagName === 'SELECT' && !Array.from(inp.options).some(o => o.value === String(v))) inp.insertBefore(h('option', { value: v }, v), inp.options[1]);
      inp.value = vacio(v) ? '' : String(v).slice(0, SC.FIELD[k] && SC.FIELD[k].t === 'date' ? 10 : 10000);
    }
    if (inp) {
      const fld = inp.closest('.fld');
      if (fld) { fld.classList.toggle('autofilled', S.autofilled.has(k)); fld.classList.toggle('changed', String(S.pac[k] == null ? '' : S.pac[k]) !== String(vacio(v) ? '' : v)); }
    }
    recalcular(k);
    actualizarContador();
  }

  // Campos calculados: solo se escriben si están vacíos o los calculó el sistema
  function calcSet(k, v) {
    if (v == null || v === '') return;
    const cur = S.edit[k];
    if (vacio(cur) || S.auto[k] === cur) { S.auto[k] = v; setCampo(k, v, 'calc'); }
  }
  function recalcular(k) {
    const e = S.edit, n = X.num;
    if (k === 'peso' || k === 'talla') { calcSet('imc', X.calc.imc(n(e.peso), n(e.talla))); calcSet('sc', X.calc.sc(n(e.peso), n(e.talla))); }
    if (k === 'fecha_nac' || k === 'fecha_tavi') calcSet('edad', X.calc.edad(e.fecha_nac, e.fecha_tavi || null));
    if (k === 'proc_valvula') calcSet('proc_tipo', X.calc.tipoValvula(e.proc_valvula));
    if (['lab_pre_creat', 'edad', 'sexo'].includes(k)) calcSet('lab_pre_tfg', X.calc.ckdepi(n(e.lab_pre_creat), n(e.edad), e.sexo));
    if (['lab_post_creat', 'edad', 'sexo'].includes(k)) calcSet('lab_post_tfg', X.calc.ckdepi(n(e.lab_post_creat), n(e.edad), e.sexo));
    if (['lab_post_creat', 'lab_pre_creat'].includes(k)) calcSet('lab_post_lra', X.calc.lra(n(e.lab_pre_creat), n(e.lab_post_creat)));
    if (['eco_post_avai', 'imc'].includes(k)) calcSet('eco_post_mismatch', X.calc.mismatch(n(e.eco_post_avai), n(e.imc)));
    if (k === 'eco_pre_ava' && e.sc) calcSet('eco_pre_avai', X.round(n(e.eco_pre_ava) / n(e.sc), 2));
  }
  function actualizarContador() {
    const el = document.querySelector('.edit-count');
    if (!el) return;
    const n = Object.keys(cambiosPendientes().cambios).length;
    el.textContent = n ? n + ' cambio(s) sin guardar' : 'Sin cambios';
    el.classList.toggle('on', n > 0);
  }

  // --------------------------- Render ficha ---------------------------
  function renderVisor(main) {
    main = main || document.querySelector('main.main');
    if (!main || !S.pac) return;
    const scroll = window.scrollY;
    main.innerHTML = '';
    main.appendChild(cabeceraPaciente());
    main.appendChild(evolucionEco());
    const cols = h('div.cols');
    Object.keys(SC.COLUMNS).forEach(c => {
      const col = h('div.col.col-' + c, h('h3.col-title', SC.COLUMNS[c]));
      SC.SECTIONS.filter(s => s.col === c && (!s.header || S.edit)).forEach(s => col.appendChild(tarjetaSeccion(s)));
      cols.appendChild(col);
    });
    main.appendChild(cols);
    window.scrollTo(0, scroll);
    actualizarContador();
  }

  function cabeceraPaciente() {
    const p = S.pac, ed = !!S.edit;
    const dato = (l, v) => vacio(v) ? null : h('div.hd', h('span', l), h('b', v));
    const acciones = h('div.hd-actions');
    if (ed) {
      acciones.append(
        h('span.edit-count', 'Sin cambios'),
        h('button.btn.ghost', { onclick: salirEdicion }, icon('x'), 'Cancelar'),
        h('button.btn.primary', { onclick: guardar }, icon('save'), 'Guardar cambios'));
    } else {
      acciones.append(
        h('button.btn.ghost', { onclick: () => window.TAVI_DOCS.repositorio() }, icon('folder'), 'Repositorio', h('b.count', S.docs.length)),
        puede('editor') ? h('button.btn.primary.pencil', { title: 'Editar información y subir reportes', onclick: entrarEdicion }, icon('edit'), 'Editar') : null);
    }
    const antecedentes = SC.SECTION.antec.fields.filter(f => /^SI/i.test(String(p[f.k] || ''))).map(f => f.l);
    return h('section.card.pac-head' + (ed ? '.editing' : ''),
      h('div.pac-top',
        h('a.back', { href: '#/historial', title: 'Volver al censo' }, icon('back'), 'Censo'),
        acciones),
      h('div.pac-main',
        h('div.pac-id',
          h('h2', p.nombre || '(sin nombre)'),
          h('div.pac-meta', h('span.mono', 'Exp. ' + p.expediente), badgeEstado(p.estado),
            vacio(p.edad) ? null : h('span', p.edad + ' años'), p.sexo ? h('span', p.sexo === 'F' ? 'Femenino' : p.sexo === 'M' ? 'Masculino' : p.sexo) : null)),
        h('div.pac-datos',
          dato('Fecha TAVI', fmtFecha(p.fecha_tavi)),
          dato('Válvula', p.proc_valvula ? p.proc_valvula + (p.proc_tamano ? ' ' + p.proc_tamano + ' mm' : '') : ''),
          dato('Contacto', p.contacto),
          dato('IMC / SC', !vacio(p.imc) ? p.imc + ' kg/m² · ' + (p.sc || '—') + ' m²' : ''),
          p.estudios_url ? h('div.hd', h('span', 'Estudios'), h('a', { href: p.estudios_url, target: '_blank', rel: 'noopener' }, icon('link'), 'Abrir enlace')) : null)),
      p.diagnostico ? h('div.pac-dx', h('span', 'Diagnóstico'), h('p', p.diagnostico)) : null,
      antecedentes.length && !ed ? h('div.pac-chips', antecedentes.map(a => h('span.tag', a))) : null,
      ed ? h('div.edit-hint', icon('bolt'), ' Modo edición: suba o seleccione el reporte de cada sección y use «Autocompletar información». Los valores propuestos se marcan en amarillo y solo se guardan al pulsar «Guardar cambios».') : null
    );
  }

  function evolucionEco() {
    const p = S.edit || S.pac;
    const cols = [['Pre-TAVI', 'eco_pre_'], ['Intra', 'intra_'], ['Alta', 'eco_post_'], ['6 meses', 'eco6_'], ['1 año', 'eco1a_']];
    const filas = [['Fecha', 'fecha', 'date'], ['FEVI', 'fevi', '%'], ['Gradiente medio', 'gm', 'mmHg'], ['V máxima', 'vmax', 'm/s'], ['Área valvular', 'ava', 'cm²'], ['AVA indexada', 'avai', 'cm²/m²']];
    const hayDatos = cols.some(([, pre]) => filas.some(([, k]) => !vacio(p[pre + k])));
    if (!hayDatos) return h('div');
    const val = (pre, k, u) => {
      const v = p[pre + k];
      if (vacio(v)) return h('td.muted', '—');
      return h('td', u === 'date' ? fmtFecha(v) : UI.fmtNum(v) + ' ' + u);
    };
    return h('section.card.evo',
      h('h3', icon('heart'), 'Evolución ecocardiográfica'),
      h('div.tabla-wrap', h('table.tabla.compacta',
        h('thead', h('tr', h('th', ''), cols.map(c => h('th', c[0])))),
        h('tbody', filas.map(([l, k, u]) => h('tr', h('th', l), cols.map(([, pre]) => val(pre, k, u))))),
        h('tbody', h('tr', h('th', 'Fuga'), h('td.muted', '—'), h('td', p.intra_fugas || '—'), h('td', p.eco_post_fuga_pv || '—'), h('td.muted', '—'), h('td.muted', '—'))))));
  }

  function tarjetaSeccion(s) {
    const p = S.edit || S.pac, ed = !!S.edit;
    const llenos = s.fields.filter(f => !vacio(p[f.k])).length;
    const head = h('div.sec-head',
      h('h4', s.title),
      h('span.sec-count', { title: 'Campos con información' }, llenos + '/' + s.fields.length));
    const card = h('section.sec.card' + (llenos === 0 ? '.vacia' : ''), { id: 'sec-' + s.id }, head);
    if (s.doc) card.appendChild(window.TAVI_DOCS.barraDocumento(s));
    if (ed) {
      card.appendChild(h('div.form-grid', s.fields.map(f => {
        const el = campoEditor(f, S.edit[f.k], (v) => setCampo(f.k, v));
        if (S.autofilled.has(f.k)) el.classList.add('autofilled');
        if (String(S.pac[f.k] == null ? '' : S.pac[f.k]) !== String(vacio(S.edit[f.k]) ? '' : S.edit[f.k])) el.classList.add('changed');
        if (f.k === 'expediente' && !puede('admin')) { const i = el.querySelector('input'); i.readOnly = true; i.title = 'El expediente no se modifica aquí (Administración > Cambiar expediente).'; }
        return el;
      })));
    } else if (s.chips) {
      const si = s.fields.filter(f => /^SI/i.test(String(p[f.k] || '')));
      const no = s.fields.filter(f => /^NO/i.test(String(p[f.k] || '')));
      const nd = s.fields.filter(f => vacio(p[f.k]) || /^N\/D/i.test(String(p[f.k])));
      card.appendChild(h('div.chips-view',
        si.length ? si.map(f => h('span.tag.on', f.l + (String(p[f.k]).length > 2 ? ': ' + String(p[f.k]).replace(/^SI[:\s]*/i, '') : ''))) : h('span.muted', 'Sin antecedentes positivos registrados'),
        no.length ? h('p.small.muted', 'Negativos: ' + no.map(f => f.l).join(', ')) : null,
        nd.length && nd.length < s.fields.length ? h('p.small.muted', 'Sin dato: ' + nd.map(f => f.l).join(', ')) : null));
    } else {
      card.appendChild(h('div.view-grid', s.fields.map(f => {
        const v = fmtValor(f, p[f.k]);
        return h('div.fv' + (f.w === 2 || String(v).length > 38 ? '.w2' : '') + (vacio(p[f.k]) ? '.nd' : ''), h('span.fl', f.l), h('span.vl', vacio(p[f.k]) ? '—' : v));
      })));
    }
    return card;
  }

  // ------------------------------------------------------------------
  // Módulo de preparación (censo de estudios hasta la TAVI)
  // ------------------------------------------------------------------
  async function vistaPreparacion(main) {
    S.pac = null; S.edit = null;
    const cont = h('section.card.censo');
    main.appendChild(cont);
    cont.appendChild(h('div.skeleton', 'Cargando…'));
    try { await cargarLista(); } catch (e) { cont.innerHTML = ''; cont.appendChild(h('div.error-box', e.message)); return; }
    cont.innerHTML = '';
    const enPrep = () => S.lista.filter(p => p.estado === 'EN PREPARACIÓN' || p.estado === 'PROGRAMADO');
    const buscar = h('input.search', { type: 'search', placeholder: 'Buscar paciente en preparación…', value: S.prepQ, 'aria-label': 'Buscar' });
    const tabla = h('div.tabla-wrap');
    const docCell = (p, d) => {
      const id = p['doc_' + d.sec];
      const doc = id && S.docsIdx[id];
      if (id) {
        return h('td.doc-cell', h('button.doc-ok', { title: (doc ? doc.nombre : 'Documento') + ' · clic para ver', onclick: e => { e.stopPropagation(); window.TAVI_DOCS.ver(id, doc && doc.nombre); } }, icon('check'), h('span', 'Ver')),
          puede('editor') ? h('button.mini', { title: 'Reemplazar reporte', onclick: e => { e.stopPropagation(); subirPrep(p, d); } }, icon('upload')) : null);
      }
      return h('td.doc-cell', puede('editor') ? h('button.doc-add', { title: 'Subir ' + d.l, onclick: e => { e.stopPropagation(); subirPrep(p, d); } }, icon('plus'), h('span', 'Subir')) : h('span.muted', '—'));
    };
    const pintar = () => {
      const q = norm(S.prepQ);
      const filas = enPrep().filter(p => !q || norm([p.expediente, p.nombre, p.diagnostico, p.contacto].join(' ')).includes(q))
        .sort((a, b) => (a.estado === b.estado ? 0 : a.estado === 'PROGRAMADO' ? -1 : 1) || String(a.nombre).localeCompare(String(b.nombre)));
      tabla.innerHTML = '';
      if (!filas.length) { tabla.appendChild(h('div.vacio', 'No hay pacientes en preparación.')); return; }
      tabla.appendChild(h('table.tabla.prep',
        h('thead', h('tr', h('th', '#'), h('th', 'Paciente'), h('th', 'Contacto'), h('th', 'Entrevista'), SC.PREP_DOCS.map(d => h('th.c', d.l)), h('th', 'Avance'), h('th', 'Comentarios'), h('th', ''))),
        h('tbody', filas.map((p, i) => {
          const hechos = SC.PREP_DOCS.filter(d => p['doc_' + d.sec]).length + (p.prep_entrevista ? 1 : 0);
          const total = SC.PREP_DOCS.length + 1;
          return h('tr',
            h('td.muted', i + 1),
            h('td', h('a.nombre', { href: '#/historial/' + encodeURIComponent(p.expediente) }, p.nombre),
              h('div.sub', h('span.mono', p.expediente), ' ', badgeEstado(p.estado), p.estado === 'PROGRAMADO' && p.fecha_tavi ? ' ' + fmtFecha(p.fecha_tavi) : ''),
              p.diagnostico ? h('div.sub', String(p.diagnostico).slice(0, 70)) : null,
              p.prep_valvula ? h('div.sub', 'Válvula prevista: ', h('b', p.prep_valvula)) : null),
            h('td.small', p.contacto || '—'),
            h('td.small', p.prep_entrevista ? fmtFecha(p.prep_entrevista) : h('span.muted', 'Pendiente')),
            SC.PREP_DOCS.map(d => docCell(p, d)),
            h('td', h('div.progress', { title: hechos + ' de ' + total }, h('i', { style: { width: Math.round(hechos / total * 100) + '%' } })), h('span.small.muted', hechos + '/' + total)),
            h('td.small.coment', p.prep_comentarios || ''),
            h('td', puede('editor') ? h('button.icon-btn', { title: 'Editar datos de preparación', onclick: () => modalPrep(p) }, icon('edit')) : null));
        }))));
    };
    buscar.addEventListener('input', UI.debounce(() => { S.prepQ = buscar.value; pintar(); }, 120));
    const n = enPrep().length;
    cont.append(
      h('div.censo-head',
        h('div', h('h2', 'Pacientes en preparación'), h('p.muted', n + ' pacientes reuniendo estudios para TAVI · al marcarlos como realizados pasan al historial')),
        h('div.acciones',
          h('button.btn.ghost', { onclick: async () => { await conCarga('Actualizando…', () => cargarLista(true)); render(); } }, icon('refresh'), 'Actualizar'),
          puede('editor') ? h('button.btn.primary', { onclick: () => modalNuevoPaciente('EN PREPARACIÓN', async () => { await cargarLista(true); render(); }) }, icon('plus'), 'Agregar a preparación') : null)),
      h('div.censo-tools', h('div.search-box', icon('search'), buscar)),
      tabla);
    pintar();
  }

  async function subirPrep(p, d) {
    const file = await UI.elegirArchivo();
    if (!file) return;
    const r = await window.TAVI_DOCS.subir(p.expediente, d.sec, file);
    if (!r) return;
    await cargarLista(true);
    render();
    const sec = SC.SECTION[d.sec];
    if (sec.parser && sec.parser !== 'generico') {
      toast(d.l + ' subido para ' + p.nombre + '.', 'ok', { label: '⚡ Autocompletar ahora', fn: () => irA('#/historial/' + encodeURIComponent(p.expediente) + '?auto=' + d.sec) });
    } else toast(d.l + ' subido.', 'ok');
  }

  function modalPrep(p) {
    const v = {};
    const campos = ['estado', 'fecha_tavi', 'contacto', 'diagnostico'].map(k => SC.FIELD[k]).concat(SC.PREP_FIELDS);
    const err = h('div.form-error');
    modal({
      title: p.nombre + ' · preparación', body: [h('div.form-grid', campos.map(f => campoEditor(f, p[f.k], val => { v[f.k] = val; }, { sufijo: '_m' }))), err,
        h('p.small.muted', 'Al cambiar el estado a REALIZADO el paciente sale de este censo y queda en el historial TAVI.')],
      actions: [{ label: 'Cancelar', cls: 'ghost' }, {
        label: 'Guardar', cls: 'primary', fn: async () => {
          const cambios = {}, originales = {};
          Object.keys(v).forEach(k => { if (String(v[k]) !== String(p[k] == null ? '' : p[k])) { cambios[k] = v[k]; originales[k] = p[k] == null ? '' : p[k]; } });
          if (!Object.keys(cambios).length) return true;
          try {
            await conCarga('Guardando…', () => API.call('guardarPaciente', { expediente: p.expediente, cambios, originales, version: p.version }));
            toast('Guardado.', 'ok'); await cargarLista(true); render(); return true;
          } catch (e) { err.textContent = e.message; return false; }
        }
      }]
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
