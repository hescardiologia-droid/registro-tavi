# Registro TAVI · AWP del Servicio de Cardiología

Aplicación web progresiva (AWP) para el registro y seguimiento de pacientes TAVI:

- **Historial TAVI**: censo con buscador y filtros por estado; ficha del paciente con visualizador por etapas (pre-TAVI, procedimiento y hospitalización, seguimiento a 6 meses y 1 año) y tabla de evolución ecocardiográfica.
- **En preparación**: censo de los estudios que se van reuniendo (EKG, eco, angioTAC, exámenes y hoja de sesión) hasta la TAVI.
- **Reportes por sección**: cada sección acepta su reporte (PDF o Word), que queda en el repositorio del paciente en Google Drive, y ofrece **«Autocompletar información»**.
- **Administración** (solo administradores, esquina superior derecha): usuarios y roles, columnas, respaldos, migración del Excel anterior, bitácora y exportación.

Todo es gratuito: GitHub Pages (interfaz), Google Apps Script (servidor), Google Sheets (base de datos) y Google Drive (repositorio).

---

## 1. Estructura

```
index.html, manifest.webmanifest, sw.js   ← AWP (se publica en GitHub Pages)
css/app.css
js/config.js      ← AQUÍ va la URL de Apps Script
js/schema.js      ← todos los campos del protocolo (fuente única)
js/extractor.js   ← algoritmos de extracción de reportes
js/app.js, docs.js, admin.js, ui.js, api.js, demo.js
vendor/           ← pdf.js (Mozilla, Apache 2.0) y mammoth (BSD), incluidos para no depender de CDN
img/              ← íconos
apps-script/      ← backend: copiar a un proyecto de Apps Script (no lo usa GitHub)
```

Sin `API_URL` en `js/config.js`, la app abre en **modo demostración**: pacientes ficticios en memoria. Ahí puede probar la interfaz y la extracción con sus propios reportes; no se guarda nada.

---

## 2. Instalación del backend (Apps Script), una sola vez

1. Entre a <https://script.google.com> con la cuenta que será **propietaria de los datos**: la institucional, si existe y lo permite. Cree un **Proyecto nuevo** y llámelo «Registro TAVI».
2. Cree los archivos de `apps-script/` con los mismos nombres (botón **+ › Secuencia de comandos**) y pegue su contenido:
   `00_Config`, `Auth`, `Pacientes`, `Documentos`, `Admin`, `Migracion`, `Setup`.
3. **Configuración del proyecto** (engranaje) › marque **«Mostrar el archivo de manifiesto appsscript.json»**. Abra `appsscript.json` y reemplácelo por el de esta carpeta. Así queda la zona horaria America/El_Salvador y se activa el servicio **Drive API** (OCR de escaneados).
4. Elija la función **`setup`** y pulse **▶ Ejecutar**. Autorice los permisos que pide Google: Sheets, Drive y Documentos.
   Abra el **Registro de ejecución**. Verá la URL de la hoja, la carpeta del repositorio y la **contraseña temporal del usuario `admin`**.
5. **Implementar › Nueva implementación › Aplicación web**:
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
   Copie la URL que termina en **`/exec`**.

> La opción «Cualquier usuario» es necesaria para que la página de GitHub pueda llamar al servidor. Los datos **no** quedan públicos: cada llamada exige usuario y contraseña propios del sistema, con un token de sesión.
> Si la cuenta institucional (Google Workspace) no permite «Cualquier usuario», use una cuenta autorizada por la institución que sí lo permita.

## 3. Publicación del front-end (GitHub Pages)

1. Cree un repositorio en GitHub, por ejemplo `registro-tavi`, y suba todos los archivos de esta carpeta. La carpeta `apps-script/` es opcional en el repositorio.
2. Edite `js/config.js` y pegue la URL `/exec` en `API_URL`.
3. **Settings › Pages › Deploy from a branch › main / (root)**. En uno o dos minutos la app queda en `https://<usuario>.github.io/registro-tavi/`.
4. Ingrese con `admin` y la contraseña temporal. El sistema le pedirá cambiarla.
5. **Administración › Sistema y respaldos**:
   - **Sincronizar columnas**: crea las ~230 columnas del protocolo en la hoja `PACIENTES`.
   - **Activar respaldo semanal**: copia la hoja cada lunes y conserva las 8 copias más recientes.
6. **Administración › Usuarios**: cree un usuario para cada persona del equipo y entregue la contraseña temporal en privado. Roles disponibles:
   - **admin**: acceso completo.
   - **editor**: agrega y modifica pacientes y sube reportes.
   - **lector**: solo consulta.

> En el plan gratuito, GitHub Pages exige que el repositorio sea **público**. Eso expone solo el código: ningún dato de pacientes ni ninguna contraseña viven en GitHub.

## 4. Migrar el Excel anterior

