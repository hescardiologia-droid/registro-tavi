/* =====================================================================
 * Pacientes.gs — base de datos de pacientes (hoja PACIENTES)
 *   Fila 1: claves (las usa el sistema)   Fila 2: etiquetas legibles
 *   Datos desde la fila 3. Una fila por paciente, una columna por campo.
 * ===================================================================== */

var CAMPOS_CENSO = ['expediente', 'nombre', 'estado', 'edad', 'sexo', 'fecha_tavi', 'diagnostico', 'contacto', 'proc_valvula',
  'proc_tamano', 'eco_post_fecha', 'eco6_fecha', 'eco1a_fecha', 'seg6_muerte', 'seg1a_muerte', 'actualizado', 'version'];

function tablaPacientes_() {
  return leerTabla_(hoja_(APP.HOJAS.PAC), APP.FILA_DATOS);
}

function buscarPaciente_(tabla, expediente) {
  var e = normExp_(expediente);
  for (var i = 0; i < tabla.filas.length; i++) if (normExp_(tabla.filas[i].expediente) === e) return tabla.filas[i];
  return null;
}

function limpiarRegistro_(f) {
  var o = {};
  Object.keys(f).forEach(function (k) { if (k !== '_fila' && k) o[k] = f[k]; });
  return o;
}

// Agrega al final las columnas que falten (claves validadas)
function asegurarColumnas_(claves, etiquetas) {
  var sh = hoja_(APP.HOJAS.PAC);
  var lastCol = Math.max(1, sh.getLastColumn());
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  var faltan = claves.filter(function (k) { return claveValida_(k) && head.indexOf(k) < 0; });
  if (!faltan.length) return head;
  // quitar duplicados conservando el orden
  faltan = faltan.filter(function (k, i) { return faltan.indexOf(k) === i; });
  if (sh.getMaxColumns() < lastCol + faltan.length) sh.insertColumnsAfter(sh.getMaxColumns(), lastCol + faltan.length - sh.getMaxColumns());
  sh.getRange(1, lastCol + 1, 1, faltan.length).setValues([faltan]);
  sh.getRange(2, lastCol + 1, 1, faltan.length).setValues([faltan.map(function (k) { return (etiquetas && etiquetas[k]) || k; })]);
  return head.concat(faltan);
}

function listPacientes_(p) {
  var t = tablaPacientes_();
  var campos = (p.campos && p.campos.length ? p.campos : CAMPOS_CENSO).filter(claveValida_);
  if (campos.indexOf('expediente') < 0) campos.unshift('expediente');
  var filas = t.filas.map(function (f) {
    var o = {};
    campos.forEach(function (k) { o[k] = f[k] === undefined ? '' : f[k]; });
    return o;
  });
  var docs = {};
  if (p.conDocs) {
    leerTabla_(hoja_(APP.HOJAS.DOC)).filas.forEach(function (d) {
      if (String(d.activo).toUpperCase() !== 'NO') docs[d.id] = { id: d.id, nombre: d.nombre, mime: d.mime, seccion: d.seccion, expediente: d.expediente, subido: d.subido };
    });
  }
  return { pacientes: filas, docs: docs, columnas: t.claves };
}

function getPaciente_(p) {
  var t = tablaPacientes_();
  var f = buscarPaciente_(t, p.expediente);
  if (!f) throw err_('No existe el expediente ' + p.expediente, 'NOT_FOUND');
  return { paciente: limpiarRegistro_(f), documentos: documentosDe_(f.expediente) };
}

function crearPaciente_(p, u) {
  var d = p.datos || {};
  var exp = String(d.expediente || '').trim();
  if (!exp) throw err_('El número de expediente es obligatorio.', 'BAD');
  if (!String(d.nombre || '').trim()) throw err_('El nombre es obligatorio.', 'BAD');
  return conLock_(function () {
    var t = tablaPacientes_();
    if (buscarPaciente_(t, exp)) throw err_('Ya existe un paciente con el expediente ' + exp + '.', 'DUPLICATE');
    var ahora = ahora_();
    d.expediente = exp;
    d.nombre = String(d.nombre).trim().toUpperCase();
    d.estado = d.estado || 'EN PREPARACIÓN';
    d.version = 1; d.creado = ahora; d.actualizado = ahora; d.actualizado_por = u.usuario;
    var head = asegurarColumnas_(Object.keys(d));
    var row = head.map(function (k) { return d.hasOwnProperty(k) ? valorCelda_(d[k]) : ''; });
    var sh = hoja_(APP.HOJAS.PAC);
    sh.getRange(Math.max(sh.getLastRow() + 1, APP.FILA_DATOS), 1, 1, row.length).setValues([row]);
    auditar_(u, 'crear_paciente', exp, { nombre: d.nombre, estado: d.estado });
    return { paciente: d };
  });
}

