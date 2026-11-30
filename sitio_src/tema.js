"use strict";
/* Botón de modo claro/oscuro. La elección se guarda en «seminarium.tema», común a Seminarium, Liturgia y
   Trayectos (viven en el mismo sitio). Sin elegir, sigue al dispositivo. La hoja impresa no cambia. */
(function () {
  const raiz = document.documentElement, movil = matchMedia("(prefers-color-scheme: dark)");
  const boton = document.getElementById("btn-tema");
  function aplicar() {
    const efectivo = raiz.dataset.tema || (movil.matches ? "oscuro" : "claro");
    raiz.dataset.temaEfectivo = efectivo;
    if (boton) boton.setAttribute("aria-label", efectivo === "oscuro" ? "Cambiar a modo claro" : "Cambiar a modo oscuro");
  }
  if (boton) boton.addEventListener("click", () => {
    raiz.dataset.tema = raiz.dataset.temaEfectivo === "oscuro" ? "claro" : "oscuro";
    try { localStorage.setItem("seminarium.tema", raiz.dataset.tema); } catch (e) { /* nada */ }
    aplicar();
  });
  movil.addEventListener("change", aplicar);
  aplicar();
})();