1. Suba `PROTOCOLO_TAVI.xlsx` a Drive y ábralo con Google Sheets (**Archivo › Guardar como Hojas de cálculo de Google**).
2. **Administración › Migración**: pegue el enlace de esa hoja y pulse **Iniciar migración**.
   - Importa las hojas PROTOCOLO y PREPARACION.
   - Normaliza los valores: `63%%` → 63, `0.73` (FEVI) → 73, `54mmhg` → 54, `82 años` → 82, glóbulos blancos `8.37` → 8370.
   - Separa la marca de válvula escrita junto al nombre en el campo «Válvula prevista» (p. ej. «DORIS CECILIA… medtronic»).
   - Busca en Drive los reportes nombrados en PREPARACION y los archivos de las carpetas de la columna ESTUDIOS, y los vincula a cada sección **sin moverlos ni copiarlos**.
   - Los pacientes sin expediente quedan como `PROV-001`, `PROV-002`… Corríjalos en **Sistema › Corregir número de expediente**.
   - Puede ejecutarla varias veces: solo llena campos vacíos y no duplica pacientes.

## 5. Uso diario

- **Historial TAVI**: escriba en el buscador, filtre por estado y haga clic en un paciente. Sin paciente seleccionado aparece **«Agregar paciente»** (alta manual). Los pacientes en preparación aparecen aquí con su expediente y nombre.
- **Ficha**: el botón **✎ Editar** abre la edición. En cada sección:
  1. **Subir reporte** (PDF o Word) o **Repositorio**: elegir un archivo ya subido, por ejemplo durante la preparación.
  2. **Autocompletar información**: abre una tabla con cada valor propuesto, el valor actual, la confianza y **de dónde salió**, más las cifras alternativas cuando el reporte se contradice. Puede corregir, marcar o desmarcar cada valor.
  3. **Aplicar seleccionados**: los valores quedan en amarillo. **Nada se guarda hasta pulsar «Guardar cambios».**
- **Cálculos automáticos** (marcados con ƒ, siempre editables): IMC, superficie corporal (Mosteller), edad, TFG por CKD-EPI 2021, tipo de válvula según el modelo, lesión renal aguda (KDIGO/VARC-3) y mismatch prótesis-paciente (VARC-3).
- **En preparación**: cada columna de reporte tiene **＋ Subir** o **✓ Ver**. Tras subir, el aviso ofrece **⚡ Autocompletar ahora**. Con el lápiz se editan el contacto, la entrevista, la válvula prevista y los comentarios. Al marcar el estado REALIZADO, el paciente pasa al historial.
- **Edición simultánea**: si dos personas editan al mismo paciente, el sistema combina los cambios en campos distintos y avisa si ambas tocaron el mismo campo.
- **Imprimir**: Ctrl+P en la ficha genera una versión limpia que omite las secciones vacías.

## 6. ¿Qué extrae cada algoritmo?

Los algoritmos se diseñaron y probaron con los reportes reales del servicio. Extraen texto de PDF con pdf.js, usando la posición de cada palabra para reconstruir las tablas del equipo, y de Word con mammoth.

| Reporte | Formato probado | Campos que completa |
|---|---|---|
| **Ecocardiograma** | PDF del equipo («Ecocrd. adultos: Mediciones y cálculos» + conclusiones) | fecha, FEVI, gradiente medio, V máx, AVA (continuidad IVT), AVA indexada, diámetro TSVI, GPR (calculado 2×PPVI/DIVI), masa VI, TAPSE (ESPAT), onda S′, fracción de acortamiento, insuficiencia aórtica, trombo, fuga paravalvular; sugiere estadio AHA y mismatch; propone el diagnóstico desde la conclusión |
| **EKG** | PDF del electrocardiógrafo BTL (página rotada) | fecha, FC, PR, QRS, RR, bloqueo AV (por texto o PR > 200 ms), bloqueos de rama/fasciculares, interpretación |
| **Laboratorio** | PDF del laboratorio clínico | Hb, Hto, GB y plaquetas (convertidos a /µL), Na, K, creatinina, NU, glucosa, colesterol total, LDL, TP, TTP, INR, NT-proBNP, albúmina; fecha de resultado; TFG CKD-EPI 2021 |
| **AngioTAC** | Word de Radiología («PROTOCOLO TAVI») | fecha, diámetro, perímetro y área del anillo, morfología (trivalva/bivalva), Sievers y fenotipo, score de calcio valvular, AVA y AVA indexada, TSVI, altura de TCI y CD, septum membranoso, ángulo aórtico, diámetro mínimo iliofemoral D/I, CAC/CAD-RADS |
| **Tratamiento al alta** | genérico (texto de epicrisis/receta) | anticoagulante, antiagregante, IECA/ARA/ARNI, betabloqueante, iSGLT2, ARM, otros fármacos con dosis, días de estancia |
| **Procedimiento / hoja de sesión / seguimiento** | genérico («Etiqueta: valor») | válvula, tamaño, tipo, profundidad, contraste, pre/postdilatación, acceso; EuroSCORE II, STS; campos con etiqueta explícita |

