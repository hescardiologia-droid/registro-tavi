/* =====================================================================
 * Registro TAVI · Backend (Google Apps Script)
 * 00_Config.gs — configuración, enrutador doPost/doGet y utilidades
 * ---------------------------------------------------------------------
 * Despliegue: Implementar > Nueva implementación > Aplicación web
 *   Ejecutar como: Yo (propietario)   ·   Quién tiene acceso: Cualquier usuario
 * La seguridad la da el inicio de sesión propio (usuario + contraseña +
 * token de sesión). Ningún dato de pacientes vive en GitHub.
 * ===================================================================== */

var APP = {
  NOMBRE: 'Registro TAVI',
  VERSION: '1.0.0',
  HOJAS: { PAC: 'PACIENTES', DOC: 'DOCUMENTOS', USR: 'USUARIOS', AUD: 'AUDITORIA', PAP: 'PAPELERA' },
  FILA_DATOS: 3,                // fila 1 = claves, fila 2 = etiquetas, datos desde la 3
  SESION_SEG: 21600,            // 6 h (máximo de CacheService)
  INTENTOS_MAX: 5,              // bloqueo tras 5 intentos fallidos…
  BLOQUEO_SEG: 900,             // …durante 15 minutos
  MAX_ARCHIVO_MB: 20,
  ROLES: ['admin', 'editor', 'lector']
};

var COLS_DOC = ['id', 'expediente', 'seccion', 'nombre', 'mime', 'tamano', 'file_id', 'subido', 'usuario', 'origen', 'activo'];
var COLS_USR = ['usuario', 'nombre', 'rol', 'salt', 'hash', 'activo', 'debe_cambiar', 'creado', 'ultimo_acceso'];
var COLS_AUD = ['fecha', 'usuario', 'accion', 'expediente', 'detalle'];
var COLS_BASE = ['expediente', 'nombre', 'estado', 'version', 'carpeta_id', 'creado', 'actualizado', 'actualizado_por'];

// ---------------------------------------------------------------------
// Enrutador
// ---------------------------------------------------------------------
var ACCIONES = {
  // sin sesión
  ping:               { fn: function (p) { return accionPing_(p); }, publica: true },
  login:              { fn: function (p) { return login_(p); }, publica: true },
  // cualquier usuario con sesión
  logout:             { fn: function (p, u) { return logout_(p, u); } },
  cambiarPassword:    { fn: function (p, u) { return cambiarPassword_(p, u); } },
  listPacientes:      { fn: function (p, u) { return listPacientes_(p, u); } },
  getPaciente:        { fn: function (p, u) { return getPaciente_(p, u); } },
  listDocumentos:     { fn: function (p, u) { return listDocumentos_(p, u); } },
  obtenerDocumento:   { fn: function (p, u) { return obtenerDocumento_(p, u); } },
  // editor o admin
  crearPaciente:      { fn: function (p, u) { return crearPaciente_(p, u); }, rol: 'editor' },
  guardarPaciente:    { fn: function (p, u) { return guardarPaciente_(p, u); }, rol: 'editor' },
  subirDocumento:     { fn: function (p, u) { return subirDocumento_(p, u); }, rol: 'editor' },
  vincularDocumento:  { fn: function (p, u) { return vincularDocumento_(p, u); }, rol: 'editor' },
  ocrDocumento:       { fn: function (p, u) { return ocrDocumento_(p, u); }, rol: 'editor' },
  registrarAutocompletado: { fn: function (p, u) { return registrarAutocompletado_(p, u); }, rol: 'editor' },
  // solo admin
  eliminarPaciente:   { fn: function (p, u) { return eliminarPaciente_(p, u); }, rol: 'admin' },
  listUsuarios:       { fn: function (p, u) { return listUsuarios_(p, u); }, rol: 'admin' },
  guardarUsuario:     { fn: function (p, u) { return guardarUsuario_(p, u); }, rol: 'admin' },
  resetPassword:      { fn: function (p, u) { return resetPassword_(p, u); }, rol: 'admin' },
  auditoria:          { fn: function (p, u) { return auditoria_(p, u); }, rol: 'admin' },
  sincronizarColumnas:{ fn: function (p, u) { return sincronizarColumnas_(p, u); }, rol: 'admin' },
  infoSistema:        { fn: function (p, u) { return infoSistema_(p, u); }, rol: 'admin' },
  respaldoAhora:      { fn: function (p, u) { return respaldoAhora_(p, u); }, rol: 'admin' },
  instalarRespaldo:   { fn: function (p, u) { return instalarRespaldoSemanal_(p, u); }, rol: 'admin' },
  migrar:             { fn: function (p, u) { return migrar_(p, u); }, rol: 'admin' },
  indexarCarpeta:     { fn: function (p, u) { return indexarCarpeta_(p, u); }, rol: 'admin' },
  cambiarExpediente:  { fn: function (p, u) { return cambiarExpediente_(p, u); }, rol: 'admin' }
};

