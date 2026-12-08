/* =====================================================================
 * Migracion.gs — importa el Excel/Sheets anterior (PROTOCOLO + PREPARACION)
 *   · Normaliza valores (63%% -> 63, 0.73 -> 73 %, '54mmhg' -> 54, fechas)
 *   · No sobrescribe datos existentes: solo llena campos vacíos
 *   · Busca en Drive los reportes nombrados en PREPARACION y los vincula
 *   · Indexa las carpetas de estudios enlazadas en la columna ESTUDIOS
 * Se puede ejecutar varias veces sin duplicar pacientes.
 * ===================================================================== */

function idDeUrl_(s) {
  var m = String(s || '').match(/[-\w]{25,}/);
  return m ? m[0] : null;
}

function normMig_(v, c) {
  if (v === null || v === undefined || v === '') return '';
  var t = c.t;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '';
    return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  }
  var s = String(v).trim();
  if (!s || /^#(VALUE|REF|N\/A|NAME|DIV|NUM|ERROR)/i.test(s)) return '';
  if (t === 'num') {
    var n = typeof v === 'number' ? v : null;
    if (n === null) {
      var m = s.replace(',', '.').match(/-?\d+(?:\.\d+)?/);
      if (!m) return s;               // se conserva el texto original
      n = parseFloat(m[0]);
    }
    if (c.pct && Math.abs(n) <= 1.5 && n !== 0) n = Math.round(n * 10000) / 100;
    if (/_gb$/.test(c.k) && n > 0 && n < 200) n = Math.round(n * 1000);       // 8.37 (x10³) -> 8370
    if (/_plaq$/.test(c.k) && n > 0 && n < 2000) n = Math.round(n * 1000);    // 245 (x10³) -> 245000
    return n;
  }
  if (t === 'date') {
    var d = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    return d ? d[3] + '-' + ('0' + d[2]).slice(-2) + '-' + ('0' + d[1]).slice(-2) : '';
  }
  if (c.k === 'estado') return /REALIZAD/i.test(s) ? 'REALIZADO' : s.toUpperCase();
  if (c.k === 'sexo') return /^F/i.test(s) ? 'F' : /^M/i.test(s) ? 'M' : s;
  if (t === 'sino') return s.toUpperCase();
  return s;
}

// "DORIS CECILIA DIAZ medtronic" -> nombre + válvula prevista
function limpiarNombre_(s) {
  var t = String(s || '').replace(/\s+/g, ' ').trim();
  var m = t.match(/\s+(meril|medtronic|edwards|boston|abbott|myval|evolut|sapien)\s*$/i);
  return { nombre: (m ? t.slice(0, m.index) : t).toUpperCase(), valvula: m ? m[1].toUpperCase() : '' };
}

function adivinarSeccion_(nombre) {
  var n = String(nombre).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/HOJA.*SESION|SESION MEDICO/.test(n)) return 'sesion';
  if (/\bEKG\b|\bECG\b|ELECTRO/.test(n)) return 'ekg_pre';
  if (/EXAMEN|LABORATORIO|\bLAB\b/.test(n)) return 'lab_pre';
  if (/ANGIO|\bTAC\b|TAVI HES|TOMOGRAF/.test(n)) return 'tac_pre';
  if (/\bECO|ECOCARDIO|^\d{3,6}-\d{2}_.+_\d{8}_\d{10,}/.test(n)) return 'eco_pre';
  return '';
}

function buscarArchivoPorNombre_(nombre) {
  if (!nombre || /^(NO TIENE|DICOM|ECO2D|TAC|EXAMENES)$/i.test(String(nombre).trim())) return null;
  var it = DriveApp.getFilesByName(String(nombre).trim());
  var mejor = null;
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed() || !MIME_PERMITIDOS[f.getMimeType()]) continue;
    if (!mejor || f.getLastUpdated() > mejor.getLastUpdated()) mejor = f;
  }
  return mejor;
}

