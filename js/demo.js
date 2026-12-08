/* =====================================================================
 * Registro TAVI · Backend simulado para MODO DEMOSTRACIÓN
 * Se activa solo cuando js/config.js no tiene API_URL.
 * Pacientes ficticios; todo vive en memoria y se pierde al recargar.
 * ===================================================================== */
(function () {
  'use strict';
  if ((window.TAVI_CONFIG || {}).API_URL) return;
  const SC = window.TAVI_SCHEMA;
  const ahora = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
  const db = { pac: [], docs: [], files: {}, users: [{ usuario: 'admin', nombre: 'Administrador (demo)', rol: 'admin', activo: true, debe_cambiar: false, ultimo_acceso: '' }], aud: [], respaldo: false };
  let cols = SC.allColumns().map(c => c.k);

  const base = (o) => Object.assign({ version: 1, creado: ahora(), actualizado: ahora(), actualizado_por: 'demo' }, o);
  db.pac.push(base({
    expediente: 'D-1001-25', nombre: 'MARTA ELENA RIVAS (DEMO)', estado: 'REALIZADO', fecha_tavi: '2026-02-12', fecha_nac: '1946-05-10', edad: 79, sexo: 'F',
    diagnostico: 'ESTENOSIS AÓRTICA SEVERA, ICC CF III', contacto: '7000-0000 (hija)', peso: 64, talla: 152, imc: 27.7, sc: 1.65,
    hta: 'SI', dm2: 'SI', erc: 'NO', epoc: 'NO', dislipidemia: 'SI', tabaquismo: 'NO', eap: 'NO', ecv_prev: 'NO', fa: 'NO', chagas: 'NO', cardiop_isq: 'NO', cx_cardiaca: 'NO', icp_previa: 'NO', mcp_previo: 'NO',
    nyha: 'NYHA III', sincope: 'NO', angina: 'SI', anos_sintomas: '2 años',
    lab_pre_fecha: '2026-01-20', lab_pre_hb: 12.1, lab_pre_hto: 36.5, lab_pre_gb: 7200, lab_pre_plaq: 245000, lab_pre_na: 139, lab_pre_k: 4.3, lab_pre_creat: 0.9, lab_pre_tfg: 63,
    ekg_pre_pr: 178, ekg_pre_rr: 900, ekg_pre_qrs: 96, ekg_pre_bav: 'NO', ekg_pre_brhh: 'NO', ekg_pre_bfhh: 'NO',
    eco_pre_fecha: '2026-01-15', eco_pre_fevi: 58, eco_pre_gm: 52, eco_pre_vmax: 4.6, eco_pre_ava: 0.62, eco_pre_avai: 0.38, eco_pre_aha: 'D1 · EA grave alto gradiente', eco_pre_tapse: 21, eco_pre_onda_s: 12,
    tac_fecha: '2026-01-22', tac_anillo: 22.4, tac_perimetro: 71.2, tac_morfologia: 'TRIVALVA', tac_bicuspide: 'NO APLICA', tac_altura_tci: 11.2, tac_altura_cd: 14.5, tac_ilfem_d: 6.4, tac_ilfem_i: 6.9,
    proc_valvula: 'EVOLUT PRO +', proc_tamano: 26, proc_tipo: 'AUTOEXPANDIBLE', proc_profundidad: 4, proc_predilat: 'NUMED 20 mm', proc_postdilat: 'NO', proc_contraste: 110, proc_acceso: 'Femoral derecho',
    comp_vascular: 'NO', comp_cx_vascular: 'NO', comp_iam: 'NO', comp_choque: 'NO', comp_mcp: 'NO', comp_muerte_proc: 'NO', comp_muerte_hosp: 'NO', comp_ecv: 'NO',
    intra_gm: 6, intra_vmax: 1.5, intra_fugas: 'NO',
    lab_post_hb: 10.9, lab_post_creat: 0.95, lab_post_tfg: 59, lab_post_lra: 'NO',
    eco_post_fecha: '2026-02-15', eco_post_fevi: 60, eco_post_gm: 7, eco_post_vmax: 1.8, eco_post_ava: 2.1, eco_post_avai: 1.27, eco_post_fuga_pv: 'NO', eco_post_trombo: 'NO', eco_post_mismatch: 'NO',
    alta_antiagreg: 'ÁCIDO ACETILSALICÍLICO 100 MG VO CADA DÍA', alta_anticoag: 'NO', alta_dias: 6,
    seg6_nueva_hosp: 'NO', seg6_muerte: 'NO', eco6_fecha: '2026-08-14', eco6_fevi: 62, eco6_gm: 8, eco6_vmax: 1.9, eco6_ava: 2.0, eco6_avai: 1.21
  }));
  db.pac.push(base({
    expediente: 'D-1002-25', nombre: 'JOSÉ ANTONIO MÉNDEZ (DEMO)', estado: 'REALIZADO', fecha_tavi: '2025-10-03', edad: 74, sexo: 'M',
    diagnostico: 'DOBLE LESIÓN VALVULAR AÓRTICA A PREDOMINIO DE ESTENOSIS SEVERA', peso: 78, talla: 168, imc: 27.6, sc: 1.9,
    hta: 'SI', fa: 'SI', erc: 'NO', dm2: 'NO', proc_valvula: 'MYVAL', proc_tamano: 26, proc_tipo: 'BALÓN EXPANDIBLE',
    eco_pre_fecha: '2025-08-30', eco_pre_fevi: 45, eco_pre_gm: 44, eco_pre_vmax: 4.2, eco_pre_ava: 0.7, eco_pre_avai: 0.37,
    eco_post_fecha: '2025-10-06', eco_post_fevi: 48, eco_post_gm: 9, eco_post_vmax: 2.0, eco_post_fuga_pv: 'SI: LEVE',
    seg6_nueva_hosp: 'SI', seg6_ingreso_falla: 'SI', seg6_fecha_hosp: '2026-01-20', seg6_dias_hosp: 5, seg6_muerte: 'NO'
  }));
  db.pac.push(base({ expediente: 'D-1003-26', nombre: 'ROSA AMELIA CASTRO (DEMO)', estado: 'PROGRAMADO', fecha_tavi: '2026-12-18', edad: 81, sexo: 'F', diagnostico: 'ESTENOSIS AÓRTICA SEVERA', contacto: '7111-1111 (sobrino)', prep_entrevista: '2026-10-02', prep_valvula: 'MEDTRONIC' }));
  db.pac.push(base({ expediente: 'D-1004-26', nombre: 'CARLOS ERNESTO FUENTES (DEMO)', estado: 'EN PREPARACIÓN', edad: 77, sexo: 'M', diagnostico: 'ESTENOSIS AÓRTICA SEVERA BAJO FLUJO BAJO GRADIENTE', contacto: '7222-2222 (esposa)' }));
  db.pac.push(base({ expediente: 'D-1005-26', nombre: 'LUISA FERNANDA OCHOA (DEMO)', estado: 'EN PREPARACIÓN', edad: 69, sexo: 'F', diagnostico: 'DOBLE LESIÓN VALVULAR AÓRTICA', prep_comentarios: 'Pendiente angioTAC' }));
  // documentos ficticios (sin contenido real)
  const fakeDoc = (exp, sec, nombre) => { const id = 'DEMO' + (db.docs.length + 1); db.docs.push({ id, expediente: exp, seccion: sec, nombre, mime: 'application/pdf', tamano: 1024, subido: ahora(), usuario: 'demo', origen: 'subido' }); db.files[id] = null; return id; };
  const p3 = db.pac[2];
  p3.doc_ekg_pre = fakeDoc(p3.expediente, 'ekg_pre', 'EKG ROSA CASTRO.pdf');
  p3.doc_eco_pre = fakeDoc(p3.expediente, 'eco_pre', 'ECO ROSA CASTRO.pdf');
  p3.doc_lab_pre = fakeDoc(p3.expediente, 'lab_pre', 'EXAMENES ROSA CASTRO.pdf');

  const norm = s => String(s == null ? '' : s).replace(/\s+/g, '').toUpperCase();
  const find = e => db.pac.find(p => norm(p.expediente) === norm(e));
  const fail = (error, code) => ({ ok: false, error, code: code || 'ERROR' });
  const okk = data => ({ ok: true, data: JSON.parse(JSON.stringify(data)) });
  const aud = (accion, exp, det) => db.aud.unshift({ fecha: ahora(), usuario: 'admin', accion, expediente: exp || '', detalle: typeof det === 'string' ? det : JSON.stringify(det || '') });
  const docPdfFalso = () => btoa('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 120]/Contents 4 0 R/Resources<</Font<</F1<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>>>endobj 4 0 obj<</Length 60>>stream\nBT /F1 12 Tf 20 60 Td (Documento de demostracion) Tj ET\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF');

  const H = {
    ping: () => okk({ app: 'Registro TAVI', version: 'demo', configurado: true }),
    login: () => okk({ token: 'demo-token', user: { usuario: 'admin', nombre: 'Administrador (demo)', rol: 'admin', debe_cambiar: false }, columnas: cols }),
    logout: () => okk({ ok: true }),
    cambiarPassword: () => okk({ ok: true }),
    listPacientes: p => {
      const campos = p.campos && p.campos.length ? p.campos : ['expediente', 'nombre', 'estado'];
      const docs = {};
      if (p.conDocs) db.docs.forEach(d => { docs[d.id] = d; });
      return okk({ pacientes: db.pac.map(x => { const o = {}; campos.forEach(k => { o[k] = x[k] == null ? '' : x[k]; }); return o; }), docs, columnas: cols });
    },
    getPaciente: p => { const x = find(p.expediente); return x ? okk({ paciente: x, documentos: db.docs.filter(d => norm(d.expediente) === norm(x.expediente)).slice().reverse() }) : fail('No existe el expediente ' + p.expediente, 'NOT_FOUND'); },
    crearPaciente: p => {
      const d = p.datos || {};
      if (!d.expediente || !d.nombre) return fail('Expediente y nombre son obligatorios.', 'BAD');
      if (find(d.expediente)) return fail('Ya existe un paciente con el expediente ' + d.expediente + '.', 'DUPLICATE');
      const x = base(Object.assign({}, d, { expediente: String(d.expediente).trim(), nombre: String(d.nombre).toUpperCase(), estado: d.estado || 'EN PREPARACIÓN' }));
      db.pac.push(x); aud('crear_paciente', x.expediente, { nombre: x.nombre });
      return okk({ paciente: x });
    },
    guardarPaciente: p => {
      const x = find(p.expediente);
      if (!x) return fail('No existe el expediente', 'NOT_FOUND');
      const c = p.cambios || {};
      if (p.version != null && Number(x.version) !== Number(p.version)) {
        const conf = Object.keys(c).filter(k => p.originales && String(x[k] == null ? '' : x[k]) !== String(p.originales[k] == null ? '' : p.originales[k]));
        if (conf.length) return fail('Otro usuario modificó: ' + conf.join(', '), 'CONFLICT');
      }
      const det = {};
      Object.keys(c).forEach(k => { if (k === 'expediente') return; det[k] = [x[k], c[k]]; x[k] = c[k]; if (!cols.includes(k)) cols.push(k); });
      x.version = Number(x.version) + 1; x.actualizado = ahora(); x.actualizado_por = 'admin';
      aud('editar_paciente', x.expediente, det);
      return okk({ paciente: x, cambios: Object.keys(det).length });
    },
    subirDocumento: p => {
      const x = find(p.expediente);
      if (!x) return fail('No existe el expediente', 'NOT_FOUND');
      const id = 'DEMO' + (db.docs.length + 1) + Date.now().toString(36);
      const d = { id, expediente: x.expediente, seccion: p.seccion || '', nombre: p.nombre, mime: p.mime, tamano: Math.round(p.base64.length * 0.75), subido: ahora(), usuario: 'admin', origen: 'subido' };
      db.docs.push(d); db.files[id] = p.base64;
      if (p.seccion) { x['doc_' + p.seccion] = id; x.version++; x.actualizado = ahora(); }
      aud('subir_documento', x.expediente, { seccion: p.seccion, nombre: p.nombre });
      return okk({ documento: d, paciente: p.seccion ? x : null });
    },
    listDocumentos: p => okk({ documentos: db.docs.filter(d => norm(d.expediente) === norm(p.expediente)).slice().reverse() }),
    vincularDocumento: p => { const x = find(p.expediente); x['doc_' + p.seccion] = p.docId || ''; x.version++; x.actualizado = ahora(); aud('vincular_documento', x.expediente, { seccion: p.seccion }); return okk({ paciente: x }); },
    obtenerDocumento: p => { const d = db.docs.find(z => z.id === p.docId); if (!d) return fail('Documento no encontrado.', 'NOT_FOUND'); return okk({ id: d.id, nombre: d.nombre, mime: db.files[d.id] ? d.mime : 'application/pdf', base64: db.files[d.id] || docPdfFalso() }); },
    ocrDocumento: () => fail('El OCR solo funciona conectado a Apps Script (servicio avanzado Drive API).', 'NO_OCR'),
    registrarAutocompletado: p => { aud('autocompletar', p.expediente, { seccion: p.seccion, campos: p.campos }); return okk({ ok: true }); },
    eliminarPaciente: p => { db.pac = db.pac.filter(x => norm(x.expediente) !== norm(p.expediente)); return okk({ ok: true }); },
    listUsuarios: () => okk(db.users),
    guardarUsuario: p => { let u = db.users.find(x => x.usuario === p.usuario); if (u) { Object.assign(u, { rol: p.rol, activo: p.activo !== false }); return okk({ usuario: u.usuario }); } db.users.push({ usuario: String(p.usuario).toLowerCase(), nombre: p.nombre, rol: p.rol, activo: true, debe_cambiar: true, ultimo_acceso: '' }); return okk({ usuario: p.usuario, temporal: 'Demo' + Math.floor(Math.random() * 9000 + 1000) }); },
    resetPassword: p => okk({ usuario: p.usuario, temporal: 'Demo' + Math.floor(Math.random() * 9000 + 1000) }),
    auditoria: p => okk({ registros: db.aud.filter(a => !p.expediente || norm(a.expediente) === norm(p.expediente)).slice(0, p.limite || 300) }),
    sincronizarColumnas: p => { (p.columnas || []).forEach(c => { if (!cols.includes(c.k)) cols.push(c.k); }); return okk({ columnas: cols.length }); },
    infoSistema: () => { const pe = {}; db.pac.forEach(x => { pe[x.estado] = (pe[x.estado] || 0) + 1; }); return okk({ version: 'demo', pacientes: db.pac.length, porEstado: pe, columnas: cols.length, documentos: db.docs.length, mbDocumentos: 0.1, usuarios: db.users.length, respaldoSemanal: db.respaldo, ultimoRespaldo: '', ocrDisponible: false, hojaUrl: '', carpetaUrl: '' }); },
    respaldoAhora: () => okk({ nombre: 'Respaldo demo ' + ahora() }),
    instalarRespaldo: () => { db.respaldo = true; return okk({ instalado: true }); },
    migrar: () => fail('La migración requiere conexión con Apps Script.', 'DEMO'),
    indexarCarpeta: () => fail('Requiere conexión con Apps Script.', 'DEMO'),
    cambiarExpediente: p => { const x = find(p.expediente); if (!x) return fail('No existe', 'NOT_FOUND'); db.docs.forEach(d => { if (norm(d.expediente) === norm(p.expediente)) d.expediente = p.nuevo; }); x.expediente = p.nuevo; return okk({ expediente: p.nuevo }); }
  };

  window.TAVI_DEMO = {
    call(body) {
      return new Promise(res => setTimeout(() => {
        const fn = H[body.action];
        try { res(fn ? fn(body) : fail('Acción desconocida', 'BAD_ACTION')); } catch (e) { res(fail(e.message)); }
      }, 120));
    }
  };
})();