function doPost(e) {
  var t0 = Date.now();
  var p = {};
  try {
    p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var acc = ACCIONES[p.action];
    if (!acc) throw err_('Acción desconocida: ' + p.action, 'BAD_ACTION');
    var u = null;
    if (!acc.publica) {
      u = validarSesion_(p.token);
      if (acc.rol && !tieneRol_(u, acc.rol)) throw err_('No tiene permisos para esta acción.', 'FORBIDDEN');
      if (u.debe_cambiar && p.action !== 'cambiarPassword' && p.action !== 'logout') throw err_('Debe cambiar su contraseña antes de continuar.', 'MUST_CHANGE');
    }
    var data = acc.fn(p, u);
    return json_({ ok: true, data: data, ms: Date.now() - t0 });
  } catch (ex) {
    var code = ex && ex.code ? ex.code : 'ERROR';
    if (code === 'ERROR') console.error(ex && ex.stack ? ex.stack : ex);
    return json_({ ok: false, error: String(ex && ex.message ? ex.message : ex), code: code });
  }
}

function doGet() {
  return json_({ ok: true, app: APP.NOMBRE, version: APP.VERSION, info: 'Use POST con {action: ...}' });
}

function accionPing_() {
  var props = PropertiesService.getScriptProperties();
  return { app: APP.NOMBRE, version: APP.VERSION, configurado: !!props.getProperty('SS_ID') };
}

// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function err_(msg, code) { var e = new Error(msg); e.code = code || 'ERROR'; return e; }

function tz_() { return Session.getScriptTimeZone() || 'America/El_Salvador'; }
function ahora_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm:ss'); }

function prop_(k) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  if (!v) throw err_('El sistema no está configurado. Ejecute setup() en el editor de Apps Script.', 'NOT_CONFIGURED');
  return v;
}
var _ss = null;
function ss_() { if (!_ss) _ss = SpreadsheetApp.openById(prop_('SS_ID')); return _ss; }
function hoja_(nombre) {
  var sh = ss_().getSheetByName(nombre);
  if (!sh) throw err_('Falta la hoja ' + nombre + '. Ejecute setup().', 'NOT_CONFIGURED');
  return sh;
}

// Convierte un valor de celda a algo serializable (fechas -> aaaa-mm-dd)
function celda_(v, clave) {
  if (v instanceof Date) {
    if (clave === 'creado' || clave === 'actualizado' || clave === 'subido' || clave === 'fecha' || clave === 'ultimo_acceso') {
      return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd HH:mm:ss');
    }
    return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  }
  return v;
}

// Lee una hoja con encabezado de claves en la fila 1
function leerTabla_(sh, filaDatos) {
  filaDatos = filaDatos || 2;
  var vals = sh.getDataRange().getValues();
  var claves = (vals[0] || []).map(function (h) { return String(h).trim(); });
  var filas = [];
  for (var i = filaDatos - 1; i < vals.length; i++) {
    var o = { _fila: i + 1 };
    var vacia = true;
    for (var j = 0; j < claves.length; j++) {
      if (!claves[j]) continue;
      var v = celda_(vals[i][j], claves[j]);
      if (v !== '' && v !== null) vacia = false;
      o[claves[j]] = v;
    }
    if (!vacia) filas.push(o);
  }
  return { claves: claves, filas: filas };
}

function normExp_(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toUpperCase(); }

function auditar_(u, accion, expediente, detalle) {
  try {
    hoja_(APP.HOJAS.AUD).appendRow([ahora_(), u ? u.usuario : '-', accion, expediente || '', typeof detalle === 'string' ? detalle : JSON.stringify(detalle || '')]);
  } catch (e) { console.error('auditoría: ' + e); }
}

function conLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw err_('El sistema está ocupado, intente de nuevo en unos segundos.', 'BUSY');
  try { return fn(); } finally { lock.releaseLock(); }
}

// Clave de campo válida (evita columnas basura)
function claveValida_(k) { return /^[a-z][a-z0-9_]{1,40}$/.test(String(k)); }
