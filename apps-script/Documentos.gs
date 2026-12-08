/* =====================================================================
 * Documentos.gs — repositorio de reportes en Google Drive
 *   Carpeta raíz  >  "<expediente> - <nombre>"  >  archivos
 *   Hoja DOCUMENTOS: índice de todos los archivos (subidos, migrados o
 *   indexados). El paciente guarda en doc_<sección> el id del reporte
 *   vinculado a cada sección.
 * ===================================================================== */

var MIME_PERMITIDOS = {
  'application/pdf': 1,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 1,
  'application/msword': 1,
  'image/jpeg': 1, 'image/png': 1, 'image/heic': 1,
  'application/vnd.google-apps.document': 1
};

function documentosDe_(expediente) {
  var e = normExp_(expediente);
  return leerTabla_(hoja_(APP.HOJAS.DOC)).filas
    .filter(function (d) { return normExp_(d.expediente) === e && String(d.activo).toUpperCase() !== 'NO'; })
    .map(function (d) { return { id: d.id, seccion: d.seccion, nombre: d.nombre, mime: d.mime, tamano: d.tamano, subido: d.subido, usuario: d.usuario, origen: d.origen }; })
    .sort(function (a, b) { return String(b.subido).localeCompare(String(a.subido)); });
}

function listDocumentos_(p) {
  return { documentos: documentosDe_(p.expediente) };
}

function carpetaPaciente_(expediente) {
  var t = tablaPacientes_();
  var f = buscarPaciente_(t, expediente);
  if (!f) throw err_('No existe el expediente ' + expediente, 'NOT_FOUND');
  if (f.carpeta_id) {
    try { var c = DriveApp.getFolderById(f.carpeta_id); if (!c.isTrashed()) return c; } catch (e) { /* se recrea */ }
  }
  var raiz = DriveApp.getFolderById(prop_('ROOT_FOLDER_ID'));
  var nombre = f.expediente + ' - ' + String(f.nombre || '').trim();
  var it = raiz.getFoldersByName(nombre);
  var carpeta = it.hasNext() ? it.next() : raiz.createFolder(nombre);
  escribirPaciente_(f.expediente, { carpeta_id: carpeta.getId() }, { usuario: 'sistema' }, 'crear_carpeta');
  return carpeta;
}

function registrarDocumento_(datos) {
  var id = 'D' + Utilities.formatDate(new Date(), tz_(), 'yyMMddHHmmss') + Math.floor(Math.random() * 900 + 100);
  var row = COLS_DOC.map(function (k) {
    if (k === 'id') return id;
    if (k === 'activo') return 'SI';
    if (k === 'subido') return datos.subido || ahora_();
    return datos[k] == null ? '' : datos[k];
  });
  hoja_(APP.HOJAS.DOC).appendRow(row);
  return id;
}

function buscarDocumento_(docId) {
  var filas = leerTabla_(hoja_(APP.HOJAS.DOC)).filas;
  for (var i = 0; i < filas.length; i++) if (String(filas[i].id) === String(docId)) return filas[i];
  throw err_('Documento no encontrado.', 'NOT_FOUND');
}

