/**
 * Liturgia · publicación de la hoja semanal (para la pantalla «Hoy» de Seminarium).
 *
 * Cómo se monta (una sola vez, lo hace quien vaya a ser dueño de la hoja):
 *  1. Crea una hoja de cálculo nueva en Google Drive, p. ej. «Liturgia publicada».
 *  2. Extensiones → Apps Script. Borra lo que haya, pega este código y cambia CLAVE por una
 *     contraseña que solo sepa el encargado de liturgia.
 *  3. Implementar → Nueva implementación → tipo «Aplicación web».
 *     Ejecutar como: «Yo». Quién tiene acceso: «Cualquier usuario».
 *  4. Copia la URL que acaba en /exec y ponla en config.yaml (publicacion_url) del repositorio.
 *
 * Leer la hoja publicada es público (es lo que ve toda la comunidad en «Hoy»); publicar pide la clave.
 * En la hoja de cálculo se puede mirar lo publicado, pero se cambia desde Liturgia → «Publicar».
 */

const CLAVE = "cambia-esta-clave";
const PESTANA = "Semanas";

function doGet(e) {
  const semana = e && e.parameter && e.parameter.semana;
  if (!semana) return responder({ ok: true, mensaje: "Liturgia: la publicación funciona." });
  const fila = buscar(semana);
  if (!fila) return responder({ semana: semana });
  return responder({ semana: semana, publicada: fila.publicada, hoja: JSON.parse(fila.json) });
}

function doPost(e) {
  let p;
  try { p = JSON.parse(e.postData.contents); } catch (err) { return responder({ error: "peticion" }); }
  if (!p || p.clave !== CLAVE) return responder({ error: "clave" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.semana || "") || !p.hoja || !Array.isArray(p.hoja.dias)) return responder({ error: "hoja" });

  const cerrojo = LockService.getScriptLock();
  cerrojo.waitLock(25000);
  try {
    const hoja = pestana();
    const ahora = new Date().toISOString();
    const valores = [p.semana, ahora, String(p.hoja.titulo || ""), JSON.stringify(p.hoja)];
    const fila = buscar(p.semana);
    if (fila) hoja.getRange(fila.n, 1, 1, 4).setValues([valores]);
    else hoja.appendRow(valores);
    return responder({ ok: true, publicada: ahora });
  } finally {
    cerrojo.releaseLock();
  }
}

function pestana() {
  const libro = SpreadsheetApp.getActive();
  let hoja = libro.getSheetByName(PESTANA);
  if (!hoja) {
    hoja = libro.getSheets()[0].getLastRow() === 0 ? libro.getSheets()[0].setName(PESTANA) : libro.insertSheet(PESTANA);
    hoja.getRange(1, 1, 1, 4).setValues([["Semana", "Publicada", "Título", "Hoja (no tocar)"]])
      .setFontWeight("bold").setFontColor("#ffffff").setBackground("#7b1e2b");
    hoja.setFrozenRows(1);
    hoja.getRange("A:A").setNumberFormat("@");
    hoja.protect().setDescription("Se publica desde Liturgia").setWarningOnly(true);
  }
  return hoja;
}

function buscar(semana) {
  const hoja = pestana();
  const datos = hoja.getDataRange().getDisplayValues();
  for (let i = 1; i < datos.length; i++) {
    if (datos[i][0] === semana) return { n: i + 1, publicada: datos[i][1], json: datos[i][3] };
  }
  return null;
}

function responder(objeto) {
  return ContentService.createTextOutput(JSON.stringify(objeto)).setMimeType(ContentService.MimeType.JSON);
}