function migrar_(p, u) {
  var id = idDeUrl_(p.url);
  if (!id) throw err_('Pegue el enlace de la hoja de cálculo anterior (Google Sheets).', 'BAD');
  var viejo;
  try { viejo = SpreadsheetApp.openById(id); } catch (e) { throw err_('No se pudo abrir la hoja anterior. Si es un .xlsx, ábralo en Google Sheets y "Guardar como Hojas de cálculo de Google".', 'BAD'); }
  var mapeo = (p.mapeo || []).filter(function (c) { return claveValida_(c.k); });
  var buscarArchivos = p.buscarArchivos !== false;
  var rep = { creados: 0, completados: 0, omitidos: [], docsVinculados: 0, docsIndexados: 0, docsNoEncontrados: [], avisos: [] };
  var t0 = Date.now();

  return conLock_(function () {
    asegurarColumnas_(mapeo.map(function (c) { return c.k; }).concat(['contacto', 'diagnostico', 'prep_comentarios', 'prep_entrevista', 'prep_valvula', 'estudios_url',
      'doc_ekg_pre', 'doc_eco_pre', 'doc_tac_pre', 'doc_lab_pre', 'doc_sesion', 'version', 'creado', 'actualizado', 'actualizado_por']));
    var registros = {};   // expediente normalizado -> datos importados
    var orden = [];

    // ------------------------- PROTOCOLO -------------------------
    var shP = viejo.getSheetByName(p.hojaProtocolo || 'PROTOCOLO');
    if (shP) {
      var vals = shP.getDataRange().getValues();
      var head = vals[0].map(function (h) { return String(h); });
      var idxExp = head.indexOf('EXPEDIENTE'), idxNom = head.indexOf('PACIENTE');
      for (var i = 1; i < vals.length; i++) {
        var row = vals[i];
        var exp = String(row[idxExp] || '').trim(), nom = String(row[idxNom] || '').trim();
        if (!exp || !/\d/.test(exp)) continue;
        if (!nom) { rep.omitidos.push('PROTOCOLO fila ' + (i + 1) + ': expediente ' + exp + ' sin nombre'); continue; }
        var d = { expediente: exp, nombre: limpiarNombre_(nom).nombre };
        mapeo.forEach(function (c) {
          if (!c.old) return;
          var j = head.indexOf(c.old);
          if (j < 0) return;
          var v = normMig_(row[j], c);
          if (v !== '') d[c.k] = v;
        });
        if (!d.estado) d.estado = d.fecha_tavi ? 'REALIZADO' : 'EN PREPARACIÓN';
        var k = normExp_(exp);
        if (!registros[k]) { registros[k] = d; orden.push(k); } else Object.keys(d).forEach(function (x) { if (registros[k][x] === undefined) registros[k][x] = d[x]; });
      }
    } else rep.avisos.push('No se encontró la hoja PROTOCOLO.');

    // ------------------------ PREPARACION ------------------------
    var docsPorExp = {};
    var shR = viejo.getSheetByName(p.hojaPreparacion || 'PREPARACION');
    if (shR) {
      var v2 = shR.getDataRange().getValues();
      var h2 = v2[0].map(function (h) { return String(h).trim().toUpperCase(); });
      var col = function (n) { return h2.indexOf(n); };
      var cExp = col('EXPEDIENTE'), cNom = col('PACIENTE'), cTel = col('TELEFONO'), cDx = col('DIAGNOSTICO'), cEnt = col('ENTREVISTA'), cCom = col('COMENTARIOS/OBSERVACIONES');
      var cDocs = { ekg_pre: col('EKG'), eco_pre: col('REPORT ECO2D'), tac_pre: col('REPORT ANGIOTAC'), lab_pre: col('EXAMENES'), sesion: col('HOJA. DE SESION') };
      var prov = 0;
      for (var r = 1; r < v2.length; r++) {
        var nomR = String(v2[r][cNom] || '').trim();
        if (!nomR) continue;
        var expR = String(v2[r][cExp] || '').trim();
        if (!expR || !/\d/.test(expR)) {
          prov++;
          var provisional = 'PROV-' + ('00' + prov).slice(-3);
          rep.avisos.push('"' + nomR + '" no tenía expediente' + (expR ? ' válido (' + expR + ')' : '') + ': se registró como ' + provisional + '. Corríjalo en Administración > Cambiar expediente.');
          expR = provisional;
        }
        var kR = normExp_(expR);
        var ln = limpiarNombre_(nomR);
        var dR = registros[kR] || { expediente: expR, nombre: ln.nombre, estado: 'EN PREPARACIÓN' };
        if (ln.valvula && !dR.prep_valvula) dR.prep_valvula = ln.valvula;
        if (cTel >= 0 && v2[r][cTel] && !dR.contacto) dR.contacto = String(v2[r][cTel]).trim();
        if (cDx >= 0 && v2[r][cDx] && !dR.diagnostico) dR.diagnostico = String(v2[r][cDx]).trim();
        if (cCom >= 0 && v2[r][cCom]) dR.prep_comentarios = String(v2[r][cCom]).trim();
        if (cEnt >= 0 && v2[r][cEnt]) dR.prep_entrevista = normMig_(v2[r][cEnt], { t: 'date' }) || '';
        if (!registros[kR]) { registros[kR] = dR; orden.push(kR); }
        docsPorExp[kR] = {};
        Object.keys(cDocs).forEach(function (sec) { if (cDocs[sec] >= 0 && v2[r][cDocs[sec]]) docsPorExp[kR][sec] = String(v2[r][cDocs[sec]]).trim(); });
      }
    } else rep.avisos.push('No se encontró la hoja PREPARACION.');

    // ----------------------- Escritura -------------------------
    var sh = hoja_(APP.HOJAS.PAC);
    var actual = tablaPacientes_();
    var headN = actual.claves;
    var nuevas = [];
    var ahora = ahora_();
    orden.forEach(function (k) {
      var d = registros[k];
      var existente = buscarPaciente_(actual, d.expediente);
      if (existente) {
        var faltan = {};
        Object.keys(d).forEach(function (c) { if (c !== 'expediente' && (existente[c] === '' || existente[c] === undefined)) faltan[c] = d[c]; });
        if (Object.keys(faltan).length) { escribirPaciente_(existente.expediente, faltan, u, 'migracion'); rep.completados++; }
      } else {
        d.version = 1; d.creado = ahora; d.actualizado = ahora; d.actualizado_por = u.usuario;
        nuevas.push(headN.map(function (c) { return d.hasOwnProperty(c) ? d[c] : ''; }));
        rep.creados++;
      }
    });
    if (nuevas.length) sh.getRange(Math.max(sh.getLastRow() + 1, APP.FILA_DATOS), 1, nuevas.length, headN.length).setValues(nuevas);

    // ----------------- Documentos (búsqueda en Drive) -----------------
    if (buscarArchivos) {
      var tabla = tablaPacientes_();
      var yaIndexados = {};
      leerTabla_(hoja_(APP.HOJAS.DOC)).filas.forEach(function (x) { yaIndexados[x.file_id] = x.id; });
      Object.keys(docsPorExp).forEach(function (k) {
        if (Date.now() - t0 > 300000) { rep.avisos.push('Se alcanzó el tiempo máximo; vuelva a ejecutar la migración para continuar con los documentos.'); return; }
        var pac = buscarPaciente_(tabla, registros[k].expediente);
        if (!pac) return;
        var cambios = {};
        Object.keys(docsPorExp[k]).forEach(function (sec) {
          if (pac['doc_' + sec]) return;
          var nombre = docsPorExp[k][sec];
          var f = buscarArchivoPorNombre_(nombre);
          if (!f) { if (!/^(NO TIENE|DICOM|EXAMENES|TAC|ECO2D)$/i.test(nombre)) rep.docsNoEncontrados.push(pac.expediente + ' · ' + sec + ' · ' + nombre); return; }
          var docId = yaIndexados[f.getId()] || registrarDocumento_({ expediente: pac.expediente, seccion: sec, nombre: f.getName(), mime: f.getMimeType(), tamano: f.getSize(), file_id: f.getId(), usuario: u.usuario, origen: 'migrado' });
          yaIndexados[f.getId()] = docId;
          cambios['doc_' + sec] = docId;
          rep.docsVinculados++;
        });
        if (Object.keys(cambios).length) escribirPaciente_(pac.expediente, cambios, u, 'migracion_documentos');
      });
      // Carpetas de estudios (columna ESTUDIOS)
      tabla = tablaPacientes_();
      tabla.filas.forEach(function (pac) {
        if (Date.now() - t0 > 300000) return;
        var fid = idDeUrl_(pac.estudios_url);
        if (!fid || !/folders/.test(String(pac.estudios_url))) return;
        try { rep.docsIndexados += indexarCarpetaInterno_(pac, fid, u, yaIndexados); }
        catch (e) { rep.avisos.push(pac.expediente + ': no se pudo leer la carpeta de estudios (' + e.message + ')'); }
      });
    }
    auditar_(u, 'migracion', '', { creados: rep.creados, completados: rep.completados, docs: rep.docsVinculados + rep.docsIndexados });
    return rep;
  });
}

