import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

/**
 * Al pasar de una página a otra el navegador no recarga: quien usa lector de pantalla no se entera, y el foco se pierde con el
 * enlace que se tocó. Acá se anuncia el título nuevo y el foco queda al principio del contenido (o de la sección del enlace).
 */
export function AnuncioDePagina() {
  const ruta = useRouterState({
    select: (state) => (state.resolvedLocation ?? state.location).pathname,
  });
  const anterior = useRef(ruta);
  const [titulo, setTitulo] = useState("");

  useEffect(() => {
    if (anterior.current === ruta) return;
    anterior.current = ruta;
    const cuadro = requestAnimationFrame(() => {
      setTitulo(document.title);
      const suelto = !document.activeElement || document.activeElement === document.body;
      const destino =
        (location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)))) ||
        document.getElementById("contenido");
      if (!suelto || !destino) return;
      if (!destino.hasAttribute("tabindex")) destino.tabIndex = -1;
      destino.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(cuadro);
  }, [ruta]);

  return (
    <p role="status" className="sr-only">
      {titulo}
    </p>
  );
}
