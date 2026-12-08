/* =====================================================================
 * Setup.gs — instalación inicial. Ejecutar UNA vez desde el editor:
 *   seleccione la función  setup  y pulse  ▶ Ejecutar.
 * Crea (o reutiliza) la hoja de cálculo, las carpetas del repositorio y
 * el usuario "admin" con una contraseña temporal que aparece en el
 * Registro de ejecución. Es seguro volver a ejecutarla.
 * ===================================================================== */

function setup() {
  var props = PropertiesService.getScriptProperties();
  var ss = null;
  if (props.getProperty('SS_ID')) { try { ss = SpreadsheetApp.openById(props.getProperty('SS_ID')); } catch (e) { ss = null; } }
  if (!ss) { try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; } }
  if (!ss) ss = SpreadsheetApp.create('Registro TAVI – Base de datos');
  props.setProperty('SS_ID', ss.getId());
  _ss = ss;

  crearHoja_(ss, APP.HOJAS.PAC, COLS_BASE, true);
  crearHoja_(ss, APP.HOJAS.DOC, COLS_DOC);
  crearHoja_(ss, APP.HOJAS.USR, COLS_USR);
  crearHoja_(ss, APP.HOJAS.AUD, COLS_AUD);
  crearHoja_(ss, APP.HOJAS.PAP, ['fecha', 'usuario', 'expediente', 'registro_json']);
  ['Hoja 1', 'Sheet1', 'Hoja1'].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
  // Aviso a quien intente editar a mano
  [APP.HOJAS.PAC, APP.HOJAS.DOC, APP.HOJAS.USR, APP.HOJAS.AUD].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (!sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
      sh.protect().setDescription('Editar desde la aplicación Registro TAVI').setWarningOnly(true);
    }
  });
  // Formato de texto en USUARIOS/DOCUMENTOS para evitar conversiones automáticas
  ss.getSheetByName(APP.HOJAS.DOC).getRange('A2:K').setNumberFormat('@');
  ss.getSheetByName(APP.HOJAS.USR).getRange('A2:I').setNumberFormat('@');
  ss.getSheetByName(APP.HOJAS.PAC).getRange('A3:B').setNumberFormat('@');

  // Carpetas
  var root = carpeta_(props, 'ROOT_FOLDER_ID', 'Registro TAVI – Repositorio de reportes', null);
  carpeta_(props, 'BACKUP_FOLDER_ID', 'Respaldos', root);
  try { DriveApp.getFileById(ss.getId()).moveTo(root); } catch (e) { /* hoja vinculada: se queda donde está */ }

  // Usuario administrador inicial
  var shU = ss.getSheetByName(APP.HOJAS.USR);
  var msg = '';
  if (shU.getLastRow() < 2) {
    var temp = passwordTemporal_();
    var salt = Utilities.getUuid();
    shU.appendRow(['admin', 'Administrador', 'admin', salt, hashPassword_(salt, temp), 'SI', 'SI', ahora_(), '']);
    msg = '\n\nUsuario: admin\nContraseña temporal: ' + temp + '\n(Se pedirá cambiarla en el primer ingreso.)';
  }
  var resumen = 'Registro TAVI configurado.\nHoja de cálculo: ' + ss.getUrl() + '\nCarpeta del repositorio: ' + root.getUrl() + msg +
    '\n\nSiguiente paso: Implementar > Nueva implementación > Aplicación web (Ejecutar como: Yo; Acceso: Cualquier usuario) y copie la URL /exec en js/config.js.';
  Logger.log(resumen);
  return resumen;
}

function crearHoja_(ss, nombre, claves, conEtiquetas) {
  var sh = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, claves.length).setValues([claves]).setFontWeight('bold');
    if (conEtiquetas) sh.getRange(2, 1, 1, claves.length).setValues([claves]);
    sh.setFrozenRows(conEtiquetas ? 2 : 1);
  }
  return sh;
}

function carpeta_(props, clave, nombre, padre) {
  var id = props.getProperty(clave);
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var c = padre ? padre.createFolder(nombre) : DriveApp.createFolder(nombre);
  props.setProperty(clave, c.getId());
  return c;
}

/**
 * Emergencia: si se perdió la contraseña del administrador, ejecute esta
 * función desde el editor. Genera una contraseña temporal para "admin".
 */
function restablecerAdmin() {
  var r = buscarUsuario_('admin');
  var temp = passwordTemporal_();
  var salt = Utilities.getUuid();
  if (r) escribirUsuario_(r.fila, r.claves, { salt: salt, hash: hashPassword_(salt, temp), debe_cambiar: 'SI', activo: 'SI', rol: 'admin' });
  else hoja_(APP.HOJAS.USR).appendRow(['admin', 'Administrador', 'admin', salt, hashPassword_(salt, temp), 'SI', 'SI', ahora_(), '']);
  CacheService.getScriptCache().remove('F_admin');
  Logger.log('Usuario: admin  ·  Contraseña temporal: ' + temp);
}