**Controles de seguridad de la extracción**
- Si el expediente o el nombre del reporte no coinciden con el paciente, aparece una **alerta roja**. También avisa si el documento parece de otro tipo, por ejemplo un eco subido en Laboratorio.
- **Cifras discordantes dentro del mismo reporte.** En el eco de muestra, las conclusiones dicen V máx 5.66 m/s, GM 78.8 mmHg y FEVI 69 %, mientras que la tabla automática dice 5.78, 93 y 58.1. Se propone el valor de las conclusiones del médico y los otros aparecen como alternativas de un clic.
- **Contradicción interna del angioTAC.** En el angioTAC de muestra, el texto dice TSVI 34.2 × 28.5 mm, que en realidad es la medida de la unión sinotubular. La lista de medidas dice 27.7 × 21.6 mm: se propone esta última y se avisa.
- **TFG del laboratorio.** El laboratorio reportó una TFG de 257 mL/min con creatinina 0.36. Se propone CKD-EPI 2021, que da 111, y se deja constancia en la evidencia.
- **EKG automático.** La interpretación del equipo no está validada por un médico: los bloqueos se proponen con confianza baja y no se marcan por defecto.

**Límites**
- **PDF escaneados y fotos** (p. ej. un EKG en JPG): use **«Leer con OCR»**. Requiere Drive API, ya activada por el manifiesto. La precisión es menor.
- **Formato `.doc` antiguo**: guárdelo como `.docx` o PDF.
- **Reportes sin muestra**: para la hoja de sesión médico-quirúrgica, el reporte de hemodinamia y la epicrisis se usa el extractor genérico. Con una muestra de cada uno se puede crear un extractor específico, como los del eco, el EKG, el laboratorio y el angioTAC.
- **Cambios de formato**: si el equipo de eco cambia de software o Radiología cambia su plantilla, puede hacer falta ajustar las expresiones del parser correspondiente en `js/extractor.js`.

## 7. Agregar o cambiar campos

Edite `js/schema.js`. Cada campo es una línea, por ejemplo:

```js
{ k: 'eco_pre_psap', l: 'PSAP', t: 'num', u: 'mmHg' }
```

Después suba el cambio a GitHub y pulse **Administración › Sincronizar columnas**. El backend no se toca.

## 8. Actualizaciones

- **Front-end**: suba los archivos a GitHub. Cambie `VERSION` en `sw.js` (p. ej. `tavi-v1.0.1`) para que los equipos descarguen la versión nueva.
- **Backend**: edite el código en Apps Script y luego **Implementar › Administrar implementaciones › ✎ › Versión: Nueva versión**. Así conserva la misma URL `/exec`.

## 9. Límites de las cuentas gratuitas de Google (revisados para este uso)

| Recurso | Límite | Uso esperado |
|---|---|---|
| Google Drive | 15 GB por cuenta, compartidos con Gmail y Fotos | ~0.3–1 MB por reporte: miles de pacientes. Los DICOM no se suben. |
| Google Sheets | 10 millones de celdas | ~230 columnas: alcanza para más de 40 000 pacientes |
| Apps Script | 6 min por ejecución · 30 ejecuciones simultáneas · 90 min/día de activadores | Cada acción tarda 1–3 s; el respaldo semanal tarda segundos |
| Tamaño de archivo | 20 MB por reporte (configurable en `js/config.js`) | Los reportes pesan menos de 2 MB |

## 10. Seguridad y privacidad (léase con el comité/jefatura)

- Los datos clínicos viven en la cuenta de Google propietaria del script. **Use una cuenta institucional** si existe, compártala solo con quien corresponda y active la verificación en dos pasos.
- Contraseñas guardadas con hash SHA-256 iterado y sal. Bloqueo de 15 min tras 5 intentos fallidos. Sesiones de 6 h. Cierre automático tras 30 min sin actividad, para equipos compartidos.
- **Bitácora de auditoría**: registra quién cambió qué campo, con el valor antes y después. Los pacientes eliminados se copian a la hoja PAPELERA.
- El service worker solo guarda en caché los archivos de la aplicación, **nunca respuestas con datos de pacientes**. El token de sesión vive en `sessionStorage` y se borra al cerrar la pestaña.
- La exportación CSV completa contiene datos personales. Para investigación use la **versión anonimizada**.
- Revise las normas del hospital y la legislación salvadoreña sobre datos personales y expediente clínico antes de usarlo con datos reales.

## 11. Solución de problemas

| Síntoma | Causa probable |
|---|---|
| «Respuesta inválida del servidor» | La URL no termina en `/exec`, o la implementación no tiene acceso «Cualquier usuario». |
| «El sistema no está configurado» | No se ejecutó `setup()` en el editor. |
| «La sesión expiró» | Pasaron 6 h o 30 min sin actividad: ingrese de nuevo. |
| Olvidé la contraseña de admin | En el editor de Apps Script ejecute `restablecerAdmin()` y lea el registro. |
| «Leer con OCR» da error | Active **Servicios › Drive API** en el editor y cree una nueva versión de la implementación. |
| No aparecen los cambios del front | Recargue con Ctrl+Shift+R o cambie `VERSION` en `sw.js`. |
