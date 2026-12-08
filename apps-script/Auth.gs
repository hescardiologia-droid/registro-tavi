/* =====================================================================
 * Auth.gs — usuarios, contraseñas (hash con sal) y sesiones por token
 * ===================================================================== */

function hashPassword_(salt, pwd) {
  var h = salt + '|' + pwd;
  for (var i = 0; i < 300; i++) {
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + '|' + salt, Utilities.Charset.UTF_8);
    h = bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
  }
  return h;
}

function passwordTemporal_() {
  var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  var s = '';
  for (var i = 0; i < 10; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
  return s;
}

function validarPolitica_(pwd) {
  if (!pwd || String(pwd).length < 8) throw err_('La contraseña debe tener al menos 8 caracteres.', 'WEAK');
  if (!/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) throw err_('La contraseña debe combinar letras y números.', 'WEAK');
}

function buscarUsuario_(usuario) {
  var t = leerTabla_(hoja_(APP.HOJAS.USR));
  var u = String(usuario || '').trim().toLowerCase();
  for (var i = 0; i < t.filas.length; i++) {
    if (String(t.filas[i].usuario).trim().toLowerCase() === u) return { fila: t.filas[i], claves: t.claves };
  }
  return null;
}

function escribirUsuario_(fila, claves, cambios) {
  var sh = hoja_(APP.HOJAS.USR);
  var row = claves.map(function (k) { return cambios.hasOwnProperty(k) ? cambios[k] : (fila[k] === undefined ? '' : fila[k]); });
  sh.getRange(fila._fila, 1, 1, row.length).setValues([row]);
}

function login_(p) {
  var usuario = String(p.usuario || '').trim().toLowerCase();
  if (!usuario || !p.password) throw err_('Ingrese usuario y contraseña.', 'AUTH');
  var cache = CacheService.getScriptCache();
  var kFail = 'F_' + usuario;
  var fallos = Number(cache.get(kFail) || 0);
  if (fallos >= APP.INTENTOS_MAX) throw err_('Demasiados intentos fallidos. Espere 15 minutos.', 'LOCKED');

  var r = buscarUsuario_(usuario);
  var ok = r && String(r.fila.activo).toUpperCase() !== 'NO' && r.fila.activo !== false &&
           hashPassword_(String(r.fila.salt), String(p.password)) === String(r.fila.hash);
  if (!ok) {
    cache.put(kFail, String(fallos + 1), APP.BLOQUEO_SEG);
    Utilities.sleep(400);
    throw err_('Usuario o contraseña incorrectos.', 'AUTH');
  }
  cache.remove(kFail);
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  var sesion = {
    usuario: String(r.fila.usuario).toLowerCase(),
    nombre: String(r.fila.nombre || r.fila.usuario),
    rol: String(r.fila.rol || 'lector'),
    debe_cambiar: String(r.fila.debe_cambiar).toUpperCase() === 'SI' || r.fila.debe_cambiar === true
  };
  cache.put('S_' + token, JSON.stringify(sesion), APP.SESION_SEG);
  escribirUsuario_(r.fila, r.claves, { ultimo_acceso: ahora_() });
  auditar_(sesion, 'login', '', '');
  var claves = [];
  try { claves = hoja_(APP.HOJAS.PAC).getRange(1, 1, 1, hoja_(APP.HOJAS.PAC).getLastColumn()).getValues()[0]; } catch (e) {}
  return { token: token, user: sesion, columnas: claves, version: APP.VERSION };
}

function validarSesion_(token) {
  if (!token) throw err_('Sesión no iniciada.', 'NO_SESSION');
  var cache = CacheService.getScriptCache();
  var s = cache.get('S_' + token);
  if (!s) throw err_('La sesión expiró. Inicie sesión de nuevo.', 'NO_SESSION');
  cache.put('S_' + token, s, APP.SESION_SEG); // renovación deslizante
  var u = JSON.parse(s);
  u.token = token;
  return u;
}

function tieneRol_(u, rol) {
  if (!u) return false;
  if (u.rol === 'admin') return true;
  if (rol === 'editor') return u.rol === 'editor';
  return rol === 'lector';
}

function logout_(p, u) {
  CacheService.getScriptCache().remove('S_' + u.token);
  return { ok: true };
}

function cambiarPassword_(p, u) {
  return conLock_(function () {
    var r = buscarUsuario_(u.usuario);
    if (!r) throw err_('Usuario no encontrado.', 'AUTH');
    if (hashPassword_(String(r.fila.salt), String(p.actual || '')) !== String(r.fila.hash)) throw err_('La contraseña actual no es correcta.', 'AUTH');
    validarPolitica_(p.nueva);
    if (p.nueva === p.actual) throw err_('La nueva contraseña debe ser distinta.', 'WEAK');
    var salt = Utilities.getUuid();
    escribirUsuario_(r.fila, r.claves, { salt: salt, hash: hashPassword_(salt, p.nueva), debe_cambiar: 'NO' });
    u.debe_cambiar = false;
    CacheService.getScriptCache().put('S_' + u.token, JSON.stringify({ usuario: u.usuario, nombre: u.nombre, rol: u.rol, debe_cambiar: false }), APP.SESION_SEG);
    auditar_(u, 'cambiar_password', '', '');
    return { ok: true };
  });
}

// ------------------------- Administración de usuarios -----------------
function listUsuarios_() {
  return leerTabla_(hoja_(APP.HOJAS.USR)).filas.map(function (f) {
    return { usuario: f.usuario, nombre: f.nombre, rol: f.rol, activo: String(f.activo).toUpperCase() !== 'NO', debe_cambiar: String(f.debe_cambiar).toUpperCase() === 'SI', ultimo_acceso: f.ultimo_acceso, creado: f.creado };
  });
}

function guardarUsuario_(p, u) {
  return conLock_(function () {
    var usuario = String(p.usuario || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw err_('Usuario inválido (3–30 caracteres: letras, números, punto, guion).', 'BAD');
    var rol = APP.ROLES.indexOf(p.rol) >= 0 ? p.rol : 'lector';
    var r = buscarUsuario_(usuario);
    if (r) {
      if (usuario === u.usuario && (rol !== 'admin' || p.activo === false)) throw err_('No puede quitarse a sí mismo el rol de administrador ni desactivarse.', 'BAD');
      escribirUsuario_(r.fila, r.claves, { nombre: p.nombre || r.fila.nombre, rol: rol, activo: p.activo === false ? 'NO' : 'SI' });
      auditar_(u, 'editar_usuario', '', { usuario: usuario, rol: rol, activo: p.activo !== false });
      return { usuario: usuario };
    }
    var temp = passwordTemporal_();
    var salt = Utilities.getUuid();
    hoja_(APP.HOJAS.USR).appendRow([usuario, p.nombre || usuario, rol, salt, hashPassword_(salt, temp), 'SI', 'SI', ahora_(), '']);
    auditar_(u, 'crear_usuario', '', { usuario: usuario, rol: rol });
    return { usuario: usuario, temporal: temp };
  });
}

function resetPassword_(p, u) {
  return conLock_(function () {
    var r = buscarUsuario_(p.usuario);
    if (!r) throw err_('Usuario no encontrado.', 'BAD');
    var temp = passwordTemporal_();
    var salt = Utilities.getUuid();
    escribirUsuario_(r.fila, r.claves, { salt: salt, hash: hashPassword_(salt, temp), debe_cambiar: 'SI', activo: 'SI' });
    CacheService.getScriptCache().remove('F_' + String(p.usuario).toLowerCase());
    auditar_(u, 'reset_password', '', { usuario: p.usuario });
    return { usuario: p.usuario, temporal: temp };
  });
}
