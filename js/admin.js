/* =====================================================================
 * Registro TAVI · Módulo de administración (solo rol admin)
 * Usuarios · Sistema y respaldos · Migración · Auditoría · Exportar
 * ===================================================================== */
(function () {
  'use strict';
  const { h, icon, fmtFecha, toast, modal, confirmar, conCarga } = UI;
  const SC = window.TAVI_SCHEMA, API = window.TAVI_API;
  let pestana = 'usuarios';

  function vista(main) {
    const cont = h('section.card.admin');
    const tabs = [['usuarios', 'Usuarios'], ['sistema', 'Sistema y respaldos'], ['migracion', 'Migración'], ['auditoria', 'Auditoría']];
    const cuerpo = h('div.admin-body');
    const nav = h('div.subtabs', tabs.map(([id, t]) => h('button' + (pestana === id ? '.on' : ''), { type: 'button', onclick: () => { pestana = id; window.TAVI_APP.render(); } }, t)));
    cont.append(h('div.censo-head', h('div', h('h2', 'Administración'), h('p.muted', 'Usuarios, columnas de la base de datos, respaldos, migración del Excel anterior y bitácora.'))), nav, cuerpo);
    main.appendChild(cont);
    ({ usuarios, sistema, migracion, auditoria })[pestana](cuerpo);
  }

  function mostrarTemporal(usuario, temp) {
    modal({
      title: 'Contraseña temporal', body: [h('p', 'Entregue estos datos al usuario de forma privada. Se le pedirá cambiar la contraseña al ingresar.'),
        h('div.temp-pass', h('div', 'Usuario: ', h('b.mono', usuario)), h('div', 'Contraseña: ', h('b.mono', temp))),
        h('p.small.muted', 'Esta contraseña no se volverá a mostrar.')],
      actions: [{ label: 'Copiar', cls: 'ghost', close: false, fn: () => { navigator.clipboard && navigator.clipboard.writeText('Usuario: ' + usuario + '  Contraseña: ' + temp); toast('Copiado.', 'ok'); } }, { label: 'Listo', cls: 'primary' }]
    });
  }

  // --------------------------- Usuarios ---------------------------
  async function usuarios(el) {
    el.appendChild(h('div.skeleton', 'Cargando…'));
    let lista;
    try { lista = await API.call('listUsuarios'); } catch (e) { el.innerHTML = ''; el.appendChild(h('div.error-box', e.message)); return; }
    el.innerHTML = '';
    const rolSel = (v) => h('select', ['admin', 'editor', 'lector'].map(r => h('option', { value: r, selected: v === r }, r)));
    const nuevo = { usuario: h('input', { placeholder: 'usuario (ej. dra.lopez)', autocapitalize: 'none' }), nombre: h('input', { placeholder: 'Nombre completo' }), rol: rolSel('editor') };
    el.append(
      h('div.row-form',
        h('label', 'Usuario', nuevo.usuario), h('label', 'Nombre', nuevo.nombre), h('label', 'Rol', nuevo.rol),
        h('button.btn.primary', {
          onclick: async () => {
            try {
              const r = await conCarga('Creando usuario…', () => API.call('guardarUsuario', { usuario: nuevo.usuario.value, nombre: nuevo.nombre.value, rol: nuevo.rol.value }));
              if (r.temporal) mostrarTemporal(r.usuario, r.temporal);
              window.TAVI_APP.render();
            } catch (e) { toast(e.message, 'error'); }
          }
        }, icon('plus'), 'Crear usuario')),
      h('p.small.muted', 'Roles: admin (todo, incluida esta sección) · editor (agrega y modifica pacientes, sube reportes) · lector (solo consulta).'),
      h('div.tabla-wrap', h('table.tabla',
        h('thead', h('tr', ['Usuario', 'Nombre', 'Rol', 'Activo', 'Último acceso', ''].map(x => h('th', x)))),
        h('tbody', lista.map(u => {
          const rol = rolSel(u.rol), act = h('input', { type: 'checkbox', checked: u.activo });
          return h('tr',
            h('td.mono', u.usuario), h('td', u.nombre), h('td', rol), h('td', act), h('td.small', u.ultimo_acceso || '—'),
            h('td.nowrap',
              h('button.btn.sm.ghost', { onclick: async () => { try { await API.call('guardarUsuario', { usuario: u.usuario, nombre: u.nombre, rol: rol.value, activo: act.checked }); toast('Usuario actualizado.', 'ok'); } catch (e) { toast(e.message, 'error'); } } }, icon('save'), 'Guardar'),
              h('button.btn.sm.ghost', { onclick: async () => { if (!(await confirmar('Restablecer contraseña', '¿Generar una contraseña temporal para ' + u.usuario + '?'))) return; try { const r = await API.call('resetPassword', { usuario: u.usuario }); mostrarTemporal(r.usuario, r.temporal); } catch (e) { toast(e.message, 'error'); } } }, 'Restablecer contraseña')));
        })))));
  }

  // --------------------------- Sistema ---------------------------
  async function sistema(el) {
    el.appendChild(h('div.skeleton', 'Cargando…'));
    let info;
    try { info = await API.call('infoSistema'); } catch (e) { el.innerHTML = ''; el.appendChild(h('div.error-box', e.message)); return; }
    el.innerHTML = '';
    const cols = SC.allColumns();
    const actuales = new Set(window.TAVI_APP.S.columnas || []);
    const faltan = cols.filter(c => !actuales.has(c.k)).length;
    const kpi = (l, v, sub) => h('div.kpi', h('span', l), h('b', v), sub ? h('small', sub) : null);
    el.append(
      h('div.kpis',
        kpi('Pacientes', info.pacientes, Object.entries(info.porEstado || {}).map(([k, v]) => k.toLowerCase() + ': ' + v).join(' · ')),
        kpi('Reportes en repositorio', info.documentos, info.mbDocumentos + ' MB en Drive'),
        kpi('Columnas en la hoja', info.columnas, faltan ? faltan + ' por sincronizar' : 'al día'),
        kpi('Usuarios', info.usuarios),
        kpi('Respaldo semanal', info.respaldoSemanal ? 'Activo' : 'Inactivo', info.ultimoRespaldo ? 'Último: ' + info.ultimoRespaldo : 'Sin respaldos aún'),
        kpi('OCR (escaneados)', info.ocrDisponible ? 'Disponible' : 'No activado', info.ocrDisponible ? 'Drive API activa' : 'Active «Drive API» en Apps Script')),
      h('div.admin-actions',
        h('div.box',
          h('h4', 'Columnas de la base de datos'),
          h('p.small', 'Crea en la hoja PACIENTES las columnas que define js/schema.js. Ejecútelo al instalar y cada vez que agregue campos. Nunca borra columnas ni datos.'),
          h('button.btn' + (faltan ? '.primary' : '.ghost'), {
            onclick: async () => {
              try {
                const r = await conCarga('Sincronizando columnas…', () => API.call('sincronizarColumnas', { columnas: cols, antes: info.columnas }));
                const l = await API.call('listPacientes', { campos: ['expediente'] });
                window.TAVI_APP.S.columnas = l.columnas;
                toast('Hoja sincronizada: ' + r.columnas + ' columnas.', 'ok'); window.TAVI_APP.render();
              } catch (e) { toast(e.message, 'error'); }
            }
          }, icon('refresh'), faltan ? 'Sincronizar (' + faltan + ' nuevas)' : 'Sincronizar columnas')),
        h('div.box',
          h('h4', 'Respaldos'),
          h('p.small', 'Copia completa de la hoja en la carpeta «Respaldos» (se conservan las 8 más recientes). Google Sheets además guarda su propio historial de versiones.'),
          h('div.btns',
            h('button.btn.ghost', { onclick: async () => { try { const r = await conCarga('Creando respaldo…', () => API.call('respaldoAhora')); toast('Respaldo creado: ' + r.nombre, 'ok'); } catch (e) { toast(e.message, 'error'); } } }, icon('save'), 'Respaldar ahora'),
            info.respaldoSemanal ? null : h('button.btn.ghost', { onclick: async () => { try { await API.call('instalarRespaldo'); toast('Respaldo semanal activado (lunes 5:00).', 'ok'); window.TAVI_APP.render(); } catch (e) { toast(e.message, 'error'); } } }, 'Activar respaldo semanal'))),
        h('div.box',
          h('h4', 'Accesos directos'),
          h('p.small', 'Solo funcionan para cuentas de Google con permiso sobre estos archivos.'),
          h('div.btns',
            info.hojaUrl ? h('a.btn.ghost', { href: info.hojaUrl, target: '_blank', rel: 'noopener' }, icon('link'), 'Hoja de cálculo') : null,
            info.carpetaUrl ? h('a.btn.ghost', { href: info.carpetaUrl, target: '_blank', rel: 'noopener' }, icon('folder'), 'Carpeta de reportes') : null)),
        h('div.box',
          h('h4', 'Exportar para análisis'),
          h('p.small', 'Descarga CSV con todas las columnas. Contiene datos personales: guárdelo en un equipo seguro o anonimícelo antes de compartir.'),
          h('div.btns',
            h('button.btn.ghost', { onclick: () => exportar(false) }, icon('download'), 'CSV completo'),
            h('button.btn.ghost', { onclick: () => exportar(true) }, icon('download'), 'CSV anonimizado'))),
        h('div.box',
          h('h4', 'Corregir número de expediente'),
          h('p.small', 'Cambia el expediente de un paciente y actualiza sus documentos y carpeta.'),
          cambiarExp())));
  }

  function cambiarExp() {
    const a = h('input', { placeholder: 'Actual (ej. PROV-001)' }), b = h('input', { placeholder: 'Correcto' });
    return h('div.row-form.compact', a, b, h('button.btn.ghost', {
      onclick: async () => {
        if (!a.value || !b.value) return;
        if (!(await confirmar('Cambiar expediente', 'Cambiar ' + a.value + ' por ' + b.value + '?'))) return;
        try { await conCarga('Actualizando…', () => API.call('cambiarExpediente', { expediente: a.value.trim(), nuevo: b.value.trim() })); window.TAVI_APP.S.lista = null; toast('Expediente actualizado.', 'ok'); a.value = b.value = ''; } catch (e) { toast(e.message, 'error'); }
      }
    }, 'Cambiar'));
  }

  async function exportar(anonimo) {
    try {
      const cols = SC.allColumns().filter(c => !/^doc_|^carpeta_id$/.test(c.k));
      const r = await conCarga('Preparando exportación…', () => API.call('listPacientes', { campos: cols.map(c => c.k) }));
      const quitar = anonimo ? new Set(['nombre', 'contacto', 'fecha_nac', 'estudios_url', 'prep_comentarios', 'actualizado_por']) : new Set();
      const usar = cols.filter(c => !quitar.has(c.k));
      const q = v => { const s = v == null ? '' : String(v); return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const lineas = [usar.map(c => q(c.k)).join(','), usar.map(c => q(c.l)).join(',')];
      r.pacientes.forEach((p, i) => lineas.push(usar.map(c => q(anonimo && c.k === 'expediente' ? 'P' + String(i + 1).padStart(4, '0') : p[c.k])).join(',')));
      UI.descargar('registro_tavi_' + (anonimo ? 'anonimizado_' : '') + UI.hoy() + '.csv', '﻿' + lineas.join('\n'), 'text/csv;charset=utf-8');
    } catch (e) { toast(e.message, 'error'); }
  }

  // --------------------------- Migración ---------------------------
  function migracion(el) {
    const url = h('input', { placeholder: 'https://docs.google.com/spreadsheets/d/…' });
    const buscar = h('input', { type: 'checkbox', checked: true });
    const salida = h('div.mig-out');
    el.append(
      h('div.box.wide',
        h('h4', 'Importar el Excel anterior (PROTOCOLO + PREPARACION)'),
        h('ol.small',
          h('li', 'Suba el archivo PROTOCOLO_TAVI.xlsx a Google Drive y ábralo con Google Sheets (Archivo > Guardar como Hojas de cálculo de Google).'),
          h('li', 'Pegue aquí el enlace de esa hoja. La cuenta propietaria del Apps Script debe poder abrirla.'),
          h('li', 'Antes, sincronice las columnas en «Sistema y respaldos».')),
        h('label', 'Enlace de la hoja anterior', url),
        h('label.check', buscar, ' Buscar en Drive los reportes nombrados en PREPARACION y las carpetas de la columna ESTUDIOS, y vincularlos'),
        h('p.small.muted', 'Valores como «63%%», «54mmhg» o 0.73 (FEVI) se convierten a números. Solo se llenan campos vacíos: puede ejecutarla varias veces sin duplicar pacientes.'),
        h('button.btn.primary', {
          onclick: async () => {
            if (!url.value.trim()) { toast('Pegue el enlace.', 'warn'); return; }
            const mapeo = SC.allColumns().filter(c => c.old).map(c => ({ k: c.k, old: c.old, t: c.t, pct: c.pct }));
            try {
              const r = await conCarga('Migrando (puede tardar varios minutos)…', () => API.call('migrar', { url: url.value.trim(), mapeo, buscarArchivos: buscar.checked }));
              window.TAVI_APP.S.lista = null;
              salida.innerHTML = '';
              salida.append(
                h('div.kpis', h('div.kpi', h('span', 'Pacientes creados'), h('b', r.creados)), h('div.kpi', h('span', 'Completados'), h('b', r.completados)),
                  h('div.kpi', h('span', 'Reportes vinculados'), h('b', r.docsVinculados)), h('div.kpi', h('span', 'Archivos indexados'), h('b', r.docsIndexados))),
                r.avisos.length ? h('details', { open: true }, h('summary', 'Avisos (' + r.avisos.length + ')'), h('ul.small', r.avisos.map(a => h('li', a)))) : null,
                r.omitidos.length ? h('details', h('summary', 'Filas omitidas (' + r.omitidos.length + ')'), h('ul.small', r.omitidos.map(a => h('li', a)))) : null,
                r.docsNoEncontrados.length ? h('details', h('summary', 'Reportes no encontrados en Drive (' + r.docsNoEncontrados.length + ')'), h('p.small.muted', 'Súbalos desde el módulo de preparación o desde la ficha del paciente.'), h('ul.small', r.docsNoEncontrados.map(a => h('li', a)))) : null);
              toast('Migración terminada.', 'ok');
            } catch (e) { toast(e.message, 'error'); }
          }
        }, icon('upload'), 'Iniciar migración')),
      salida);
  }

  // --------------------------- Auditoría ---------------------------
  async function auditoria(el) {
    const filtro = h('input', { placeholder: 'Filtrar por expediente' });
    const tabla = h('div.tabla-wrap');
    const cargar = async () => {
      tabla.innerHTML = '';
      tabla.appendChild(h('div.skeleton', 'Cargando…'));
      try {
        const r = await API.call('auditoria', { limite: 300, expediente: filtro.value.trim() || null });
        tabla.innerHTML = '';
        tabla.appendChild(h('table.tabla.compacta',
          h('thead', h('tr', ['Fecha', 'Usuario', 'Acción', 'Expediente', 'Detalle'].map(x => h('th', x)))),
          h('tbody', r.registros.map(a => h('tr', h('td.nowrap.small', a.fecha), h('td', a.usuario), h('td', a.accion), h('td.mono', a.expediente), h('td.small.detalle', resumenDetalle(a.detalle)))))));
      } catch (e) { tabla.innerHTML = ''; tabla.appendChild(h('div.error-box', e.message)); }
    };
    el.append(h('div.row-form.compact', filtro, h('button.btn.ghost', { onclick: cargar }, icon('search'), 'Buscar')), tabla);
    cargar();
  }
  function resumenDetalle(d) {
    try {
      const o = JSON.parse(d);
      if (o && typeof o === 'object' && !Array.isArray(o)) {
        return Object.keys(o).slice(0, 12).map(k => {
          const f = SC.FIELD[k];
          const v = o[k];
          return (f ? f.l : k) + ': ' + (Array.isArray(v) ? (v[0] || '∅') + ' → ' + (v[1] || '∅') : JSON.stringify(v));
        }).join(' · ') + (Object.keys(o).length > 12 ? ' …' : '');
      }
    } catch (e) { /* texto plano */ }
    return String(d || '');
  }

  window.TAVI_ADMIN = { vista };
})();
