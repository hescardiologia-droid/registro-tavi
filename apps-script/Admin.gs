/* =====================================================================
 * Admin.gs — auditoría, columnas, información del sistema y respaldos
 * ===================================================================== */

function auditoria_(p) {
  var sh = hoja_(APP.HOJAS.AUD);
  var n = sh.getLastRow();
  if (n < 2) return { registros: [] };
  var lim = Math.min(Number(p.limite) || 300, 2000);
  var desde = Math.max(2, n - lim * 3 + 1);
  var vals = sh.getRange(desde, 1, n - desde + 1, COLS_AUD.length).getValues();
  var exp = p.expediente ? normExp_(p.expediente) : null;
  var out = [];
  for (var i = vals.length - 1; i >= 0 && out.length < lim; i--) {
    var r = vals[i];
    if (exp && normExp_(r[3]) !== exp) continue;
    out.push({ fecha: celda_(r[0], 'fecha'), usuario: r[1], accion: r[2], expediente: r[3], detalle: r[4] });
  }
  return { registros: out };
}

/**
 * Crea/ordena las columnas de PACIENTES a partir del esquema del front-end.
 * Nunca borra columnas: solo agrega las que falten y actualiza etiquetas
 * y formatos. Se puede ejecutar cuantas veces se quiera.
 */
function sincronizarColumnas_(p, u) {
  var cols = (p.columnas || []).filter(function (c) { return claveValida_(c.k); });
  if (!cols.length) throw err_('No se recibieron columnas.', 'BAD');
  return conLock_(function () {
    var etiquetas = {};
    cols.forEach(function (c) { etiquetas[c.k] = c.l; });
    var head = asegurarColumnas_(cols.map(function (c) { return c.k; }), etiquetas);
    var sh = hoja_(APP.HOJAS.PAC);
    // Etiquetas (fila 2)
    var fila2 = head.map(function (k) { return etiquetas[k] || k; });
    sh.getRange(2, 1, 1, head.length).setValues([fila2]);
    // Formatos por tipo (agrupados para hacer pocas llamadas)
    var tipo = {};
    cols.forEach(function (c) { tipo[c.k] = c.t; });
    var grupos = { '@': [], 'General': [], 'yyyy-mm-dd': [] };
    var maxR = Math.max(sh.getMaxRows(), 500);
    head.forEach(function (k, i) {
      var t = tipo[k] || 'text';
      var f = t === 'num' ? 'General' : t === 'date' ? 'yyyy-mm-dd' : '@';
      var col = columnaLetra_(i + 1);
      grupos[f].push(col + APP.FILA_DATOS + ':' + col + maxR);
    });
    Object.keys(grupos).forEach(function (f) { if (grupos[f].length) sh.getRangeList(grupos[f]).setNumberFormat(f); });
    sh.setFrozenRows(2);
    sh.setFrozenColumns(2);
    sh.getRange(1, 1, 1, head.length).setFontColor('#9aa4b2').setFontSize(8);
    sh.getRange(2, 1, 1, head.length).setFontWeight('bold').setBackground('#e8f0f7').setWrap(true).setVerticalAlignment('middle');
    auditar_(u, 'sincronizar_columnas', '', { total: head.length });
    return { columnas: head.length, agregadas: head.length - (p.antes || 0) };
  });
}

function columnaLetra_(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function infoSistema_() {
  var t = tablaPacientes_();
  var porEstado = {};
  t.filas.forEach(function (f) { var e = f.estado || '(sin estado)'; porEstado[e] = (porEstado[e] || 0) + 1; });
  var docs = leerTabla_(hoja_(APP.HOJAS.DOC)).filas.filter(function (d) { return String(d.activo).toUpperCase() !== 'NO'; });
  var bytes = docs.reduce(function (a, d) { return a + (Number(d.tamano) || 0); }, 0);
  var triggers = ScriptApp.getProjectTriggers().filter(function (tr) { return tr.getHandlerFunction() === 'respaldoProgramado'; });
  var props = PropertiesService.getScriptProperties();
  return {
    version: APP.VERSION,
    pacientes: t.filas.length,
    porEstado: porEstado,
    columnas: t.claves.filter(String).length,
    documentos: docs.length,
    mbDocumentos: Math.round(bytes / 1048576 * 10) / 10,
    usuarios: leerTabla_(hoja_(APP.HOJAS.USR)).filas.length,
    respaldoSemanal: triggers.length > 0,
    ultimoRespaldo: props.getProperty('ULTIMO_RESPALDO') || '',
    ocrDisponible: typeof Drive !== 'undefined',
    hojaUrl: ss_().getUrl(),
    carpetaUrl: DriveApp.getFolderById(prop_('ROOT_FOLDER_ID')).getUrl()
  };
}

// ----------------------------- Respaldos ------------------------------
function respaldoAhora_(p, u) {
  var r = crearRespaldo_();
  auditar_(u, 'respaldo', '', r.nombre);
  return r;
}

function crearRespaldo_() {
  var carpeta = DriveApp.getFolderById(prop_('BACKUP_FOLDER_ID'));
  var nombre = 'Respaldo Registro TAVI ' + Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HHmm');
  var copia = DriveApp.getFileById(prop_('SS_ID')).makeCopy(nombre, carpeta);
  // conservar solo los 8 más recientes
  var lista = [];
  var it = carpeta.getFiles();
  while (it.hasNext()) { var f = it.next(); lista.push(f); }
  lista.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  lista.slice(8).forEach(function (f) { f.setTrashed(true); });
  PropertiesService.getScriptProperties().setProperty('ULTIMO_RESPALDO', ahora_());
  return { nombre: nombre, url: copia.getUrl() };
}

// La llama el activador semanal
function respaldoProgramado() { crearRespaldo_(); }

function instalarRespaldoSemanal_(p, u) {
  var ya = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'respaldoProgramado'; });
  if (!ya) ScriptApp.newTrigger('respaldoProgramado').timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(5).create();
  if (u) auditar_(u, 'instalar_respaldo', '', '');
  return { instalado: true, yaExistia: ya };
}

// Cambiar un número de expediente mal escrito (actualiza documentos y carpeta)
function cambiarExpediente_(p, u) {
  var nuevo = String(p.nuevo || '').trim();
  if (!nuevo) throw err_('Indique el nuevo expediente.', 'BAD');
  return conLock_(function () {
    var t = tablaPacientes_();
    var f = buscarPaciente_(t, p.expediente);
    if (!f) throw err_('No existe el expediente ' + p.expediente, 'NOT_FOUND');
    if (buscarPaciente_(t, nuevo)) throw err_('Ya existe un paciente con el expediente ' + nuevo, 'DUPLICATE');
    var sh = hoja_(APP.HOJAS.PAC);
    sh.getRange(f._fila, t.claves.indexOf('expediente') + 1).setValue(nuevo);
    var shD = hoja_(APP.HOJAS.DOC);
    var td = leerTabla_(shD);
    var colE = td.claves.indexOf('expediente') + 1;
    td.filas.forEach(function (d) { if (normExp_(d.expediente) === normExp_(p.expediente)) shD.getRange(d._fila, colE).setValue(nuevo); });
    if (f.carpeta_id) { try { DriveApp.getFolderById(f.carpeta_id).setName(nuevo + ' - ' + f.nombre); } catch (e) {} }
    auditar_(u, 'cambiar_expediente', nuevo, { antes: f.expediente, despues: nuevo });
    return { expediente: nuevo };
  });
}
