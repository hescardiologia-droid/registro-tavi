/* =====================================================================
 * Registro TAVI · Comunicación con el backend (Apps Script)
 * POST con text/plain para evitar la verificación previa CORS.
 * ===================================================================== */
(function () {
  'use strict';
  const CFG = window.TAVI_CONFIG || {};
  const DEMO = !CFG.API_URL;

  const API = {
    demo: DEMO,
    token: sessionStorage.getItem('tavi_token') || '',
    onSesionExpirada: null,

    setToken(t) {
      this.token = t || '';
      if (t) sessionStorage.setItem('tavi_token', t); else sessionStorage.removeItem('tavi_token');
    },

    async call(action, params) {
      const body = Object.assign({ action, token: this.token }, params || {});
      let j;
      if (DEMO) {
        j = await window.TAVI_DEMO.call(body);
      } else {
        let res;
        try {
          res = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' });
        } catch (e) {
          const err = new Error('Sin conexión con el servidor. Revise su conexión a internet e intente de nuevo.');
          err.code = 'NETWORK';
          throw err;
        }
        try { j = await res.json(); } catch (e) {
          const err = new Error('Respuesta inválida del servidor (¿la URL de Apps Script es correcta y la implementación permite acceso a "Cualquier usuario"?).');
          err.code = 'BAD_RESPONSE';
          throw err;
        }
      }
      if (!j.ok) {
        const err = new Error(j.error || 'Error desconocido');
        err.code = j.code;
        if (j.code === 'NO_SESSION' && action !== 'login' && this.onSesionExpirada) this.onSesionExpirada(err.message);
        throw err;
      }
      return j.data;
    }
  };
  window.TAVI_API = API;
})();
