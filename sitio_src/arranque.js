"use strict";
/* Pantalla de arranque: se quita sola al terminar su animación y se salta tocándola. */
(function () {
  const a = document.getElementById("arranque");
  if (!a) return;
  const quitar = () => a.remove();
  a.addEventListener("animationend", (e) => { if (e.animationName === "arranque-fuera") quitar(); });
  a.addEventListener("click", () => a.classList.add("salta"));
  if (document.documentElement.dataset.arranque === "no") quitar();
  setTimeout(quitar, 3000);   // por si acaso
})();