function subirDocumento_(p, u) {
  if (!p.expediente || !p.base64 || !p.nombre) throw err_('Faltan datos del archivo.', 'BAD');
  var mime = String(p.mime || '');
  if (!MIME_PERMITIDOS[mime]) throw err_('Tipo de archivo no permitido (' + (mime || 'desconocido') + '). Suba PDF, Word o imagen.', 'BAD');
  var bytes = Utilities.base64Decode(p.base64);
  if (bytes.length > APP.MAX_ARCHIVO_MB * 1024 * 1024) throw err_('El archivo supera ' + APP.MAX_ARCHIVO_MB + ' MB.', 'BAD');
  return conLock_(function () {
    var carpeta = carpetaPaciente_(p.expediente);
    var limpio = String(p.nombre).replace(/[\\\/:*?"<>|#]/g, ' ').replace(/\s+/g, ' ').trim();
    var nombre = normExp_(p.expediente) + '_' + (p.seccion || 'doc') + '_' + Utilities.formatDate(new Date(), tz_(), 'yyyyMMdd-HHmm') + '_' + limpio;
    var file = carpeta.createFile(Utilities.newBlob(bytes, mime, nombre));
    var docId = registrarDocumento_({ expediente: p.expediente, seccion: p.seccion || '', nombre: limpio, mime: mime, tamano: bytes.length, file_id: file.getId(), usuario: u.usuario, origen: 'subido' });
    var res = { documento: { id: docId, nombre: limpio, mime: mime, seccion: p.seccion || '', tamano: bytes.length, subido: ahora_(), usuario: u.usuario } };
    if (p.seccion) {
      var cambios = {}; cambios['doc_' + p.seccion] = docId;
      res.paciente = escribirPaciente_(p.expediente, cambios, u, 'subir_documento').paciente;
    }
    auditar_(u, 'subir_documento', p.expediente, { seccion: p.seccion, nombre: limpio, docId: docId });
    return res;
  });
}

function vincularDocumento_(p, u) {
  if (!p.expediente || !p.seccion) throw err_('Faltan datos.', 'BAD');
  if (p.docId) {
    var d = buscarDocumento_(p.docId);
    if (normExp_(d.expediente) !== normExp_(p.expediente)) throw err_('El documento pertenece a otro paciente.', 'BAD');
  }
  return conLock_(function () {
    var cambios = {}; cambios['doc_' + p.seccion] = p.docId || '';
    return escribirPaciente_(p.expediente, cambios, u, p.docId ? 'vincular_documento' : 'desvincular_documento');
  });
}

function obtenerDocumento_(p) {
  var d = buscarDocumento_(p.docId);
  var file = DriveApp.getFileById(d.file_id);
  var blob, mime = file.getMimeType();
  if (mime === 'application/vnd.google-apps.document') { blob = file.getAs('application/pdf'); mime = 'application/pdf'; }
  else blob = file.getBlob();
  var bytes = blob.getBytes();
  if (bytes.length > 30 * 1024 * 1024) throw err_('El archivo es demasiado grande para abrirlo desde la aplicación. Ábralo en Drive.', 'BAD');
  return { id: d.id, nombre: d.nombre, mime: mime, base64: Utilities.base64Encode(bytes), expediente: d.expediente, seccion: d.seccion };
}

/**
 * OCR para PDF escaneados o fotografías (requiere el servicio avanzado
 * "Drive API" activado en el editor: Servicios > Drive API > v3).
 */
function ocrDocumento_(p) {
  if (typeof Drive === 'undefined') {
    throw err_('Para leer documentos escaneados active el servicio avanzado "Drive API" (Editor de Apps Script > Servicios > + > Drive API) y vuelva a implementar.', 'NO_OCR');
  }
  var d = buscarDocumento_(p.docId);
  var file = DriveApp.getFileById(d.file_id);
  var mime = file.getMimeType();
  if (mime === 'application/vnd.google-apps.document') return { texto: DocumentApp.openById(file.getId()).getBody().getText() };
  if (!/pdf|image/.test(mime)) throw err_('El OCR solo aplica a PDF o imágenes.', 'BAD');
  var tmp = Drive.Files.create({ name: 'ocr_tmp_' + d.id, mimeType: 'application/vnd.google-apps.document' }, file.getBlob(), { ocrLanguage: 'es', fields: 'id' });
  try {
    return { texto: DocumentApp.openById(tmp.id).getBody().getText() };
  } finally {
    try { DriveApp.getFileById(tmp.id).setTrashed(true); } catch (e) {}
  }
}

function registrarAutocompletado_(p, u) {
  auditar_(u, 'autocompletar', p.expediente, { seccion: p.seccion, docId: p.docId, campos: (p.campos || []).slice(0, 60) });
  return { ok: true };
}
