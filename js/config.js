/* =====================================================================
 * Registro TAVI · Configuración del front-end
 * Pegue aquí la URL /exec de la implementación de Apps Script.
 * Si API_URL queda vacío, la aplicación abre en MODO DEMOSTRACIÓN
 * (datos ficticios en memoria; nada se guarda).
 * ===================================================================== */
window.TAVI_CONFIG = {
  API_URL: '',
  HOSPITAL: 'Hospital Nacional El Salvador',
  SERVICIO: 'Servicio de Cardiología',
  // Cierre de sesión automático tras minutos sin actividad (equipos compartidos)
  INACTIVIDAD_MIN: 30,
  // Tamaño máximo de archivo a subir (MB)
  MAX_MB: 20
};
