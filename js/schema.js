/* =====================================================================
 * Registro TAVI · Esquema de datos (fuente única de verdad)
 * ---------------------------------------------------------------------
 * Cada campo:  k = clave (columna en la hoja PACIENTES)
 *              l = etiqueta visible          t = tipo
 *              u = unidad                    o = opciones (sel / sino)
 *              old = encabezado en el Excel PROTOCOLO antiguo (migración)
 *              w = 2 -> ocupa dos columnas en el visualizador
 * Tipos: text | area | num | date | sino | sel
 * Para agregar un campo: añadirlo aquí y, en Administración,
 * pulsar "Sincronizar columnas". No hay que tocar el backend.
 * ===================================================================== */
(function () {
  'use strict';

  const SINO = ['SI', 'NO', 'N/D'];
  const ESTADOS = ['EN PREPARACIÓN', 'PROGRAMADO', 'REALIZADO', 'DESCARTADO', 'FALLECIDO EN ESPERA'];
  const VALVULAS = ['EVOLUT PRO +', 'EVOLUT PRO', 'EVOLUT R', 'EVOLUT FX', 'MYVAL', 'MYVAL OCTACOR', 'SAPIEN 3', 'SAPIEN 3 ULTRA', 'ACURATE NEO2', 'NAVITOR', 'PORTICO', 'HYDRA', 'ALLEGRA', 'VITAFLOW'];
  const AHA = ['D1 · EA grave alto gradiente', 'D2 · EA grave bajo flujo/bajo gradiente, FEVI reducida', 'D3 · EA grave bajo gradiente, FEVI conservada (paradójica)', 'C1 · EA grave asintomática', 'C2 · EA grave asintomática con FEVI < 50%', 'B · EA progresiva'];

  // Plantilla de ecocardiograma: se reutiliza en pre, post, 6 meses y 1 año
  function eco(p, old, extra) {
    const o = old || {};
    const f = [
      { k: p + 'fecha', l: 'Fecha', t: 'date', old: o.fecha },
      { k: p + 'fevi', l: 'FEVI', t: 'num', u: '%', old: o.fevi, pct: true },
      { k: p + 'gm', l: 'Gradiente medio', t: 'num', u: 'mmHg', old: o.gm },
      { k: p + 'vmax', l: 'V máxima', t: 'num', u: 'm/s', old: o.vmax },
      { k: p + 'ava', l: 'Área valvular', t: 'num', u: 'cm²', old: o.ava },
      { k: p + 'avai', l: 'Área valvular indexada', t: 'num', u: 'cm²/m²', old: o.avai }
    ];
    if (extra && extra.aha) f.push({ k: p + 'aha', l: 'Clasificación AHA', t: 'sel', o: AHA, old: o.aha, w: 2 });
    f.push(
      { k: p + 'strain', l: 'Strain longitudinal global', t: 'num', u: '%', old: o.strain, pct: true },
      { k: p + 'dtsvi', l: 'Diámetro TSVI', t: 'num', u: 'cm', old: o.dtsvi },
      { k: p + 'gpr', l: 'Grosor parietal relativo', t: 'num', old: o.gpr },
      { k: p + 'masa', l: 'Masa VI', t: 'num', u: 'g', old: o.masa },
      { k: p + 'tapse', l: 'TAPSE', t: 'num', u: 'mm', old: o.tapse },
      { k: p + 'onda_s', l: 'Onda S′ VD', t: 'num', u: 'cm/s', old: o.onda_s },
      { k: p + 'fac', l: 'Fracción de acortamiento', t: 'num', u: '%', old: o.fac, pct: true }
    );
    if (extra && extra.insuf) f.push({ k: p + 'insuf_ao', l: 'Insuficiencia aórtica', t: 'text' });
    if (extra && extra.post) {
      f.push(
        { k: p + 'trombo', l: 'Trombo', t: 'sino', o: SINO, old: o.trombo },
        { k: p + 'mismatch', l: 'Mismatch prótesis-paciente', t: 'text', old: o.mismatch },
        { k: p + 'fuga_pv', l: 'Fuga paravalvular', t: 'text', old: o.fuga_pv },
        { k: p + 'endocarditis', l: 'Endocarditis', t: 'sino', o: SINO, old: o.endocarditis },
        { k: p + 'obs', l: 'Observaciones', t: 'area', w: 2, old: o.obs }
      );
    } else if (extra && extra.trombo) {
      f.push({ k: p + 'trombo', l: 'Trombo', t: 'sino', o: SINO, old: o.trombo });
    }
    return f;
  }

  function ekg(p, old) {
    const o = old || {};
    return [
      { k: p + 'fecha', l: 'Fecha', t: 'date' },
      { k: p + 'fc', l: 'Frecuencia cardiaca', t: 'num', u: 'lpm' },
      { k: p + 'pr', l: 'PR', t: 'num', u: 'ms', old: o.pr },
      { k: p + 'rr', l: 'RR', t: 'num', u: 'ms', old: o.rr },
      { k: p + 'qrs', l: 'QRS', t: 'num', u: 'ms', old: o.qrs },
      { k: p + 'bav', l: 'Bloqueo AV', t: 'sino', o: ['NO', '1ER GRADO', '2DO GRADO MOBITZ I', '2DO GRADO MOBITZ II', 'COMPLETO'], old: o.bav },
      { k: p + 'brhh', l: 'Bloqueo de rama (BRHH)', t: 'sino', o: ['NO', 'IZQUIERDA', 'DERECHA', 'IZQUIERDA INCOMPLETO', 'DERECHA INCOMPLETO'], old: o.brhh },
      { k: p + 'bfhh', l: 'Bloqueo fascicular (BFHH)', t: 'sino', o: ['NO', 'ANTERIOR IZQUIERDO', 'POSTERIOR IZQUIERDO'], old: o.bfhh },
      { k: p + 'ritmo', l: 'Ritmo / interpretación', t: 'text', w: 2 }
    ];
  }

  function seguimiento(p, old) {
    const o = old || {};
    return [
      { k: p + 'nueva_hosp', l: 'Nueva hospitalización', t: 'sino', o: SINO, old: o.nueva_hosp },
      { k: p + 'ingreso_falla', l: 'Ingreso por falla cardiaca', t: 'sino', o: SINO, old: o.ingreso_falla },
      { k: p + 'fecha_hosp', l: 'Fecha de hospitalización', t: 'date', old: o.fecha_hosp },
      { k: p + 'dias_hosp', l: 'Días de estancia', t: 'num', u: 'días', old: o.dias_hosp },
      { k: p + 'iam', l: 'IAM', t: 'sino', o: SINO, old: o.iam },
      { k: p + 'ecv', l: 'ECV', t: 'sino', o: SINO, old: o.ecv },
      { k: p + 'mcp', l: 'Marcapasos', t: 'sino', o: SINO, old: o.mcp },
      { k: p + 'muerte', l: 'Muerte', t: 'sino', o: SINO, old: o.muerte },
      { k: p + 'disfuncion', l: 'Disfunción de válvula protésica', t: 'sino', o: SINO, old: o.disfuncion },
      { k: p + 'endocarditis', l: 'Endocarditis', t: 'sino', o: SINO, old: o.endocarditis },
      { k: p + 'otras', l: 'Otras complicaciones', t: 'text', w: 2, old: o.otras },
      { k: p + 'obs', l: 'Observaciones', t: 'area', w: 2, old: o.obs }
    ];
  }

  // ------------------------------------------------------------------
  // Secciones. col: columna del visualizador (pre | proc | seg)
  // doc: la sección admite un reporte. parser: algoritmo de extracción
  // ------------------------------------------------------------------
  const SECTIONS = [
    {
      id: 'ident', title: 'Datos de identificación', col: 'pre', header: true, fields: [
        { k: 'expediente', l: 'N° de expediente', t: 'text', old: 'EXPEDIENTE', req: true },
        { k: 'nombre', l: 'Nombre', t: 'text', old: 'PACIENTE', req: true, w: 2 },
        { k: 'estado', l: 'Estado', t: 'sel', o: ESTADOS, old: 'ESTADO' },
        { k: 'fecha_tavi', l: 'Fecha del procedimiento', t: 'date', old: 'FECHA DEL PROCEDIMIENTO' },
        { k: 'fecha_nac', l: 'Fecha de nacimiento', t: 'date' },
        { k: 'edad', l: 'Edad', t: 'num', u: 'años', old: 'EDAD' },
        { k: 'sexo', l: 'Sexo', t: 'sel', o: ['F', 'M'], old: 'SEXO' },
        { k: 'contacto', l: 'N° de contacto', t: 'text', old: 'N° DE CONTACTO', w: 2 },
        { k: 'diagnostico', l: 'Diagnóstico', t: 'area', old: 'DIAGNOSTICO', w: 2 },
        { k: 'estudios_url', l: 'Enlace a estudios (DICOM, etc.)', t: 'text', old: 'ESTUDIOS', w: 2 }
      ]
    },
    {
      id: 'antropo', title: 'Antropometría', col: 'pre', fields: [
        { k: 'peso', l: 'Peso', t: 'num', u: 'kg', old: 'PESO' },
        { k: 'talla', l: 'Talla', t: 'num', u: 'cm', old: 'TALLA' },
        { k: 'imc', l: 'IMC', t: 'num', u: 'kg/m²', old: 'IMC', calc: true },
        { k: 'sc', l: 'Superficie corporal', t: 'num', u: 'm²', old: 'SUPERFICIE CORPORAL', calc: true }
      ]
    },
    {
      id: 'antec', title: 'Antecedentes patológicos', col: 'pre', chips: true, fields: [
        { k: 'hta', l: 'HTA crónica', t: 'sino', o: SINO, old: 'HTA-C' },
        { k: 'dm2', l: 'DM2', t: 'sino', o: SINO, old: 'DM2' },
        { k: 'erc', l: 'ERC', t: 'sino', o: SINO, old: 'ERC' },
        { k: 'epoc', l: 'EPOC', t: 'sino', o: SINO, old: 'EPOC' },
        { k: 'dislipidemia', l: 'Dislipidemia', t: 'sino', o: SINO, old: 'DISLIPIDEMIAS' },
        { k: 'tabaquismo', l: 'Tabaquismo', t: 'sino', o: SINO, old: 'TABAQUISTA' },
        { k: 'eap', l: 'Enf. arterial periférica', t: 'sino', o: SINO, old: 'ENF. ART. PERI.' },
        { k: 'ecv_prev', l: 'ECV previo', t: 'sino', o: SINO, old: 'ECV' },
        { k: 'fa', l: 'FA / Flutter', t: 'sino', o: SINO, old: 'FA/FLUTTER' },
        { k: 'chagas', l: 'Chagas', t: 'sino', o: SINO, old: 'CHAGAS' },
        { k: 'cardiop_isq', l: 'Cardiopatía isquémica', t: 'sino', o: SINO, old: 'CARDIOPATIA ISQUEMICA' },
        { k: 'cx_cardiaca', l: 'Cirugía cardiaca previa', t: 'sino', o: SINO, old: 'CX CARDIACA PREVIA' },
        { k: 'icp_previa', l: 'ICP previa', t: 'sino', o: SINO, old: 'ICP PREVIA' },
        { k: 'mcp_previo', l: 'Marcapasos previo', t: 'sino', o: SINO, old: 'MCP PREVIO' }
      ]
    },
    {
      id: 'sintomas', title: 'Sintomatología de estenosis aórtica', col: 'pre', fields: [
        { k: 'nyha', l: 'Clase funcional (NYHA)', t: 'sel', o: ['NYHA I', 'NYHA II', 'NYHA III', 'NYHA IV'], old: 'CLASE FUNCIONAL PRE' },
        { k: 'anos_sintomas', l: 'Tiempo desde inicio de síntomas', t: 'text', old: 'AÑOS DESDE EL INICIO DE LOS SINTOMAS' },
        { k: 'sincope', l: 'Síncope', t: 'sino', o: SINO, old: 'SINCOPE' },
        { k: 'angina', l: 'Angina', t: 'sino', o: SINO, old: 'ANGINA' }
      ]
    },
    {
      id: 'sesion', title: 'Sesión médico-quirúrgica (Heart Team)', col: 'pre', doc: true, parser: 'generico', fields: [
        { k: 'ses_fecha', l: 'Fecha de sesión', t: 'date' },
        { k: 'ses_euroscore', l: 'EuroSCORE II', t: 'num', u: '%' },
        { k: 'ses_sts', l: 'STS', t: 'num', u: '%' },
        { k: 'ses_fragilidad', l: 'Fragilidad', t: 'text' },
        { k: 'ses_decision', l: 'Decisión', t: 'area', w: 2 }
      ]
    },
    {
      id: 'lab_pre', title: 'Laboratorio previo a TAVI', col: 'pre', doc: true, parser: 'lab', prefix: 'lab_pre_', fields: [
        { k: 'lab_pre_fecha', l: 'Fecha', t: 'date' },
        { k: 'lab_pre_hb', l: 'Hb', t: 'num', u: 'g/dL', old: 'HB' },
        { k: 'lab_pre_hto', l: 'Hto', t: 'num', u: '%', old: 'HTO' },
        { k: 'lab_pre_gb', l: 'Glóbulos blancos', t: 'num', u: '/µL', old: 'GB' },
        { k: 'lab_pre_plaq', l: 'Plaquetas', t: 'num', u: '/µL', old: 'PLAQ' },
        { k: 'lab_pre_na', l: 'Na', t: 'num', u: 'mEq/L', old: 'NA' },
        { k: 'lab_pre_k', l: 'K', t: 'num', u: 'mEq/L', old: 'K' },
        { k: 'lab_pre_creat', l: 'Creatinina', t: 'num', u: 'mg/dL', old: 'CREAT' },
        { k: 'lab_pre_tfg', l: 'TFG (CKD-EPI 2021)', t: 'num', u: 'mL/min/1.73m²', old: 'TFG', calc: true },
        { k: 'lab_pre_nu', l: 'Nitrógeno ureico', t: 'num', u: 'mg/dL', old: 'NU' },
        { k: 'lab_pre_glucosa', l: 'Glucosa', t: 'num', u: 'mg/dL', old: 'GLUCOSA' },
        { k: 'lab_pre_col', l: 'Colesterol total', t: 'num', u: 'mg/dL', old: 'COLESTEROL TOTAL' },
        { k: 'lab_pre_ldl', l: 'LDL', t: 'num', u: 'mg/dL', old: 'LDL' },
        { k: 'lab_pre_tp', l: 'TP', t: 'num', u: 's', old: 'TP' },
        { k: 'lab_pre_ttp', l: 'TTP', t: 'num', u: 's', old: 'TTP' },
        { k: 'lab_pre_inr', l: 'INR', t: 'num', old: 'INR' },
        { k: 'lab_pre_ntprobnp', l: 'NT-proBNP', t: 'num', u: 'pg/mL' },
        { k: 'lab_pre_albumina', l: 'Albúmina', t: 'num', u: 'g/dL' }
      ]
    },
    {
      id: 'ekg_pre', title: 'Electrocardiograma previo', col: 'pre', doc: true, parser: 'ekg', prefix: 'ekg_pre_',
      fields: ekg('ekg_pre_', { pr: 'PR', rr: 'RR', qrs: 'QRS', bav: 'BLOQUEO AV', brhh: 'BRHH', bfhh: 'BFHH' })
    },
    {
      id: 'eco_pre', title: 'Ecocardiograma previo', col: 'pre', doc: true, parser: 'eco', prefix: 'eco_pre_',
      fields: eco('eco_pre_', {
        fecha: 'FECHA DE ECO2D', fevi: 'FEVI', gm: 'GRADIENTE MEDIO', vmax: 'V MAXIMA', ava: 'AREA VALVULAR ECO', avai: 'AREA VALVULAR INDEXADA ECO',
        aha: 'CLASIFICACION SEGUN AHA', strain: 'STRAIN', dtsvi: 'DTSVI', gpr: 'GPR', masa: 'MASA', tapse: 'TAPSE', onda_s: 'ONDA S', fac: 'FRACCION DE ACORTAMIENTO'
      }, { aha: true, insuf: true })
    },
    {
      id: 'tac_pre', title: 'AngioTAC previo', col: 'pre', doc: true, parser: 'tac', prefix: 'tac_', fields: [
        { k: 'tac_fecha', l: 'Fecha', t: 'date', old: 'FECHA DE TAC' },
        { k: 'tac_anillo', l: 'Diámetro de anillo aórtico', t: 'num', u: 'mm', old: 'DIAMETRO DE ANILLO AORTICO' },
        { k: 'tac_perimetro', l: 'Perímetro del anillo', t: 'num', u: 'mm' },
        { k: 'tac_area_anillo', l: 'Área del anillo', t: 'num', u: 'mm²' },
        { k: 'tac_morfologia', l: 'Morfología valvular', t: 'sel', o: ['TRIVALVA', 'BIVALVA', 'UNIVALVA', 'CUADRIVALVA'], old: 'MORFOLOGIA VALVULAR' },
        { k: 'tac_bicuspide', l: 'Tipo de válvula bicúspide', t: 'text', old: 'TIPO DE VALVULA BICUSPIDE' },
        { k: 'tac_calcio_valv', l: 'Score de calcio valvular', t: 'num', u: 'UA' },
        { k: 'tac_ava', l: 'Área valvular', t: 'num', u: 'cm²', old: 'AREA VALVULAR TAC' },
        { k: 'tac_avai', l: 'Área valvular indexada', t: 'num', u: 'cm²/m²', old: 'AREA VALVULAR INDEXADA TAC' },
        { k: 'tac_tsvi', l: 'Tracto de salida del VI (mm)', t: 'text', old: 'TRACTO DE SALIDA DE VI' },
        { k: 'tac_altura_tci', l: 'Altura ostium TCI', t: 'num', u: 'mm' },
        { k: 'tac_altura_cd', l: 'Altura ostium CD', t: 'num', u: 'mm' },
        { k: 'tac_septum', l: 'Longitud septum membranoso', t: 'num', u: 'mm' },
        { k: 'tac_angulo_ao', l: 'Ángulo aórtico', t: 'num', u: '°' },
        { k: 'tac_ilfem_d', l: 'Diámetro mínimo iliofemoral D', t: 'num', u: 'mm' },
        { k: 'tac_ilfem_i', l: 'Diámetro mínimo iliofemoral I', t: 'num', u: 'mm' },
        { k: 'tac_coronarias', l: 'Enfermedad coronaria por TAC', t: 'area', w: 2, old: 'ENFERMEDAD CORONARIA POR TAC' }
      ]
    },
    // ----------------------------- PROCEDIMIENTO ---------------------
    {
      id: 'proc', title: 'Durante la TAVI', col: 'proc', doc: true, parser: 'proc', prefix: 'proc_', fields: [
        { k: 'proc_valvula', l: 'Válvula implantada', t: 'sel', o: VALVULAS, free: true, old: 'VALVULA IMPLANTADA' },
        { k: 'proc_tamano', l: 'Tamaño', t: 'num', u: 'mm', old: 'TAMAÑO (NUMERO DURO)' },
        { k: 'proc_tipo', l: 'Autoexpandible / balón expandible', t: 'sel', o: ['AUTOEXPANDIBLE', 'BALÓN EXPANDIBLE', 'MECÁNICAMENTE EXPANDIBLE'], old: 'AUTOEXPANDIBLE/BALON EXPANDIBLE', calc: true },
        { k: 'proc_profundidad', l: 'Profundidad', t: 'num', u: 'mm', old: 'PROFUNDIDAD MM' },
        { k: 'proc_predilat', l: 'Predilatación', t: 'text', old: 'PREDILATACION' },
        { k: 'proc_postdilat', l: 'Postdilatación', t: 'text', old: 'POSTDILATACIÓN' },
        { k: 'proc_contraste', l: 'Medio de contraste', t: 'num', u: 'mL', old: 'MEDIO DE CONTRASTE ML' },
        { k: 'proc_acceso', l: 'Acceso', t: 'text', old: 'ACCESO' }
      ]
    },
    {
      id: 'comp', title: 'Complicaciones TAVI', col: 'proc', fields: [
        { k: 'comp_vascular', l: 'Complicación vascular', t: 'sino', o: SINO, old: 'COMPLICACION VASCULAR' },
        { k: 'comp_cx_vascular', l: 'Requirió Cx vascular', t: 'sino', o: SINO, old: 'REQUIRIO TX CIRUGIA VASCULAR' },
        { k: 'comp_iam', l: 'IAM', t: 'sino', o: SINO, old: 'IAM' },
        { k: 'comp_choque', l: 'Choque cardiogénico', t: 'sino', o: SINO, old: 'CHOQUE CARDIOGENICO' },
        { k: 'comp_mcp', l: 'Marcapasos', t: 'sino', o: SINO, old: 'MARCAPASOS' },
        { k: 'comp_indic_mcp', l: 'Indicación de MCP', t: 'text', old: 'INDICACION DE MCP' },
        { k: 'comp_muerte_proc', l: 'Muerte en procedimiento', t: 'sino', o: SINO, old: 'MUERTE PROCEDIMIENTO' },
        { k: 'comp_muerte_hosp', l: 'Muerte en hospitalización', t: 'sino', o: SINO, old: 'MUERTE HOSPITALIZACION' },
        { k: 'comp_ecv', l: 'ECV', t: 'sino', o: SINO, old: 'ECV IN TAVI' },
        { k: 'comp_otras', l: 'Otras complicaciones', t: 'text', w: 2, old: 'OTRAS COMPLICACIONES' }
      ]
    },
    {
      id: 'eco_intra', title: 'Ecocardiograma preliminar intra-TAVI', col: 'proc', doc: true, parser: 'eco', prefix: 'intra_', fields: [
        { k: 'intra_gm', l: 'Gradiente medio', t: 'num', u: 'mmHg', old: 'GRADIENTE MEDIO ECO2D I' },
        { k: 'intra_vmax', l: 'V máxima', t: 'num', u: 'm/s', old: 'V MAXIMA I' },
        { k: 'intra_fugas', l: 'Fugas', t: 'text', old: 'FUGAS' },
        { k: 'intra_obs', l: 'Observaciones', t: 'area', w: 2, old: 'OBSERVACIONES I' }
      ]
    },
    {
      id: 'lab_post', title: 'Laboratorio posterior a TAVI', col: 'proc', doc: true, parser: 'lab', prefix: 'lab_post_', fields: [
        { k: 'lab_post_fecha', l: 'Fecha', t: 'date' },
        { k: 'lab_post_hb', l: 'Hb', t: 'num', u: 'g/dL', old: 'HB.' },
        { k: 'lab_post_creat', l: 'Creatinina', t: 'num', u: 'mg/dL', old: 'CREAT POST' },
        { k: 'lab_post_tfg', l: 'TFG (CKD-EPI 2021)', t: 'num', u: 'mL/min/1.73m²', old: 'TFG POST', calc: true },
        { k: 'lab_post_lra', l: 'Lesión renal aguda', t: 'sino', o: SINO, old: 'LESION RENAL AGUDA' }
      ]
    },
    {
      id: 'eco_post', title: 'Ecocardiograma post-TAVI (previo al alta)', col: 'proc', doc: true, parser: 'eco', prefix: 'eco_post_',
      fields: eco('eco_post_', {
        fecha: 'FECHA ECOPOSTTAVI', fevi: 'FEVI.', gm: 'GRADIENTE MEDIO.', vmax: 'V MAXIMA.', ava: 'AREA VALVULAR ECO.', avai: 'AREA VALVULAR INDEXADA ECO.',
        strain: 'STRAIN.', dtsvi: 'DTSVI.', gpr: 'GPR.', masa: 'MASA.', tapse: 'TAPSE.', onda_s: 'ONDA S.', fac: 'FRACCION ACORTAMIENTO.',
        trombo: 'TROMBO', mismatch: 'MISTMACH', fuga_pv: 'FUGA PARAVALVULAR', endocarditis: 'ENDOCARDITIS', obs: 'OBSERVACIONES ECOPOSTTAVI'
      }, { post: true })
    },
    {
      id: 'ekg_post', title: 'Electrocardiograma post-TAVI (previo al alta)', col: 'proc', doc: true, parser: 'ekg', prefix: 'ekg_post_',
      fields: ekg('ekg_post_', { pr: 'PR.', rr: 'RR.', qrs: 'QRS.', bav: 'BLOQUEO AV.', brhh: 'BCRHH.', bfhh: 'BFHH.' })
    },
    {
      id: 'alta', title: 'Tratamiento al alta', col: 'proc', doc: true, parser: 'alta', prefix: 'alta_', fields: [
        { k: 'alta_anticoag', l: 'Anticoagulante', t: 'text', w: 2, old: 'ANTICOAGULACION' },
        { k: 'alta_antiagreg', l: 'Antiagregante', t: 'text', w: 2, old: 'ANTIAGREGANTE' },
        { k: 'alta_mcp', l: 'Marcapasos permanente', t: 'sino', o: SINO, old: 'MARCAPASOS PERMANENTE' },
        { k: 'alta_dias', l: 'Días de estancia hospitalaria', t: 'num', u: 'días', old: 'DIAS DE ESTANCIA HOSPITALARIA' },
        { k: 'alta_ieca', l: 'IECA / ARA II / ARNI', t: 'text', w: 2, old: 'IECA/ARA II/ARNI' },
        { k: 'alta_bb', l: 'Betabloqueante', t: 'text', w: 2, old: 'BETA BLOQUEANTES' },
        { k: 'alta_isglt2', l: 'iSGLT2', t: 'text', w: 2, old: 'ISGLT2' },
        { k: 'alta_arm', l: 'ARM', t: 'text', w: 2, old: 'ARM' },
        { k: 'alta_otros', l: 'Otros fármacos', t: 'area', w: 2, old: 'OTROS FARMACOS' }
      ]
    },
    // ----------------------------- SEGUIMIENTO -----------------------
    {
      id: 'seg6', title: 'Seguimiento a 6 meses', col: 'seg', doc: true, parser: 'generico', prefix: 'seg6_',
      fields: seguimiento('seg6_', {
        nueva_hosp: 'NUEVA HOSPITALIZACION.', ingreso_falla: 'INGRESO POR FALLA.', fecha_hosp: 'FECHA DE HOSPITALIZACION.', dias_hosp: 'DIAS  HOSPITALIZACION 6',
        iam: 'IAM..', ecv: 'ECV ..', mcp: 'MCP ..', muerte: 'MUERTE..', disfuncion: 'DISFUNCION VALVULAR PROTESICA ..', endocarditis: 'ENDOCARDITIS .', otras: 'OTRAS COMPLICACIONES .', obs: 'OBSERVACIONES..'
      })
    },
    {
      id: 'eco6', title: 'Ecocardiograma 6 meses post-TAVI', col: 'seg', doc: true, parser: 'eco', prefix: 'eco6_',
      fields: eco('eco6_', {
        fecha: 'FECHA ...', fevi: 'FEVI...', gm: 'GRADIENTE MEDIO...', vmax: 'V MAXIMA...', ava: 'AREA VALVULAR ECO..', avai: 'AREA VALVULAR INDEXADA ECO..',
        strain: 'STRAIN...', dtsvi: 'DTSVI...', gpr: 'GPR..', masa: 'MASA..', tapse: 'TAPSE..', onda_s: 'ONDA S..', fac: 'FRACCION ACORTAMIENTO..', trombo: 'TROMBOS 6M'
      }, { trombo: true })
    },
    {
      id: 'seg1a', title: 'Seguimiento a 1 año', col: 'seg', doc: true, parser: 'generico', prefix: 'seg1a_',
      fields: seguimiento('seg1a_', {
        nueva_hosp: 'NUEVA HOSPITALIZACION...', ingreso_falla: 'INGRESO POR FALLA...', fecha_hosp: 'FECHA DE HOSPITALIZACION...', dias_hosp: 'DIAS DE HOSPITALIZACION ...',
        iam: 'IAM...', ecv: 'ECV ...', mcp: 'MCP ...', muerte: 'MUERTE...', disfuncion: 'DISFUNCION VALVULAR PROTESICA ...', endocarditis: 'ENDOCARDITIS ...', otras: 'OTRAS COMPLICACIONES ...', obs: 'OBSERVACIONES...'
      })
    },
    {
      id: 'eco1a', title: 'Ecocardiograma 1 año post-TAVI', col: 'seg', doc: true, parser: 'eco', prefix: 'eco1a_',
      fields: eco('eco1a_', {
        fecha: 'FECHA ....', fevi: 'FEVI....', gm: 'GRADIENTE MEDIO....', vmax: 'V MAXIMA....', ava: 'AREA VALVULAR...', avai: 'AREA VALVULAR INDEXADA...',
        aha: 'CLASIFICACION SEGÚN AHA 1A', strain: 'STRAIN 1A', dtsvi: 'DTSVI 1A', gpr: 'GROSOR PARIETAL RELATIVO ...', masa: 'MASA....', tapse: 'TAPSE....', onda_s: 'ONDA S.....', fac: 'FRACCION ACORTAMIENTO.....'
      }, { aha: true, trombo: true })
    }
  ];

  // Campos propios del módulo de preparación (no aparecen en el visualizador clínico)
  const PREP_FIELDS = [
    { k: 'prep_entrevista', l: 'Entrevista', t: 'date' },
    { k: 'prep_valvula', l: 'Válvula prevista', t: 'text' },
    { k: 'prep_comentarios', l: 'Comentarios / observaciones', t: 'area' }
  ];

  // Columnas de reportes del censo de preparación (enlazan con la sección)
  const PREP_DOCS = [
    { sec: 'ekg_pre', l: 'EKG' },
    { sec: 'eco_pre', l: 'Reporte eco' },
    { sec: 'tac_pre', l: 'Reporte angioTAC' },
    { sec: 'lab_pre', l: 'Exámenes' },
    { sec: 'sesion', l: 'Hoja de sesión' }
  ];

  // Campos de sistema (los gestiona el backend)
  const SYSTEM_FIELDS = [
    { k: 'version', l: 'Versión del registro', t: 'num' },
    { k: 'carpeta_id', l: 'Carpeta en Drive', t: 'text' },
    { k: 'creado', l: 'Creado', t: 'text' },
    { k: 'actualizado', l: 'Última modificación', t: 'text' },
    { k: 'actualizado_por', l: 'Modificado por', t: 'text' }
  ];

  const COLUMNS = {
    pre: 'Pre-TAVI',
    proc: 'Procedimiento y hospitalización',
    seg: 'Seguimiento'
  };

  // Índices de utilidad
  const FIELD = {};
  SECTIONS.forEach(s => s.fields.forEach(f => { f.sec = s.id; FIELD[f.k] = f; }));
  PREP_FIELDS.forEach(f => { f.sec = 'prep'; FIELD[f.k] = f; });
  const SECTION = {};
  SECTIONS.forEach(s => { SECTION[s.id] = s; });

  // Clave del campo que guarda el documento enlazado a una sección
  const docKey = secId => 'doc_' + secId;
  const DOC_FIELDS = SECTIONS.filter(s => s.doc).map(s => ({ k: docKey(s.id), l: 'Reporte · ' + s.title, t: 'text', sec: s.id }));

  // Lista ordenada de todas las columnas (para sincronizar la hoja)
  function allColumns() {
    const cols = [];
    SECTIONS.forEach(s => s.fields.forEach(f => cols.push({ k: f.k, l: s.title + ' · ' + f.l + (f.u ? ' (' + f.u + ')' : ''), t: f.t, old: f.old || '', pct: !!f.pct })));
    PREP_FIELDS.forEach(f => cols.push({ k: f.k, l: 'Preparación · ' + f.l, t: f.t, old: '' }));
    DOC_FIELDS.forEach(f => cols.push({ k: f.k, l: f.l, t: 'text', old: '' }));
    SYSTEM_FIELDS.forEach(f => cols.push({ k: f.k, l: 'Sistema · ' + f.l, t: 'text', old: '' }));
    return cols;
  }

  window.TAVI_SCHEMA = {
    SINO, ESTADOS, VALVULAS, AHA, SECTIONS, SECTION, FIELD, PREP_FIELDS, PREP_DOCS, DOC_FIELDS, COLUMNS,
    docKey, allColumns
  };
})();