function valorCelda_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'SI' : 'NO';
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

/**
 * Escribe cambios en la fila del paciente (sin control de concurrencia).
 * Úsese dentro de conLock_.
 */
function escribirPaciente_(expediente, cambios, u, accion, opciones) {
  opciones = opciones || {};
  var claves = Object.keys(cambios).filter(claveValida_);
  var head = asegurarColumnas_(claves.concat(['version', 'actualizado', 'actualizado_por']));
  var sh = hoja_(APP.HOJAS.PAC);
  var t = tablaPacientes_();
  var f = buscarPaciente_(t, expediente);
  if (!f) throw err_('No existe el expediente ' + expediente, 'NOT_FOUND');

  if (opciones.versionBase != null && Number(f.version || 0) !== Number(opciones.versionBase)) {
    // Otro usuario guardó después de que se abrió el registro:
    // hay conflicto solo si cambió alguno de los mismos campos.
    var conflictos = claves.filter(function (k) {
      var antes = opciones.originales ? opciones.originales[k] : undefined;
      return antes !== undefined && String(f[k] === undefined ? '' : f[k]) !== String(antes === null ? '' : antes);
    });
    if (conflictos.length) {
      var e = err_('Otro usuario modificó estos campos mientras usted editaba: ' + conflictos.join(', ') + '. Recargue el paciente y vuelva a aplicar sus cambios.', 'CONFLICT');
      throw e;
    }
  }
  var rango = sh.getRange(f._fila, 1, 1, head.length);
  var actual = rango.getValues()[0];
  var detalle = {};
  claves.forEach(function (k) {
    if (k === 'expediente' || k === 'version' || k === 'creado') return;
    var i = head.indexOf(k);
    var nuevo = valorCelda_(cambios[k]);
    var antes = celda_(actual[i], k);
    if (String(antes) === String(nuevo)) return;
    actual[i] = nuevo;
    detalle[k] = [String(antes).slice(0, 80), String(nuevo).slice(0, 80)];
  });
  if (!Object.keys(detalle).length) return { paciente: limpiarRegistro_(f), sinCambios: true };
  var v = Number(f.version || 0) + 1;
  actual[head.indexOf('version')] = v;
  actual[head.indexOf('actualizado')] = ahora_();
  actual[head.indexOf('actualizado_por')] = u.usuario;
  rango.setValues([actual]);
  auditar_(u, accion || 'editar_paciente', f.expediente, detalle);
  var out = {};
  head.forEach(function (k, i) { if (k) out[k] = celda_(actual[i], k); });
  return { paciente: out, cambios: Object.keys(detalle).length };
}

function guardarPaciente_(p, u) {
  if (!p.expediente) throw err_('Falta el expediente.', 'BAD');
  var cambios = p.cambios || {};
  if (cambios.expediente !== undefined && normExp_(cambios.expediente) !== normExp_(p.expediente)) {
    throw err_('El número de expediente no se puede modificar (identifica los documentos). Cree un registro nuevo si fue un error.', 'BAD');
  }
  return conLock_(function () {
    return escribirPaciente_(p.expediente, cambios, u, p.accion || 'editar_paciente', { versionBase: p.version, originales: p.originales });
  });
}

function eliminarPaciente_(p, u) {
  return conLock_(function () {
    var t = tablaPacientes_();
    var f = buscarPaciente_(t, p.expediente);
    if (!f) throw err_('No existe el expediente ' + p.expediente, 'NOT_FOUND');
    hoja_(APP.HOJAS.PAP).appendRow([ahora_(), u.usuario, f.expediente, JSON.stringify(limpiarRegistro_(f))]);
    hoja_(APP.HOJAS.PAC).deleteRow(f._fila);
    auditar_(u, 'eliminar_paciente', f.expediente, 'Copia en hoja PAPELERA; documentos conservados en Drive');
    return { ok: true };
  });
}
