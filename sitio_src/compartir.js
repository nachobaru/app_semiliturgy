"use strict";
/* Llevar la hoja de un dispositivo a otro sin cuentas (enlace con QR o archivo) y descargar el PDF.
   Usa los globales de app.js (datos, hoja, actual, leerLocal, guardarLocal, abrir…), que se llaman al usar. */

const FORMATO_ARCHIVO = "liturgia-hojas";

/* ---------- codificación del enlace: JSON → deflate → base64url ---------- */
const aB64 = (u8) => { let s = ""; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const deB64 = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function pasar(flujo, u8) {
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(flujo)).arrayBuffer());
}
async function codificar(obj) {
  const crudo = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === "undefined") return "0" + aB64(crudo);
  return "1" + aB64(await pasar(new CompressionStream("deflate-raw"), crudo));
}
async function decodificar(t) {
  const bytes = deB64(t.slice(1));
  if (t[0] === "0") return JSON.parse(new TextDecoder().decode(bytes));
  if (t[0] !== "1" || typeof DecompressionStream === "undefined") throw new Error("formato");
  return JSON.parse(new TextDecoder().decode(await pasar(new DecompressionStream("deflate-raw"), bytes)));
}

/* Lo que viaja: la hoja sin avisos de la app ni cantos «adecuados» (el receptor los vuelve a poner de su borrador). */
function hojaParaEnviar(h) {
  const l = JSON.parse(JSON.stringify(h));
  delete l.notas;
  for (const d of l.dias) { delete d.adecuados; for (const o of d.opciones || []) delete o.adecuados; }
  return l;
}

/* Hoja recibida → hoja completa de esta versión de la app (o null si no es válida). */
function hojaRecibida(id, h) {
  const base = datos.semanas[id];
  if (!base || !h || typeof h !== "object" || !Array.isArray(h.dias) || typeof h.titulo !== "string") return null;
  const r = JSON.parse(JSON.stringify(h));
  const porFecha = new Map(base.dias.map((d) => [d.fecha, d]));
  for (const d of r.dias) {
    const b = porFecha.get(d && d.fecha);
    if (!b) return null;
    if (b.adecuados) d.adecuados = JSON.parse(JSON.stringify(b.adecuados));
    (d.opciones || []).forEach((o, i) => { const bo = (b.opciones || [])[i]; if (bo && bo.adecuados) o.adecuados = JSON.parse(JSON.stringify(bo.adecuados)); });
  }
  r.notas = base.notas ? JSON.parse(JSON.stringify(base.notas)) : [];
  return r;
}

/* ---------- diálogo «Enviar a otro dispositivo» ---------- */
function dibujarQR(enlace) {
  const caja = $("env-qr"); caja.replaceChildren();
  try {
    const q = qrcode(0, "L"); q.addData(enlace, "Byte"); q.make();
    caja.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    caja.hidden = false; return true;
  } catch (e) { caja.hidden = true; return false; }
}

function semanasEditadas() {
  const out = {};
  for (const id of Object.keys(datos.semanas)) { const l = leerLocal(id); if (l) out[id] = hojaParaEnviar(l); }
  return out;
}

async function abrirEnviar() {
  const dlg = $("enviar");
  $("env-titulo-semana").textContent = hoja.titulo || actual;
  const enlace = location.href.split("#")[0] + "#hoja=" + await codificar({ f: 1, s: actual, h: hojaParaEnviar(hoja) });
  $("env-enlace").value = enlace;
  const conQR = dibujarQR(enlace);
  $("env-sin-qr").hidden = conQR;
  $("env-compartir").hidden = !navigator.share;
  const n = Object.keys(semanasEditadas()).length;
  $("env-archivo").textContent = n > 1 ? `Descargar archivo con mis ${n} semanas editadas` : "Descargar archivo de la hoja";
  $("env-estado").textContent = "";
  dlg.showModal();
}

async function copiarEnlace() {
  const i = $("env-enlace");
  try { await navigator.clipboard.writeText(i.value); $("env-estado").textContent = "Enlace copiado."; }
  catch (e) { i.focus(); i.select(); $("env-estado").textContent = "Selecciónalo y cópialo a mano."; }
}

/* Descarga con un <a download>: es lo que la app Android sabe convertir en «Compartir» (pdf.save() no). */
function bajar(blob, nombre) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function descargarArchivo() {
  let semanas = semanasEditadas();
  if (!Object.keys(semanas).length) semanas = { [actual]: hojaParaEnviar(hoja) };   // aún sin tocar: se manda tal cual
  const ids = Object.keys(semanas).sort();
  bajar(new Blob([JSON.stringify({ formato: FORMATO_ARCHIVO, v: 1, semanas })], { type: "application/json" }),
    ids.length === 1 ? `liturgia-${ids[0]}.json` : `liturgia-${ids.length}-semanas.json`);
}

/* ---------- recibir: pregunta antes de tocar nada ---------- */
function ofrecerImportar(recibidas) {
  const lista = $("imp-lista"); lista.replaceChildren();
  let hay = 0;
  for (const id of Object.keys(recibidas).sort()) {
    const h = hojaRecibida(id, recibidas[id]);
    const fila = document.createElement("label"); fila.className = "imp-fila";
    const c = document.createElement("input"); c.type = "checkbox"; c.dataset.id = id;
    const t = document.createElement("span");
    if (!h) { c.disabled = true; t.textContent = `${id}: no se puede usar en esta versión de la app.`; }
    else {
      hay++;
      const choque = !!leerLocal(id);
      c.checked = !choque; c._hoja = h;
      const b = document.createElement("b"); b.textContent = `${id} · ${h.titulo}`;
      const s = document.createElement("small"); s.textContent = choque ? "Ya tienes cambios guardados de esta semana aquí: si la marcas, se sustituyen." : "Semana sin cambios aquí.";
      s.className = choque ? "choque" : "";
      t.append(b, document.createElement("br"), s);
    }
    fila.append(c, t); lista.appendChild(fila);
  }
  $("imp-vacio").hidden = hay > 0;
  $("imp-ok").hidden = hay === 0;
  $("importar").showModal();
}

