/* =====================================================================
 * Registro TAVI · Motor de extracción de reportes (se ejecuta en el navegador)
 * ---------------------------------------------------------------------
 *  1) Lectura:  PDF con texto (pdf.js)  ·  Word .docx (mammoth)
 *               PDF escaneado / imagen  -> texto OCR que devuelve el backend
 *  2) Reconstrucción de renglones y pares "etiqueta  valor" usando la
 *     posición de cada palabra en la página (tablas de equipos de eco/EKG)
 *  3) Parsers por tipo de reporte: eco, ekg, lab, tac, alta, proc, generico
 *  4) Cálculos clínicos auxiliares (IMC, SC, CKD-EPI 2021, mismatch, LRA…)
 *  Cada valor propuesto lleva: confianza, evidencia (texto de origen) y
 *  alternativas cuando el reporte contiene cifras discordantes.
 *  NADA se guarda sin la revisión del usuario.
 * ===================================================================== */
(function (root) {
  'use strict';
  const X = {};

  // ------------------------------------------------------------------
  // Utilidades de texto y números
  // ------------------------------------------------------------------
  const strip = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const N = s => strip(s).toUpperCase().replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim();
  X.norm = N;
  const keyNorm = s => N(s).replace(/[^A-Z0-9/()%+.\- ]/g, '').replace(/\s+/g, ' ').trim();

  function num(s) {
    if (s == null) return null;
    if (typeof s === 'number') return isFinite(s) ? s : null;
    const m = String(s).replace(/\u2212/g, '-').match(/-?\d+(?:[.,]\d+)?/);
    if (!m) return null;
    const v = parseFloat(m[0].replace(',', '.'));
    return isFinite(v) ? v : null;
  }
  X.num = num;
  const round = (v, d) => v == null ? null : Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
  X.round = round;

  // dd/mm/aaaa o d/m/aa -> aaaa-mm-dd
  function fecha(s) {
    if (!s) return null;
    const m = String(s).match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
    if (!m) return null;
    let d = +m[1], mo = +m[2], y = +m[3];
    if (y < 100) y += 2000;
    if (mo > 12 && d <= 12) { const t = d; d = mo; mo = t; }
    if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 1900 || y > 2100) return null;
    return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }
  X.fecha = fecha;

  const isNumStart = t => /^[<>≤≥]?\s*[-−]?\d/.test(String(t).trim());

  // ------------------------------------------------------------------
  // 1. LECTURA
  // ------------------------------------------------------------------
  // Agrupa fragmentos posicionados en renglones y segmentos (columnas)
  function buildLines(items) {
    items.sort((a, b) => (a.y - b.y) || (a.x - b.x));
    const lines = [];
    for (const it of items) {
      const tol = Math.max(1.5, 0.45 * it.h);
      let line = null;
      for (let i = lines.length - 1; i >= 0 && i >= lines.length - 4; i--) {
        if (Math.abs(lines[i].y - it.y) <= tol) { line = lines[i]; break; }
      }
      if (!line) { line = { y: it.y, h: it.h, items: [] }; lines.push(line); }
      line.items.push(it);
    }
    lines.sort((a, b) => a.y - b.y);
    for (const ln of lines) {
      ln.items.sort((a, b) => a.x - b.x);
      const segs = [];
      let cur = null;
      for (const it of ln.items) {
        const h = Math.max(4, it.h);
        if (cur) {
          const gap = it.x - (cur.x + cur.w);
          if (gap < 0.12 * h) { cur.t += it.s; cur.w = it.x + it.w - cur.x; continue; }
          if (gap < 0.9 * h) { cur.t += ' ' + it.s; cur.w = it.x + it.w - cur.x; continue; }
        }
        cur = { x: it.x, w: it.w, t: it.s, y: ln.y, h: it.h };
        segs.push(cur);
      }
      segs.forEach(s => { s.t = s.t.replace(/\s+/g, ' ').trim(); });
      ln.segs = segs.filter(s => s.t);
      ln.text = ln.segs.map(s => s.t).join('   ');
    }
    return lines.filter(l => l.segs.length);
  }

  X.readPdf = async function (pdfjsLib, data) {
    const pdf = await pdfjsLib.getDocument({ data, isEvalSupported: false, disableFontFace: true }).promise;
    const pages = [];
    let chars = 0;
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const t = pdfjsLib.Util.transform(vp.transform, it.transform);
        const fh = Math.hypot(t[2], t[3]) || it.height || 8;
        // ancho del fragmento en espacio de dispositivo
        const scaleX = Math.hypot(t[0], t[1]) / (Math.hypot(it.transform[0], it.transform[1]) || 1);
        items.push({ s: it.str, x: t[4], y: t[5], w: (it.width || 0) * (scaleX || 1), h: fh });
        chars += it.str.trim().length;
      }
      pages.push({ lines: buildLines(items), width: vp.width, height: vp.height });
    }
    return finishDoc({ kind: 'pdf', pages, chars });
  };

  X.readDocx = async function (mammoth, data) {
    const input = (typeof Buffer !== 'undefined' && Buffer.isBuffer && Buffer.isBuffer(data)) ? { buffer: data } : { arrayBuffer: data };
    const r = await mammoth.extractRawText(input);
    return X.fromText(r.value, 'docx');
  };

  X.fromText = function (text, kind) {
    const lines = String(text || '').replace(/\r/g, '').split('\n')
      .map(t => t.replace(/\t+/g, '   ').replace(/[ \u00a0]+$/g, ''))
      .filter(t => t.trim())
      .map((t, i) => ({ y: i, text: t.trim(), segs: t.trim().split(/\s{3,}/).map(s => ({ t: s.trim(), x: null })) }));
    return finishDoc({ kind: kind || 'texto', pages: [{ lines }], chars: String(text || '').replace(/\s/g, '').length });
  };

  function finishDoc(doc) {
    doc.lines = [];
    doc.pages.forEach((p, i) => p.lines.forEach(l => { l.page = i; doc.lines.push(l); }));
    doc.text = doc.lines.map(l => l.text).join('\n');
    doc.flat = doc.lines.map(l => l.text).join(' ').replace(/\s+/g, ' ');
    doc.N = strip(doc.flat).toUpperCase();
    doc.mapOK = doc.N.length === doc.flat.length;
    doc.hasText = doc.chars > 40;
    return doc;
  }

  // ------------------------------------------------------------------
  // 2. PARES ETIQUETA -> VALOR (tablas de mediciones)
  // ------------------------------------------------------------------
  // Devuelve un índice:  "GRUPO > ETIQUETA"  -> [{label, group, raw, v, unit}]
  X.measurements = function (doc) {
    const idx = {};
    const add = (group, label, raw, line) => {
      label = label.replace(/[:\s]+$/, '').trim();
      if (!label || label.length > 60) return;
      const m = String(raw).replace(/\u2212/g, '-').match(/^([<>≤≥]?\s*-?\d+(?:[.,]\d+)?)\s*(.*)$/);
      if (!m) return;
      const rec = { label, group: group || '', raw: String(raw).trim(), v: num(m[1]), unit: (m[2] || '').trim(), ev: (group ? group + ' › ' : '') + label + ': ' + String(raw).trim(), page: line.page };
      const keys = [keyNorm(label)];
      if (group) keys.unshift(keyNorm(group) + ' > ' + keyNorm(label));
      keys.forEach(k => { (idx[k] = idx[k] || []).push(rec); });
    };
    doc.pages.forEach((page, pi) => {
      const open = []; // grupos abiertos: {x, t}
      page.lines.forEach(line => {
        const segs = line.segs;
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          if (isNumStart(s.t)) continue;
          const next = segs[i + 1];
          const isPair = next && isNumStart(next.t);
          // ¿la etiqueta contiene su propio valor? ("Masa VI 328 g")
          let inlineLabel = null, inlineVal = null;
          if (!isPair) {
            const mm = s.t.match(/^(.*?[A-Za-zÁÉÍÓÚáéíóúñÑ)\]%])\s*[:=]?\s+(-?\d+(?:[.,]\d+)?\s*[A-Za-zµ%²³/°.\-]*(?:\/[A-Za-z²]+)?)$/);
            if (mm && mm[1].length >= 2) { inlineLabel = mm[1]; inlineVal = mm[2]; }
          }
          if (s.x != null) {
            // cerrar grupos de la misma columna (mismo nivel o más profundos)
            for (let g = open.length - 1; g >= 0; g--) {
              if (open[g].x >= s.x - 2 && open[g].x <= s.x + 30) open.splice(g, 1);
            }
          }
          let group = '';
          if (s.x != null) {
            let best = null;
            open.forEach(g => { if (g.x < s.x - 3 && g.x > s.x - 26 && (!best || g.x > best.x)) best = g; });
            if (best) group = best.t;
          }
          if (isPair) { add(group, s.t, next.t, line); i++; }
          else if (inlineLabel) { add(group, inlineLabel, inlineVal, line); }
          else if (s.x != null && s.t.length <= 40 && !/:/.test(s.t) && !/^(2D|MODO M|M-MODE|DOPPLER|DOPPLER TISULAR|MEDICIONES)$/i.test(strip(s.t).trim())) { open.push({ x: s.x, t: s.t }); }
        }
      });
    });
    return idx;
  };

  // Busca la primera medición cuya clave coincide con alguna de las expresiones
  function meas(M, patterns, opts) {
    opts = opts || {};
    for (const p of patterns) {
      const rx = p instanceof RegExp ? p : new RegExp('^' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
      for (const k of Object.keys(M)) {
        if (rx.test(k)) {
          const r = M[k][0];
          if (r && r.v != null) return r;
        }
      }
    }
    return null;
  }

  // ------------------------------------------------------------------
  // 3. CÁLCULOS CLÍNICOS
  // ------------------------------------------------------------------
  const calc = {};
  calc.imc = (peso, talla) => (peso > 0 && talla > 0) ? round(peso / Math.pow(talla / 100, 2), 1) : null;
  // Mosteller
  calc.sc = (peso, talla) => (peso > 0 && talla > 0) ? round(Math.sqrt(peso * talla / 3600), 2) : null;
  // CKD-EPI 2021 (sin raza)
  calc.ckdepi = (creat, edad, sexo) => {
    if (!(creat > 0) || !(edad > 0) || !sexo) return null;
    const f = /^F/i.test(sexo);
    const k = f ? 0.7 : 0.9, a = f ? -0.241 : -0.302;
    const r = creat / k;
    let v = 142 * Math.pow(Math.min(r, 1), a) * Math.pow(Math.max(r, 1), -1.2) * Math.pow(0.9938, edad);
    if (f) v *= 1.012;
    return round(v, 0);
  };
  calc.edad = (fnac, ref) => {
    if (!fnac) return null;
    const a = new Date(fnac + 'T12:00:00'), b = ref ? new Date(ref + 'T12:00:00') : new Date();
    if (isNaN(a) || isNaN(b)) return null;
    let e = b.getFullYear() - a.getFullYear();
    if (b.getMonth() < a.getMonth() || (b.getMonth() === a.getMonth() && b.getDate() < a.getDate())) e--;
    return e >= 0 && e < 120 ? e : null;
  };
  calc.tipoValvula = name => {
    const n = N(name);
    if (!n) return null;
    if (/SAPIEN|MYVAL/.test(n)) return 'BALÓN EXPANDIBLE';
    if (/LOTUS/.test(n)) return 'MECÁNICAMENTE EXPANDIBLE';
    if (/EVOLUT|COREVALVE|ACURATE|NAVITOR|PORTICO|HYDRA|ALLEGRA|VITAFLOW|JENAVALVE/.test(n)) return 'AUTOEXPANDIBLE';
    return null;
  };
  // VARC-3: mismatch según área efectiva indexada (umbral menor si IMC >= 30)
  calc.mismatch = (avai, imc) => {
    if (!(avai > 0)) return null;
    const obeso = imc >= 30;
    const sev = obeso ? 0.55 : 0.65, mod = obeso ? 0.70 : 0.85;
    if (avai <= sev) return 'SEVERO';
    if (avai <= mod) return 'MODERADO';
    return 'NO';
  };
  // KDIGO / VARC-3: aumento >= 0.3 mg/dL o >= 1.5 veces la basal
  calc.lra = (basal, post) => {
    if (!(basal > 0) || !(post > 0)) return null;
    return (post - basal >= 0.3 || post / basal >= 1.5) ? 'SI' : 'NO';
  };
  calc.aha = (vmax, gm, ava, fevi) => {
    if (vmax >= 4 || gm >= 40) return 'D1 · EA grave alto gradiente';
    if (ava != null && ava <= 1 && fevi != null) {
      return fevi < 50 ? 'D2 · EA grave bajo flujo/bajo gradiente, FEVI reducida' : 'D3 · EA grave bajo gradiente, FEVI conservada (paradójica)';
    }
    if (vmax >= 3 || gm >= 20) return 'B · EA progresiva';
    return null;
  };
  X.calc = calc;

  // ------------------------------------------------------------------
  // Utilidades para propuestas
  // ------------------------------------------------------------------
  function P(v, conf, ev, extra) {
    if (v == null || v === '' || (typeof v === 'number' && !isFinite(v))) return null;
    return Object.assign({ v, conf, ev: ev ? String(ev).replace(/\s+/g, ' ').trim().slice(0, 220) : '' }, extra || {});
  }
  // Primer valor disponible; los demás quedan como alternativas
  function pick(cands, tol) {
    const c = cands.filter(Boolean);
    if (!c.length) return null;
    const main = Object.assign({}, c[0]);
    const alt = [];
    c.slice(1).forEach(o => {
      const differs = typeof main.v === 'number' && typeof o.v === 'number'
        ? Math.abs(main.v - o.v) > (tol != null ? tol : Math.max(0.01, Math.abs(main.v) * 0.03))
        : N(main.v) !== N(o.v);
      if (differs && !alt.some(a => a.v === o.v)) alt.push({ v: o.v, ev: o.ev });
    });
    if (alt.length) main.alt = alt;
    return main;
  }
  // Busca en el texto normalizado (sin acentos, mayúsculas) y devuelve evidencia
  function rx(docN, re, group) {
    const m = docN.match(re);
    if (!m) return null;
    const i = m.index;
    return { m, val: m[group || 1], ev: docN.slice(Math.max(0, i - 25), Math.min(docN.length, i + m[0].length + 25)) };
  }
  // Recupera mayúsculas/acentos originales de un fragmento hallado en el texto normalizado
  function original(doc, frag) {
    if (!doc.mapOK || !frag) return frag;
    const i = doc.N.indexOf(frag);
    return i >= 0 ? doc.flat.substr(i, frag.length) : frag;
  }
  const unitConv = {
    toMs(v, unit) { return /^s$/i.test(unit) ? v * 1000 : v; },
    toMps(v, unit) { return /cm/i.test(unit) || v > 20 ? round(v / 100, 2) : v; },
    toMm(v, unit) { return /cm/i.test(unit) ? round(v * 10, 1) : v; },
    toCm(v, unit) { return /mm/i.test(unit) ? round(v / 10, 2) : v; }
  };

  // Datos de identificación presentes en casi todos los reportes
  function identidad(doc) {
    const T = doc.N, out = {};
    let r;
    // Expediente / registro / ID
    r = rx(T, /(?:NO\.?\s*(?:DE\s*)?EXPEDIENTE|EXPEDIENTE|REGISTRO|ID DEL PACIENTE|PID|N[°º]\s*EXP\.?)\s*[:#]?\s*([0-9]{1,7}\s*-\s*[0-9]{2}\b)/);
    if (r) out.expediente = P(r.val.replace(/\s/g, ''), 'alta', r.ev);
    // Nombre
    r = rx(T, /NOMBRE (?:DEL )?PACIENTE\s*:?\s*([A-ZÑ ,.]{5,60}?)(?=\s{1,}(?:NO\.|EDAD|PROCEDENCIA|REGISTRO|EXPEDIENTE|SEXO)|$)/);
    if (r) out.nombre = P(r.val.trim(), 'media', r.ev);
    if (!out.nombre) {
      // Eco: primera línea "APELLIDO, NOMBRE" tras "Datos de filiación"
      const i = doc.lines.findIndex(l => /FILIACION/.test(N(l.text)));
      if (i >= 0 && doc.lines[i + 1]) {
        const seg = doc.lines[i + 1].segs[0].t;
        const mm = seg.match(/^([A-ZÁÉÍÓÚÑ' \-]+),\s*([A-ZÁÉÍÓÚÑ' \-]+)$/i);
        if (mm) out.nombre = P(mm[2].trim() + ' ' + mm[1].trim(), 'media', seg);
      }
    }
    if (!out.nombre) {
      // EKG BTL: primer renglón con el nombre antes de "PID:"
      const i = doc.lines.findIndex(l => /\bPID\s*:/.test(N(l.text)));
      if (i > 0) out.nombre = P(doc.lines[i - 1].segs[0].t, 'baja', doc.lines[i - 1].text);
    }
    r = rx(T, /SEXO\s*:?\s*(FEMENINO|MASCULINO|F|M)\b/) || rx(T, /\b(FEMENINO|MASCULINO)\b/);
    if (r) out.sexo = P(r.val[0], 'alta', r.ev);
    r = rx(T, /FECHA (?:DE )?NACIM[A-Z.]*\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
    if (r) out.fecha_nac = P(fecha(r.val), 'alta', r.ev);
    r = rx(T, /EDAD\s*:?\s*(\d{1,3})\s*(?:A\b|ANOS)/);
    if (r) out.edad = P(+r.val, 'media', r.ev);
    // Peso y talla
    r = rx(T, /PESO\s*:?\s*(\d{2,3}(?:[.,]\d+)?)\s*KG(?:\s*(\d{1,3})\s*G\b)?/);
    if (r) {
      let v = num(r.m[1]);
      if (r.m[2] && !/[.,]/.test(r.m[1])) v += num(r.m[2]) / 1000;
      out.peso = P(round(v, 1), 'media', r.ev);
    }
    r = rx(T, /(?:TALLA|ESTATURA)\s*:?\s*(\d{3}(?:[.,]\d+)?|\d[.,]\d{2})\s*(CM|M)?\b/);
    if (r) { let v = num(r.val); if (v < 3) v *= 100; out.talla = P(round(v, 0), 'media', r.ev); }
    r = rx(T, /(?:ASC|SC|SUPERFICIE CORPORAL)\s*:?\s*(\d[.,]\d{1,2})\s*M/);
    if (r) out.asc = P(num(r.val), 'media', r.ev);
    return out;
  }

  // ------------------------------------------------------------------
  // 4. PARSERS
  // ------------------------------------------------------------------
  const parsers = {};

  // ---------------- ECOCARDIOGRAMA ----------------
  parsers.eco = function (doc, ctx) {
    const M = X.measurements(doc), T = doc.N, v = {}, warn = [];
    const id = identidad(doc);
    const conclIdx = T.search(/\b1\.\s*VENTRICULO|CONCLUSI|HALLAZGOS|INTERPRETACION|COMENTARIO/);
    const narr = conclIdx >= 0 ? T.slice(conclIdx) : T; // texto del médico
    const mv = (pats) => { const r = meas(M, pats); return r ? r : null; };
    const fromM = (r, conv, conf) => r ? P(conv ? conv(r.v, r.unit) : r.v, conf || 'alta', 'Tabla › ' + r.ev) : null;
    const fromR = (re, conv, conf, g) => { const r = rx(narr, re, g); return r ? P(conv ? conv(num(r.val), r.m) : num(r.val), conf || 'media', 'Informe › …' + r.ev + '…') : null; };

    let r = rx(T, /(?:FECHA DEL ESTUDIO|FECHA DEL\s+ESTUDIO|ESTUDIO)\s*:\s*(\d{1,2}\/\d{1,2}\/\d{4})/) || rx(T, /FECHA\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
    if (r) v.fecha = P(fecha(r.val), 'alta', r.ev);

    // FEVI: conclusión del médico > biplano > Simpson > 4C > Teichholz
    v.fevi = pick([
      fromR(/(?:FRACCION DE EYECCION|FEVI|FE VI)\s*(?:DEL VI\s*)?(?:DEL|DE|:|=)?\s*(\d{1,2}(?:[.,]\d)?)\s*%/),
      fromM(mv(['FE (BP)', 'FE BIPLANO', /^FE \(?SIMPSON/, /^FE \(?MOD/, 'FEVI'])),
      fromM(mv(['FE (A4CAM)', 'FE (A4C)']), null, 'media'),
      fromM(mv(['FE (MM-TEICH)', 'FE (2D-TEICH)', /^FE/]), null, 'baja')
    ], 3);

    // V máxima aórtica (m/s)
    v.vmax = pick([
      fromR(/VELOCIDAD (?:MAXIMA|PICO)\s*(?:DE|DEL|:)?\s*(\d+(?:[.,]\d+)?)\s*(M\/S|CM\/S|M\/SEG)/, (x, m) => /CM/.test(m[2]) ? round(x / 100, 2) : x),
      fromM(mv(['VMAX VAO > VMAX', 'VAO > VMAX', /^VMAX VA(O)?$/, /^V(EL)? ?MAX (VAO|AO|AORTICA)/, /^AV VMAX/]), unitConv.toMps)
    ], 0.1);

    // Gradiente medio
    v.gm = pick([
      fromR(/GRADIENTE MEDIO\s*(?:MAXIMO\s*)?(?:DE|DEL|:)?\s*(\d+(?:[.,]\d+)?)\s*MM\s*HG/),
      fromM(mv(['IVT VAO > GP MEDIO', 'VAO > GP MEDIO', /^GP MEDIO (VAO|AO)/, /^AV (MEAN PG|GP MEDIO)/, /^GRAD(IENTE)? MEDIO (VAO|AO)/]))
    ], 2);

    // Área valvular aórtica (ecuación de continuidad IVT preferida)
    v.ava = pick([
      fromM(mv(['AVAO (IVT)', 'AVA (IVT)', 'AVAO (VTI)', /^AVA ?\(?CONT/])),
      fromR(/AREA VALVULAR(?: AORTICA)?\s*(?:CALCULADA\s*)?(?:POR\s*[A-Z ]{3,25}\s*)?(?:DE|DEL|:)?\s*(\d[.,]\d{1,2})\s*CM/),
      fromM(mv(['AVAO (VMAX)', 'AVAO (VMÁX)', /^AVAO PLANIM/, /^AVA/]), null, 'media')
    ], 0.05);

    // Área indexada: tabla > cálculo con ASC
    const asc = (id.asc && id.asc.v) || (ctx && num(ctx.sc));
    const avaiM = mv(['AVAO (IVT)/ASC', 'AVAO/ASC', /^AVA(O)? ?(\(IVT\))? ?\/ ?ASC/, /^AVAI/, /INDEXAD/]);
    v.avai = pick([
      fromM(avaiM),
      v.ava && asc ? P(round(v.ava.v / asc, 2), 'media', 'Calculada: AVA ' + v.ava.v + ' / ASC ' + asc) : null
    ], 0.03);

    // Strain longitudinal global
    v.strain = pick([
      fromR(/(?:STRAIN LONGITUDINAL GLOBAL|STRAIN GLOBAL|STRAIN|SLG|GLS)\s*(?:DEL VI\s*)?(?:DE|:|=)?\s*(-?\s?\d+(?:[.,]\d+)?)\s*%/, x => x > 0 ? -x : x),
      fromM(mv([/^(GLS|SLG|STRAIN)/]), x => x > 0 ? -x : x)
    ], 1);

    // Diámetro del TSVI (cm)
    v.dtsvi = pick([
      fromM(mv(['DIAM TSVI', 'DIÁM TSVI', 'TSVI DIAM', /^DIAM(ETRO)? ?TSVI/, /^LVOT ?D/]), unitConv.toCm),
      fromR(/TRACTO DE SALIDA (?:DEL VI|DEL VENTRICULO IZQUIERDO)?\s*(?:DE|:)?\s*(\d+(?:[.,]\d+)?)\s*(MM|CM)/, (x, m) => /MM/.test(m[2]) ? round(x / 10, 2) : x)
    ], 0.1);

    // Grosor parietal relativo: informado > calculado (2D, luego modo M)
    const divi2d = mv(['DIVI D (2D)']), ppvi2d = mv(['PPVI D (2D)']);
    const diviMM = mv(['DIVI D (MM)']), ppviMM = mv(['PPVI D (MM)']);
    v.gpr = pick([
      fromR(/(?:GROSOR PARIETAL RELATIVO|GPR)\s*(?:DE|:|=)?\s*(0[.,]\d{1,2})/),
      fromM(mv([/^(GPR|RWT|GROSOR PARIETAL)/])),
      divi2d && ppvi2d ? P(round(2 * ppvi2d.v / divi2d.v, 2), 'media', 'Calculado 2×PPVI d (' + ppvi2d.v + ') / DIVI d (' + divi2d.v + ') [2D]') : null,
      diviMM && ppviMM ? P(round(2 * ppviMM.v / diviMM.v, 2), 'media', 'Calculado 2×PPVI d (' + ppviMM.v + ') / DIVI d (' + diviMM.v + ') [modo M]') : null
    ], 0.04);

    // Masa VI (g)
    v.masa = pick([
      fromM(mv(['MASA VI (CUBICO)', 'MASA VI', /^MASA VI ?\(ASE/, /^MASA VI/, /^LV MASS/])),
      fromR(/MASA (?:VENTRICULAR )?(?:DEL VI\s*)?(?:DE|:)?\s*(\d{2,3}(?:[.,]\d+)?)\s*(?:G|GR)\b/)
    ], 5);

    // TAPSE (mm) – tolera dictado "TAP C DE 25 MM"
    v.tapse = pick([
      fromR(/\bTAP\s*[SC]?\s*E?\s*(?:DE|:|=)?\s*(\d{1,2}(?:[.,]\d+)?)\s*(MM|CM)/, (x, m) => /CM/.test(m[2]) ? round(x * 10, 1) : x),
      fromM(mv(['ESPAT', 'TAPSE', /^ESPAT/, /^TAPSE/]), unitConv.toMm)
    ], 1.5);

    // Onda S' del VD (cm/s)
    v.onda_s = pick([
      fromR(/ONDA S['´`]?\s*(?:DEL VD\s*|TRICUSPIDEA\s*)?(?:DE|:|=)?\s*(\d{1,2}(?:[.,]\d+)?)\s*CM\/S/),
      fromM(mv(['VEL S VD > VEL', /^VEL S['´]? ?VD/, /^S['´]? ?(VD|TRIC)/, /^ONDA S/]))
    ], 1);

    // Fracción de acortamiento (%): modo M > 2D
    v.fac = pick([
      fromR(/FRACCION DE ACORTAMIENTO\s*(?:DE|DEL|:)?\s*(\d{1,2}(?:[.,]\d+)?)\s*%/),
      fromM(mv(['AF (MM-TEICH)', 'AF (MM-CUBICO)', /^FS ?\(MM/, /^AF \(MM/])),
      fromM(mv(['AF (2D-TEICH)', /^AF/, /^FS/]), null, 'media')
    ], 1);

    // Insuficiencia aórtica (tolera "INSUFICIENCIA AL VOLAR AORTICA LEVE")
    r = rx(narr, /INSUFICIENCIA[A-Z ]{0,18}AORTICA\s*,?\s*(TRIVIAL|LEVE|LIGERA|MODERADA A SEVERA|MODERADA|SEVERA|GRAVE)/);
    if (r) v.insuf_ao = P(r.val, 'media', r.ev);
    else if (/SIN INSUFICIENCIA AORTICA|NO (SE OBSERVA )?INSUFICIENCIA AORTICA/.test(narr)) v.insuf_ao = P('NO', 'media', 'Sin insuficiencia aórtica');

    // Trombo
    if (/NO SE (OBSERVAN|OBSERVA|EVIDENCIAN?) TROMBOS?|SIN (EVIDENCIA DE )?TROMBOS?|AUSENCIA DE TROMBOS?/.test(narr)) v.trombo = P('NO', 'media', 'No se observan trombos');
    else if (/TROMBO/.test(narr)) v.trombo = P('SI', 'baja', 'Menciona trombo: verificar');

    // Fuga paravalvular (post-TAVI)
    r = rx(narr, /FUGA (?:PARA ?VALVULAR|PERIVALVULAR|PARAPROTESICA)\s*,?\s*(TRIVIAL|MINIMA|LEVE|LIGERA|MODERADA|SEVERA|GRAVE)?/);
    if (r) v.fuga_pv = P(r.val ? 'SI: ' + r.val : 'SI', 'media', r.ev);
    else if (/SIN FUGAS?|NO SE (OBSERVAN|OBSERVA|EVIDENCIA) FUGAS?|SIN (EVIDENCIA DE )?FUGA/.test(narr)) v.fuga_pv = P('NO', 'media', 'Sin fugas');

    // Conclusión -> diagnóstico
    r = rx(T, /CONCLUSI[OÓ]N(?:ES)?\s*:?\s*(.{8,160}?)(?=\s*(?:FIRMA|NOMBRE|ATENTAMENTE|$))/);
    if (r) v.conclusion = P(original(doc, r.val.trim()), 'media', r.ev);

    // Sugerencias calculadas
    const fevi = v.fevi && v.fevi.v, vmax = v.vmax && v.vmax.v, gm = v.gm && v.gm.v, ava = v.ava && v.ava.v;
    const aha = calc.aha(vmax, gm, ava, fevi);
    if (aha) v.aha = P(aha, 'baja', 'Sugerida por cifras (Vmáx ' + (vmax || '—') + ' m/s, GM ' + (gm || '—') + ' mmHg, AVA ' + (ava || '—') + ' cm²). Confirmar con síntomas.');
    const imc = ctx && num(ctx.imc);
    const mm = v.avai ? calc.mismatch(v.avai.v, imc) : null;
    if (mm) v.mismatch = P(mm, 'baja', 'VARC-3 con AVAi ' + v.avai.v + (imc ? ' e IMC ' + imc : ' (IMC no disponible)'));

    const difs = ['fevi', 'vmax', 'gm', 'tapse', 'onda_s'].filter(k => v[k] && v[k].alt && /Informe/.test(v[k].ev))
      .map(k => nombreCampo(k) + ' ' + v[k].v + ' vs ' + v[k].alt.map(a => a.v).join(' / '));
    if (difs.length) warn.push('Las conclusiones del médico difieren de la tabla automática del equipo en: ' + difs.join(' · ') + '. Se propone el valor de las conclusiones; las otras cifras aparecen como alternativas.');
    return { tipo: 'eco', id, v, warn };
  };

  // ---------------- ELECTROCARDIOGRAMA ----------------
  parsers.ekg = function (doc) {
    const M = X.measurements(doc), T = doc.N, v = {}, warn = [];
    const id = identidad(doc);
    const g = (pats, re, conv) => {
      const r = meas(M, pats);
      if (r) return P(conv ? conv(r.v, r.unit) : r.v, 'alta', r.ev);
      const q = re ? rx(T, re) : null;
      return q ? P(conv ? conv(num(q.val), q.m[2] || '') : num(q.val), 'media', q.ev) : null;
    };
    let r = rx(T, /(?:GUARDADO|FECHA|ADQUIRIDO|ACQUIRED)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/);
    if (r) v.fecha = P(fecha(r.val), 'alta', r.ev);
    v.fc = g(['FC', 'FRECUENCIA', /^(FC|HR|VENT\.? RATE|FRECUENCIA)/], /\b(?:FC|HR|FRECUENCIA CARDIACA|VENT\.? RATE)\s*:?\s*(\d{2,3})\s*(LPM|BPM|X)/);
    v.pr = g(['PQ (PR)', 'PR', /^(PR|PQ)( INT| INTERVAL| \(PR\))?$/], /\b(?:PR|PQ)(?: INT\.?| INTERVAL)?\s*:?\s*(\d{2,3})\s*(MS)/, unitConv.toMs);
    v.qrs = g(['QRS', /^QRS( DUR| D| DURATION)?$/], /\bQRS(?:D| DUR\.?| DURATION)?\s*:?\s*(\d{2,3})\s*(MS)/, unitConv.toMs);
    v.rr = g(['RR', /^RR( INT)?$/], /\bRR\s*:?\s*(\d{3,4})\s*(MS)/, unitConv.toMs);
    if (!v.rr && v.fc) v.rr = P(round(60000 / v.fc.v, 0), 'media', 'Calculado 60000 / FC ' + v.fc.v);

    // Interpretación (líneas con * o "interpretación")
    const interp = doc.lines.map(l => l.text).filter(t => /^\s*\*|INTERPRET|DIAGNOS|RITMO|BLOQUEO|HEMIBLOQUEO/i.test(strip(t))).join(' · ');
    const I = N(interp || T);
    r = rx(I, /BLOQUEO (?:COMPLETO |INCOMPLETO )?(?:DE |DE LA )?RAMA (IZQUIERDA|DERECHA)(?: DEL HAZ DE HIS)?(?:\s*(INCOMPLETO|COMPLETO))?/);
    if (r) v.brhh = P(r.m[1] + (/INCOMPLETO/.test(r.m[0]) ? ' INCOMPLETO' : ''), 'media', r.ev);
    else if (/\bBRDHH|\bRBBB/.test(I)) v.brhh = P('DERECHA', 'media', 'BRDHH');
    else if (/\bBRIHH|\bLBBB/.test(I)) v.brhh = P('IZQUIERDA', 'media', 'BRIHH');
    else v.brhh = P('NO', 'baja', 'No se menciona bloqueo de rama');
    r = rx(I, /(?:HEMIBLOQUEO|BLOQUEO FASCICULAR) (ANTERIOR|POSTERIOR)(?: IZQUIERDO)?/);
    if (r) v.bfhh = P(r.m[1] + ' IZQUIERDO', 'media', r.ev);
    else if (/\bLAFB|\bHBAI\b/.test(I)) v.bfhh = P('ANTERIOR IZQUIERDO', 'media', 'HBAI');
    else v.bfhh = P('NO', 'baja', 'No se menciona bloqueo fascicular');
    r = rx(I, /BLOQUEO (?:AV|AURICULOVENTRICULAR|A-V)\s*(?:DE\s*)?(PRIMER|1ER|1|SEGUNDO|2DO|2|TERCER|3ER|3|COMPLETO|ALTO GRADO)/);
    if (r) {
      const gr = r.m[1];
      const val = /PRIMER|1/.test(gr) ? '1ER GRADO' : /SEGUNDO|2/.test(gr) ? (/MOBITZ\s*(II|2)/.test(I) ? '2DO GRADO MOBITZ II' : '2DO GRADO MOBITZ I') : 'COMPLETO';
      v.bav = P(val, 'media', r.ev);
    } else if (v.pr && v.pr.v > 200) v.bav = P('1ER GRADO', 'media', 'PR ' + v.pr.v + ' ms (> 200 ms)');
    else if (v.pr) v.bav = P('NO', 'media', 'PR ' + v.pr.v + ' ms, sin mención de bloqueo AV');
    // Ritmo / interpretación resumida
    const rit = doc.lines.map(l => l.segs.map(s => s.t)).flat().filter(t => /^\*/.test(t)).map(t => t.replace(/^\*\s*/, '').trim()).filter(t => !/SUGERENCIA|APROBAD/i.test(strip(t)));
    if (rit.length) v.ritmo = P(rit.join('; '), 'baja', 'Interpretación automática del equipo (no validada por médico)');
    if (/IA NO APROBADAS|NO APROBADAS POR UN|INTERPRETACION AUTOMATICA|UNCONFIRMED/.test(T)) warn.push('La interpretación del EKG es automática (no validada por médico): verifique bloqueos y ritmo.');
    return { tipo: 'ekg', id, v, warn };
  };

  // ---------------- LABORATORIO ----------------
  const ANALITOS = [
    ['hb', ['HEMOGLOBINA', 'HGB', 'HB']],
    ['hto', ['HEMATOCRITO', 'HCT', 'HTO']],
    ['gb', ['GLOBULOS BLANCOS', 'LEUCOCITOS', 'RECUENTO DE LEUCOCITOS', 'WBC', 'GB']],
    ['plaq', ['PLAQUETAS', 'RECUENTO DE PLAQUETAS', 'PLT']],
    ['na', ['SODIO', 'SODIO SERICO', 'NA', 'NA+']],
    ['k', ['POTASIO', 'POTASIO SERICO', 'K', 'K+']],
    ['creat', ['CREATININA', 'CREATININA SERICA', 'CREATININA EN SANGRE']],
    ['nu', ['NITROGENO UREICO', 'NITROGENO UREICO EN SANGRE', 'BUN', 'NU']],
    ['glucosa', ['GLUCOSA', 'GLUCOSA EN AYUNAS', 'GLUCOSA SERICA', 'GLICEMIA', 'GLUCOSA PRE PRANDIAL']],
    ['col', ['COLESTEROL TOTAL', 'COLESTEROL']],
    ['ldl', ['COLESTEROL LDL', 'LDL', 'LDL COLESTEROL', 'COLESTEROL DE BAJA DENSIDAD', 'COLESTEROL LDL CALCULADO', 'LDL-C']],
    ['tp', ['TIEMPO DE PROTROMBINA', 'TP', 'TIEMPO DE PROTROMBINA TP', 'PT']],
    ['ttp', ['TIEMPO DE TROMBOPLASTINA PARCIAL', 'TIEMPO PARCIAL DE TROMBOPLASTINA', 'TIEMPO DE TROMBOPLASTINA PARCIAL ACTIVADO', 'TPT', 'TTP', 'TTPA', 'APTT']],
    ['inr', ['INR', 'TP INR']],
    ['ntprobnp', ['PEPTIDOS NATRIURETICOS PRO BNP', 'PEPTIDOS NATRIURETICOS', 'NT-PROBNP', 'NT PROBNP', 'PRO BNP', 'PROBNP', 'NTPROBNP']],
    ['albumina', ['ALBUMINA', 'ALBUMINA SERICA']],
    ['tfg_lab', ['FILTRADO GLOMERULAR', 'TASA DE FILTRACION GLOMERULAR', 'TFG', 'TFGE']]
  ];
  const labKeyName = s => N(s).replace(/\(([^)]*)\)/g, ' $1 ').replace(/[^A-Z0-9+\- ]/g, ' ').replace(/\s+/g, ' ').trim();
  function analito(name) {
    const n = labKeyName(name);
    if (!n || n.length > 60) return null;
    for (const [k, al] of ANALITOS) {
      for (const a of al) {
        if (n === a) return k;
        if (a.length >= 8 && n.startsWith(a + ' ') && !/HDL|VLDL|LDL|INDIRECT|DIRECT|ORINA|URIN|%|#/.test(n.slice(a.length))) return k;
      }
    }
    return null;
  }
  parsers.lab = function (doc, ctx) {
    const v = {}, warn = [], found = {};
    const id = identidad(doc);
    let pending = [], blockKey = null, blockName = '', waitNum = false;
    const lines = doc.lines;
    const push = (k, val, unit, ev) => { const rec = { k, v: val, unit: unit || '', ev, fecha: null }; pending.push(rec); (found[k] = found[k] || []).push(rec); };
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i], segs = L.segs.map(s => s.t), t = N(L.text);
      const fr = t.match(/FECHA DE RESULTADO\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/) || (/VALIDADO/.test(t) && t.match(/(\d{1,2}\/\d{1,2}\/\d{4})/));
      if (fr) { const f = fecha(fr[1]); pending.forEach(p => { p.fecha = f; }); pending = []; blockKey = null; waitNum = false; continue; }
      // Fila de tabla: NOMBRE  valor  unidad  rango
      const k0 = analito(segs[0]);
      if (k0 && segs[1] && isNumStart(segs[1]) && !/ESTADO RESULTADO/.test(t)) {
        push(k0, num(segs[1]), (segs[2] && !isNumStart(segs[2])) ? segs[2] : '', segs.slice(0, 3).join('  '));
        continue;
      }
      // "CREATININA 0.36 mg/dL" en un solo segmento
      const one = segs[0].match(/^(.+?)\s+(-?\d+(?:[.,]\d+)?)\s*([a-zA-Zµ%/³⁶0-9.]*)$/);
      if (one && analito(one[1]) && !/ESTADO RESULTADO/.test(t)) { push(analito(one[1]), num(one[2]), one[3], segs[0]); continue; }
      // Encabezado de bloque de un solo analito: "CALCIO  Estado Resultado: …"
      if (k0 && /ESTADO RESULTADO|TIPO DE MUESTRA/.test(t)) { blockKey = k0; blockName = segs[0]; waitNum = true; continue; }
      if (!k0 && /ESTADO RESULTADO|TIPO DE MUESTRA/.test(t)) { blockKey = null; waitNum = false; continue; }
      if (waitNum && blockKey && isNumStart(segs[0])) {
        push(blockKey, num(segs[0]), (segs[1] && !isNumStart(segs[1])) ? segs[1] : '', blockName + ' › ' + segs.slice(0, 3).join('  '));
        waitNum = false; blockKey = null;
      }
    }
    const fSol = rx(doc.N, /FECHA DE (?:SOLICITUD|TOMA|MUESTRA|EMISION)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
    const fechaDoc = fSol ? fecha(fSol.val) : null;
    let fechaMax = null;
    Object.keys(found).forEach(k => {
      // si hay varias determinaciones: la más reciente
      const arr = found[k].slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
      const best = arr[0];
      let val = best.v;
      const unit = best.unit;
      if (k === 'gb' && (/10\s*E?\s*[³3]|10\^3|X\s*10|K\/|MIL/i.test(unit) || val < 200)) val = round(val * 1000, 0);
      if (k === 'plaq' && (/10\s*E?\s*[³3]|10\^3|X\s*10|K\/|MIL/i.test(unit) || val < 2000)) val = round(val * 1000, 0);
      const ev = best.ev + (best.fecha ? ' (' + best.fecha.split('-').reverse().join('/') + ')' : '');
      v[k] = P(val, 'alta', ev, arr.length > 1 ? { alt: arr.slice(1).map(a => ({ v: a.v, ev: a.ev + (a.fecha ? ' (' + a.fecha + ')' : '') })) } : null);
      if (best.fecha && (!fechaMax || best.fecha > fechaMax)) fechaMax = best.fecha;
    });
    if (fechaMax || fechaDoc) v.fecha = P(fechaMax || fechaDoc, 'alta', fechaMax ? 'Fecha de resultado más reciente' : 'Fecha de solicitud');
    // TFG: siempre CKD-EPI 2021 con edad y sexo del expediente
    const edad = ctx && num(ctx.edad), sexo = (ctx && ctx.sexo) || (id.sexo && id.sexo.v);
    if (v.creat) {
      const g = calc.ckdepi(v.creat.v, edad, sexo);
      if (g != null) v.tfg = P(g, 'media', 'CKD-EPI 2021 · creatinina ' + v.creat.v + ' mg/dL, ' + edad + ' años, sexo ' + sexo + (v.tfg_lab ? ' (el laboratorio reporta ' + v.tfg_lab.v + ')' : ''));
      else warn.push('No se calculó TFG: falta edad o sexo en el expediente.');
      if (v.tfg_lab && g != null && Math.abs(v.tfg_lab.v - g) > 20) warn.push('La TFG que reporta el laboratorio (' + v.tfg_lab.v + ') difiere mucho de CKD-EPI 2021 (' + g + '). Se propone CKD-EPI.');
    }
    // LRA (solo tiene sentido en laboratorio post) – compara con la creatinina basal
    const basal = ctx && num(ctx.lab_pre_creat);
    if (v.creat && basal) {
      const l = calc.lra(basal, v.creat.v);
      if (l) v.lra = P(l, 'baja', 'Creatinina basal ' + basal + ' → ' + v.creat.v + ' mg/dL (criterio ≥0.3 mg/dL o ≥1.5×; verificar temporalidad ≤48 h–7 d)');
    }
    if (!Object.keys(found).length) warn.push('No se reconocieron analitos en el documento.');
    return { tipo: 'lab', id, v, warn };
  };

  // ---------------- ANGIOTAC ----------------
  parsers.tac = function (doc) {
    const T = doc.N, v = {}, warn = [];
    const id = identidad(doc);
    const paras = doc.lines.map(l => N(l.text));
    const para = re => paras.find(p => re.test(p)) || '';
    let r = rx(T, /FECHA (?:DE(?:L)? )?ESTUDIO\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/) || rx(T, /FECHA\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
    if (r) v.fecha = P(fecha(r.val), 'alta', r.ev);

    const pAn = para(/^ANILLO AORTICO/) || para(/ANILLO AORTICO.*DIAMETRO/);
    r = rx(pAn, /DIAMETRO (?:PROMEDIO )?DE\s*(\d{2}(?:[.,]\d+)?)\s*MM/) || rx(T, /ANILLO[^.]{0,60}?DIAMETRO (?:PROMEDIO )?DE\s*(\d{2}(?:[.,]\d+)?)\s*MM/);
    if (r) v.anillo = P(num(r.val), 'alta', r.ev);
    r = rx(pAn, /(?<!POR )PERIMETRO (?:DEL ANILLO )?DE\s*(\d+(?:[.,]\d+)?)\s*(CM|MM)/);
    if (r) v.perimetro = P(/CM/.test(r.m[2]) ? round(num(r.val) * 10, 1) : num(r.val), 'alta', r.ev);
    r = rx(pAn, /(?<!POR )AREA (?:DEL ANILLO )?DE\s*(\d+(?:[.,]\d+)?)\s*(CM2|CM²|MM2|MM²|CM)/);
    if (r) v.area_anillo = P(/CM/.test(r.m[2]) ? round(num(r.val) * 100, 0) : num(r.val), 'alta', r.ev);

    const pVal = para(/VALVULA AORTICA/) || T;
    r = rx(pVal, /VALVULA AORTICA\s*(TRIVALVA|TRICUSPIDE|BIVALVA|BICUSPIDE|UNIVALVA|UNICUSPIDE|CUADRIVALVA|CUADRICUSPIDE)/);
    if (r) {
      const m = r.val;
      v.morfologia = P(/TRI/.test(m) ? 'TRIVALVA' : /BI/.test(m) ? 'BIVALVA' : /UNI/.test(m) ? 'UNIVALVA' : 'CUADRIVALVA', 'alta', r.ev);
    }
    r = rx(pVal, /SIEVERS\s*(0|I{1,2}|1|2)\b([^,.;]{0,60})/);
    if (r) v.bicuspide = P(('SIEVERS ' + r.m[1] + (r.m[2] ? ', ' + r.m[2].trim() : '')).replace(/\s+/g, ' ').trim(), 'media', r.ev);
    else if (v.morfologia && v.morfologia.v === 'TRIVALVA') v.bicuspide = P('NO APLICA', 'media', 'Válvula trivalva');
    r = rx(T, /SCORE DE CALCIO\s+(?:DE\s+)?VALVULAR\s+(?:DE\s+)?(\d+(?:[.,]\d+)?)\s*UA/) || rx(T, /CALCIO VALVULAR[^0-9]{0,20}(\d+(?:[.,]\d+)?)\s*UA/);
    if (r) v.calcio_valv = P(num(r.val), 'alta', r.ev);
    r = rx(pVal, /AVA[O]?\s*(?:DE|:)?\s*(\d[.,]\d{1,2})\s*CM/) || rx(T, /AVA[O]?\s*(?:DE|:)?\s*(\d[.,]\d{1,2})\s*CM/);
    if (r) v.ava = P(num(r.val), 'alta', r.ev);
    r = rx(pVal, /INDEXAD[OA]\s*(?:DE|A)?\s*(\d[.,]\d{1,2})/) || rx(T, /AVA[O]?[^.]{0,40}INDEXAD[OA]\s*(?:DE|A)?\s*(\d[.,]\d{1,2})/);
    if (r) v.avai = P(num(r.val), 'alta', r.ev);

    // TSVI: lista de medidas ("Tracto de salida del VI: 27.7 x 21.6") > texto narrativo
    const tsviList = rx(T, /TRACTO DE SALIDA DEL VI\s*:\s*(\d+(?:[.,]\d+)?\s*X\s*\d+(?:[.,]\d+)?)/);
    const tsviNarr = rx(T, /TRACTO DE SALIDA DEL VI MIDE\s*(\d+(?:[.,]\d+)?\s*X\s*\d+(?:[.,]\d+)?)/);
    const fmt = s => s.replace(/\s*X\s*/, ' x ') + ' mm';
    v.tsvi = pick([
      tsviList ? P(fmt(tsviList.val), 'alta', 'Medidas › ' + tsviList.ev) : null,
      tsviNarr ? P(fmt(tsviNarr.val), 'media', 'Texto › ' + tsviNarr.ev) : null
    ]);
    if (tsviList && tsviNarr && N(tsviList.val).replace(/\s/g, '') !== N(tsviNarr.val).replace(/\s/g, '')) {
      warn.push('TSVI: la lista de medidas (' + fmt(tsviList.val) + ') no coincide con el texto (' + fmt(tsviNarr.val) + '). Verifique en el reporte.');
    }

    r = rx(T, /(?:OSTIUM DEL )?TCI\s*A\s*(\d+(?:[.,]\d+)?)\s*MM/);
    if (r) v.altura_tci = P(num(r.val), 'alta', r.ev);
    r = rx(T, /CORONARIA DERECHA[^.]{0,80}?A\s*(\d+(?:[.,]\d+)?)\s*(?:MM\s*)?(?:DEL|POR ENCIMA DEL) PLANO/);
    if (r) v.altura_cd = P(num(r.val), 'alta', r.ev);
    r = rx(T, /SEPTUM MEMBRANOSO\s*(?:DE|:)?\s*(\d+(?:[.,]\d+)?)\s*MM/);
    if (r) v.septum = P(num(r.val), 'alta', r.ev);
    r = rx(T, /ANGULO AORTICO\s*(?:DE|:)?\s*(\d{1,2}(?:[.,]\d+)?)/);
    if (r) v.angulo_ao = P(num(r.val), 'alta', r.ev);

    // Eje iliofemoral: diámetro menor mínimo por lado
    const lado = (re) => { const q = rx(T, re); return q ? { d: Math.min(num(q.m[1]), num(q.m[2])), ev: q.m[0] } : null; };
    ['D', 'I'].forEach(L => {
      const w = L === 'D' ? 'DERECHA' : 'IZQUIERDA';
      const segs = [
        lado(new RegExp('ILIACA (?:COMUN )?' + w + '\\s*:\\s*(\\d+(?:[.,]\\d+)?)\\s*X\\s*(\\d+(?:[.,]\\d+)?)')),
        lado(new RegExp('ILIACA EXTERNA ' + w + '\\s*:\\s*(\\d+(?:[.,]\\d+)?)\\s*X\\s*(\\d+(?:[.,]\\d+)?)')),
        lado(new RegExp('FEMORAL (?:COMUN )?' + w + '\\s*:\\s*(\\d+(?:[.,]\\d+)?)\\s*X\\s*(\\d+(?:[.,]\\d+)?)'))
      ].filter(Boolean);
      if (segs.length) {
        const min = segs.reduce((a, b) => b.d < a.d ? b : a);
        v['ilfem_' + L.toLowerCase()] = P(min.d, 'media', 'Mínimo de ' + segs.map(s => s.ev).join(' · '));
      }
    });

    // Enfermedad coronaria: CAC + CAD-RADS + frase de conclusión
    const parts = [];
    r = rx(T, /SCORE DE CALCIO CORONARIO\s*(?:DE\s*)?(\d+(?:[.,]\d+)?)\s*UA/);
    if (r) parts.push('Score de calcio coronario ' + r.val + ' UA');
    r = rx(T, /CAC-?DRS\s*([0-9A-Z/]+)/);
    if (r) parts.push('CAC-DRS ' + r.val);
    r = rx(T, /CAD-?RADS\s*([0-9]+(?:\s*\/\s*[A-Z0-9]+)?)/);
    if (r) parts.push('CAD-RADS ' + r.val.replace(/\s/g, ''));
    const fr = paras.find(p => /ENFERMEDAD ATEROSCLEROSA DE (LAS )?ARTERIAS CORONARIAS|ENFERMEDAD CORONARIA/.test(p));
    if (fr) parts.push(original(doc, fr.replace(/CAD-?RADS.*$/, '').replace(/[.:,\s]+$/, '')));
    if (parts.length) v.coronarias = P(parts.join('. '), 'media', parts.join(' · '));

    r = rx(T, /MOTIVO DEL ESTUDIO\s*:?\s*(.{5,120}?)(?=\s*SERVICIO|\s*FECHA|$)/);
    if (r) v.conclusion = P(original(doc, r.val.trim()), 'baja', r.ev);
    return { tipo: 'tac', id, v, warn };
  };

  // ---------------- TRATAMIENTO AL ALTA ----------------
  const FARMACOS = {
    anticoag: /\b(WARFARINA|ACENOCUMAROL|RIVAROXABAN|APIXABAN|DABIGATRAN|EDOXABAN|ENOXAPARINA|HEPARINA)\b/,
    antiagreg: /\b(ACIDO ACETIL ?SALICILICO|ASPIRINA|ASA|CLOPIDOGREL|PRASUGREL|TICAGRELOR)\b/,
    ieca: /\b(ENALAPRIL|CAPTOPRIL|LISINOPRIL|RAMIPRIL|PERINDOPRIL|LOSARTAN|VALSARTAN|IRBESARTAN|CANDESARTAN|TELMISARTAN|OLMESARTAN|SACUBITRIL\w*)\b/,
    bb: /\b(BISOPROLOL|CARVEDILOL|METOPROLOL|ATENOLOL|NEBIVOLOL|PROPRANOLOL)\b/,
    isglt2: /\b(EMPAGLIFLOZINA|DAPAGLIFLOZINA|CANAGLIFLOZINA)\b/,
    arm: /\b(ESPIRONOLACTONA|EPLERENONA|FINERENONA)\b/
  };
  parsers.alta = function (doc) {
    const v = {}, warn = [];
    const id = identidad(doc);
    const lines = doc.lines.map(l => l.text).map(t => t.replace(/\s{2,}/g, ' ').trim());
    const used = new Set();
    Object.keys(FARMACOS).forEach(cat => {
      const hits = [];
      lines.forEach((t, i) => { if (FARMACOS[cat].test(N(t)) && !/ALERGI|SUSPEND/.test(N(t))) { hits.push(t.replace(/^[-•*\d.)\s]+/, '').toUpperCase()); used.add(i); } });
      v[cat] = hits.length ? P(hits.join(' + '), 'media', hits.join(' · ')) : P('NO', 'baja', 'No se encontró en el documento');
    });
    // Otros fármacos: renglones con dosis (MG, TAB, VO, C/…) no clasificados
    const otros = lines.filter((t, i) => !used.has(i) && /\b\d+(?:[.,]\d+)?\s*(MG|MCG|UI|G)\b/i.test(t) && /\b(VO|IV|SC|TAB|CADA|C\/|CD|DIA|HORAS|H)\b/i.test(strip(t)) && t.length < 140)
      .map(t => t.replace(/^[-•*\d.)\s]+/, '').toUpperCase());
    if (otros.length) v.otros = P(otros.join('\n'), 'baja', otros.length + ' renglones con dosis');
    let r = rx(doc.N, /(?:DIAS DE ESTANCIA|ESTANCIA HOSPITALARIA|DIAS HOSPITALIZAD[OA])\s*:?\s*(\d{1,3})/);
    if (r) v.dias = P(num(r.val), 'media', r.ev);
    else {
      const fi = rx(doc.N, /FECHA DE INGRESO\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/), fe = rx(doc.N, /FECHA DE (?:EGRESO|ALTA)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
      if (fi && fe) {
        const d = Math.round((new Date(fecha(fe.val)) - new Date(fecha(fi.val))) / 86400000);
        if (d >= 0 && d < 400) v.dias = P(d, 'media', 'Ingreso ' + fi.val + ' → alta ' + fe.val);
      }
    }
    if (/MARCAPASOS (DEFINITIVO|PERMANENTE)/.test(doc.N)) v.mcp = P('SI', 'baja', 'Menciona marcapasos definitivo');
    return { tipo: 'alta', id, v, warn };
  };

  // ---------------- PROCEDIMIENTO (hoja de hemodinamia) ----------------
  parsers.proc = function (doc, ctx, section) {
    const T = doc.N, v = {}, warn = [];
    const id = identidad(doc);
    let r = rx(T, /\b(EVOLUT\s*(?:PRO\s*\+|PRO\+|PRO|R|FX)?|MYVAL(?: OCTACOR)?|SAPIEN\s*3(?: ULTRA)?|ACURATE\s*(?:NEO\s*2|NEO)?|NAVITOR|PORTICO|HYDRA|ALLEGRA|VITAFLOW)(?![A-Z0-9])(?:[^0-9]{0,20}(\d{2}(?:[.,]5)?)\s*MM)?/);
    if (r) {
      v.valvula = P(r.m[1].replace(/\s+/g, ' ').replace(/PRO\s*\+/, 'PRO +').trim(), 'media', r.ev);
      if (r.m[2]) v.tamano = P(num(r.m[2]), 'media', r.ev);
      const t = calc.tipoValvula(r.m[1]);
      if (t) v.tipo = P(t, 'alta', 'Según el modelo de válvula');
    }
    r = rx(T, /(?:MEDIO DE )?CONTRASTE\s*(?:TOTAL\s*)?(?:DE|:)?\s*(\d{2,4})\s*(ML|CC)/);
    if (r) v.contraste = P(num(r.val), 'media', r.ev);
    r = rx(T, /PROFUNDIDAD\s*(?:DE IMPLANTE\s*)?(?:DE|:)?\s*(\d{1,2}(?:[.,]\d+)?)\s*MM/);
    if (r) v.profundidad = P(num(r.val), 'media', r.ev);
    r = rx(T, /PREDILATACION\s*(?:CON|:)?\s*([^.;]{2,60})/);
    if (r) v.predilat = P(r.val.trim(), 'baja', r.ev);
    r = rx(T, /POSTDILATACION\s*(?:CON|:)?\s*([^.;]{2,60})/);
    if (r) v.postdilat = P(r.val.trim(), 'baja', r.ev);
    r = rx(T, /ACCESO\s*(?:PRINCIPAL\s*)?(?:VASCULAR\s*)?:?\s*([^.;]{3,60})/);
    if (r) v.acceso = P(r.val.trim(), 'baja', r.ev);
    const gen = parsers.generico(doc, ctx, section);
    Object.keys(gen.v).forEach(k => { if (!v[k]) v[k] = gen.v[k]; });
    return { tipo: 'proc', id, v, warn };
  };

  // ---------------- GENÉRICO: "Etiqueta: valor" ----------------
  parsers.generico = function (doc, ctx, section) {
    const v = {}, warn = [];
    const id = identidad(doc);
    if (!section) return { tipo: 'generico', id, v, warn };
    const lines = doc.lines.map(l => l.text);
    section.fields.forEach(f => {
      const short = f.k.replace(section.prefix || '', '');
      const labels = [f.l].concat(f.syn || []).map(l => N(l).replace(/[()]/g, '').trim()).filter(l => l.length >= 3);
      for (const L of labels) {
        const re = new RegExp('(?:^|\\s)' + L.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') + '\\s*[:=]\\s*(.{1,120})$');
        for (const t of lines) {
          const m = N(t).match(re);
          if (m) {
            let val = m[1].split(/\s{3,}/)[0].trim();
            if (f.t === 'num') val = num(val);
            else if (f.t === 'date') val = fecha(val);
            else if (f.t === 'sino') val = /^(SI|S|POSITIVO)\b/.test(val) ? 'SI' : /^(NO|N|NEGATIVO|NIEGA)\b/.test(val) ? 'NO' : val;
            if (val != null && val !== '') { v[short] = P(val, 'baja', t); break; }
          }
        }
        if (v[short]) break;
      }
    });
    // EuroSCORE / STS en texto libre
    let r = rx(doc.N, /EUROSCORE\s*II?\s*(?:DE|:|=)?\s*(\d{1,2}(?:[.,]\d+)?)\s*%/);
    if (r) v.euroscore = P(num(r.val), 'media', r.ev);
    r = rx(doc.N, /\bSTS\b[^0-9]{0,25}(\d{1,2}(?:[.,]\d+)?)\s*%/);
    if (r) v.sts = P(num(r.val), 'media', r.ev);
    return { tipo: 'generico', id, v, warn };
  };
  X.parsers = parsers;

  // ------------------------------------------------------------------
  // Detección del tipo de documento por su contenido
  // ------------------------------------------------------------------
  X.detectar = function (doc) {
    const T = doc.N;
    if (/LABORATORIO CLINICO|HEMOGRAMA|VALIDADO POR|RANGOS? DE REFERENCIA/.test(T)) return 'lab';
    if (/ECOCARDIOGRAM|ECOCRD|ECOCARDIOGRAFI/.test(T) && /DOPPLER|MEDICIONES|FEVI|FRACCION DE EYECCION|TAPSE|VALVULA/.test(T)) return 'eco';
    if (/\bECG\b|ELECTROCARDIOGRAMA|EKG/.test(T) && /\b(PR|PQ|QRS)\b/.test(T)) return 'ekg';
    if (/TOMOGRAF|ANGIO-?TC|ANGIOTAC|ANILLO AORTICO|PROTOCOLO TAVI/.test(T)) return 'tac';
    if (/EPICRISIS|HOJA DE (ALTA|EGRESO)|INDICACIONES AL ALTA|TRATAMIENTO AL ALTA|RECETA/.test(T)) return 'alta';
    if (/HEMODINAMIA|IMPLANTE (PERCUTANEO|TRANSCATETER)|TAVI|VALVULA (IMPLANTADA|PROTESICA)/.test(T)) return 'proc';
    return 'generico';
  };
  const TIPO_NOMBRE = { eco: 'ecocardiograma', ekg: 'electrocardiograma', lab: 'laboratorio', tac: 'angioTAC', alta: 'tratamiento al alta', proc: 'procedimiento', generico: 'documento general' };
  X.TIPO_NOMBRE = TIPO_NOMBRE;

  function nombreCampo(k) {
    return ({ vmax: 'V máxima', gm: 'Gradiente medio', fevi: 'FEVI', tapse: 'TAPSE', onda_s: 'Onda S′', gpr: 'GPR' })[k] || k;
  }

  // ------------------------------------------------------------------
  // 5. EXTRACCIÓN COMPLETA PARA UNA SECCIÓN
  //   Devuelve la lista de propuestas lista para la pantalla de revisión
  // ------------------------------------------------------------------
  const ALIAS = {
    eco_intra: { fuga_pv: 'intra_fugas' },
    sesion: { euroscore: 'ses_euroscore', sts: 'ses_sts', fecha: 'ses_fecha' },
    eco_pre: { insuf_ao: 'eco_pre_insuf_ao' }
  };
  X.extraer = function (doc, section, record, schema) {
    const rec = record || {};
    const detect = X.detectar(doc);
    const parserName = section.parser || 'generico';
    const res = (parsers[parserName] || parsers.generico)(doc, rec, section);
    const out = { tipo: res.tipo, detectado: detect, warn: res.warn.slice(), props: [], id: res.id };
    if (detect !== 'generico' && parserName !== 'generico' && detect !== parserName && !(parserName === 'proc')) {
      out.warn.unshift('Este documento parece ser de ' + TIPO_NOMBRE[detect] + ', pero la sección espera ' + TIPO_NOMBRE[parserName] + '.');
    }
    if (!doc.hasText) out.warn.unshift('El documento no tiene texto legible (¿escaneado o fotografía?). Use "Leer con OCR".');
    // ¿Corresponde al paciente?
    const expDoc = res.id.expediente && res.id.expediente.v;
    if (expDoc && rec.expediente && N(expDoc).replace(/\s/g, '') !== N(rec.expediente).replace(/\s/g, '')) {
      out.alerta = 'El documento corresponde al expediente ' + expDoc + ', no al ' + rec.expediente + '. Verifique que sea el paciente correcto.';
    }
    if (res.id.nombre && rec.nombre) {
      const a = N(res.id.nombre.v).split(' ').filter(w => w.length > 2), b = N(rec.nombre).split(' ');
      const comunes = a.filter(w => b.includes(w)).length;
      if (a.length && comunes === 0) out.alerta = (out.alerta ? out.alerta + ' ' : '') + 'El nombre del documento (' + res.id.nombre.v + ') no coincide con el del paciente.';
    }
    const fields = {};
    section.fields.forEach(f => { fields[f.k] = f; });
    const push = (k, p, src) => {
      const f = schema.FIELD[k];
      if (!f || !p || p.v == null || p.v === '') return;
      const cur = rec[k];
      const empty = cur == null || cur === '';
      const same = !empty && (typeof p.v === 'number' ? Math.abs(num(cur) - p.v) < 1e-9 : N(cur) === N(p.v));
      if (same) return;
      const prev = out.props.findIndex(x => x.k === k);
      const rank = { alta: 3, media: 2, baja: 1 };
      if (prev >= 0) { if (rank[out.props[prev].conf] >= rank[p.conf]) return; out.props.splice(prev, 1); }
      out.props.push({
        k, label: f.l, sec: f.sec, u: f.u || '', actual: empty ? '' : cur, v: p.v, conf: p.conf, ev: p.ev, alt: p.alt || null,
        externo: src === 'ident',
        aceptar: empty ? (p.conf !== 'baja') : false
      });
    };
    Object.keys(res.v).forEach(g => {
      let k = (ALIAS[section.id] && ALIAS[section.id][g]) || ((section.prefix || '') + g);
      if (!fields[k]) {
        if (g === 'conclusion') k = 'diagnostico'; else return;
        push(k, Object.assign({}, res.v[g], { conf: 'baja' }), 'ident');
        return;
      }
      push(k, res.v[g], 'sec');
    });
    // Datos de identificación/antropometría solo si están vacíos en el expediente
    const idmap = { nombre: 'nombre', sexo: 'sexo', fecha_nac: 'fecha_nac', edad: 'edad', peso: 'peso', talla: 'talla' };
    Object.keys(idmap).forEach(g => {
      const k = idmap[g];
      if (res.id[g] && (rec[k] == null || rec[k] === '')) push(k, res.id[g], 'ident');
    });
    return out;
  };

  root.TAVI_X = X;
})(typeof window !== 'undefined' ? window : globalThis);