// Registra en el repositorio los PDF/Word de una carpeta existente (sin copiarlos)
function indexarCarpetaInterno_(pac, folderId, u, yaIndexados) {
  var carpeta = DriveApp.getFolderById(folderId);
  var n = 0, cambios = {};
  var procesar = function (c, nivel) {
    var it = c.getFiles();
    while (it.hasNext()) {
      var f = it.next();
      if (f.isTrashed() || !MIME_PERMITIDOS[f.getMimeType()] || yaIndexados[f.getId()]) continue;
      var sec = adivinarSeccion_(f.getName());
      var docId = registrarDocumento_({ expediente: pac.expediente, seccion: sec, nombre: f.getName(), mime: f.getMimeType(), tamano: f.getSize(), file_id: f.getId(), usuario: u.usuario, origen: 'indexado' });
      yaIndexados[f.getId()] = docId;
      if (sec && !pac['doc_' + sec] && !cambios['doc_' + sec]) cambios['doc_' + sec] = docId;
      n++;
    }
    if (nivel < 1) { var sub = c.getFolders(); while (sub.hasNext()) procesar(sub.next(), nivel + 1); }
  };
  procesar(carpeta, 0);
  if (Object.keys(cambios).length) escribirPaciente_(pac.expediente, cambios, u, 'indexar_carpeta');
  return n;
}

function indexarCarpeta_(p, u) {
  var fid = idDeUrl_(p.url);
  if (!fid) throw err_('Pegue el enlace de una carpeta de Drive.', 'BAD');
  return conLock_(function () {
    var pac = buscarPaciente_(tablaPacientes_(), p.expediente);
    if (!pac) throw err_('No existe el expediente ' + p.expediente, 'NOT_FOUND');
    var ya = {};
    leerTabla_(hoja_(APP.HOJAS.DOC)).filas.forEach(function (x) { ya[x.file_id] = x.id; });
    var n = indexarCarpetaInterno_(pac, fid, u, ya);
    auditar_(u, 'indexar_carpeta', pac.expediente, { archivos: n });
    return { indexados: n };
  });
}