function confirmarImportar() {
  const marcadas = [...$("imp-lista").querySelectorAll("input:checked")];
  let guardadas = 0, ultima = null;
  for (const c of marcadas) { if (guardarLocal(c.dataset.id, c._hoja)) { guardadas++; ultima = c.dataset.id; } }
  $("importar").close();
  if (!marcadas.length) { estado("No se ha importado nada."); return; }
  if (!guardadas) { estado("No se pudo guardar en este navegador."); return; }
  refrescarSelector();
  abrir(ultima);
  estado(guardadas === 1 ? "Hoja recibida y guardada en este navegador." : `${guardadas} semanas recibidas y guardadas en este navegador.`);
}

async function leerArchivo(f) {
  try {
    const j = JSON.parse(await f.text());
    if (!j || j.formato !== FORMATO_ARCHIVO || !j.semanas || typeof j.semanas !== "object") throw new Error("formato");
    ofrecerImportar(j.semanas);
  } catch (e) { aviso("Ese archivo no es una hoja de Liturgia."); }
}

/* Código de un enlace (o el enlace entero, pegado) → ofrece importarlo. Devuelve false si no es válido. */
async function importarCodigo(codigo) {
  try { const j = await decodificar(codigo); if (!j || typeof j.s !== "string") throw new Error("formato"); ofrecerImportar({ [j.s]: j.h }); return true; }
  catch (e) { return false; }
}

async function importarDelEnlace() {
  const m = /^#hoja=(.+)$/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, "", location.pathname + location.search);   // para que recargar no vuelva a preguntar
  if (!await importarCodigo(m[1])) aviso("El enlace está incompleto o no es de Liturgia. Pídelo de nuevo.");
}

async function usarEnlacePegado() {
  const m = /#hoja=([\w-]+)/.exec($("rec-enlace").value);
  if (m && await importarCodigo(m[1])) { $("recibir").close(); return; }
  $("rec-error").textContent = "Ese enlace no es de una hoja de Liturgia o está cortado. Cópialo entero otra vez.";
}

/* ---------- PDF descargable (A4 apaisado) ---------- */
function cargarScript(src) {
  return new Promise((ok, mal) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => mal(new Error(src)); document.head.appendChild(s); });
}

async function descargarPdf() {
  const b = $("pdf"); b.disabled = true; estado("Preparando el PDF…");
  let f = null;
  try {
    if (!window.html2canvas) await cargarScript("lib/html2canvas.min.js");
    if (!window.jspdf) await cargarScript("lib/jspdf.umd.min.js");
    f = document.createElement("iframe");
    f.setAttribute("aria-hidden", "true");
    f.style.cssText = "position:fixed;left:-12000px;top:0;width:1123px;height:794px;border:0";
    const cargado = new Promise((ok) => { f.onload = ok; });
    f.srcdoc = renderHoja(hoja, datos.css, datos.ajuste);
    document.body.appendChild(f); await cargado;
    const pagina = f.contentDocument.querySelector(".pagina");
    const lienzo = await html2canvas(pagina, { scale: 3, backgroundColor: "#ffffff", useCORS: true });
    const pdf = new jspdf.jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    pdf.addImage(lienzo.toDataURL("image/jpeg", 0.92), "JPEG", 8, 7, 281, 196);
    bajar(pdf.output("blob"), `liturgia-${actual}.pdf`);
    estado(window.SeminariumAndroid ? "PDF listo: elige dónde guardarlo o enviarlo." : "PDF descargado.");
  } catch (e) {
    estado("No se pudo preparar el PDF (hace falta conexión la primera vez). Vuelve a intentarlo.");
  } finally { if (f) f.remove(); b.disabled = false; }
}

function iniciarCompartir() {
  $("enviar-abrir").addEventListener("click", abrirEnviar);
  $("env-cerrar").addEventListener("click", () => $("enviar").close());
  $("env-copiar").addEventListener("click", copiarEnlace);
  $("env-compartir").addEventListener("click", () => {
    navigator.share({ title: "Hoja de liturgia", text: `Hoja de liturgia: ${hoja.titulo}`, url: $("env-enlace").value }).catch(() => {});
  });
  $("env-archivo").addEventListener("click", descargarArchivo);
  $("env-enlace").addEventListener("focus", (e) => e.target.select());
  $("recibir-abrir").addEventListener("click", () => { $("rec-enlace").value = ""; $("rec-error").textContent = ""; $("recibir").showModal(); });
  $("rec-cerrar").addEventListener("click", () => $("recibir").close());
  $("rec-ok").addEventListener("click", usarEnlacePegado);
  $("rec-enlace").addEventListener("keydown", (e) => { if (e.key === "Enter") usarEnlacePegado(); });
  $("rec-archivo").addEventListener("click", () => { $("recibir").close(); $("recibir-archivo").click(); });
  $("recibir-archivo").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) leerArchivo(f); });
  $("imp-ok").addEventListener("click", confirmarImportar);
  $("imp-cancelar").addEventListener("click", () => $("importar").close());
  for (const id of ["enviar", "importar", "recibir"]) $(id).addEventListener("click", (e) => { if (e.target.id === id) e.target.close(); });
  $("pdf").addEventListener("click", descargarPdf);
  importarDelEnlace();
}
