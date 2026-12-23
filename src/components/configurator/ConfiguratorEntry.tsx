import { lazy, Suspense } from "react";
import { ClientOnly } from "@tanstack/react-router";
import { Cargando } from "@/components/sitio/Barras";
import "./configurator.css";

const Configurator = lazy(() => import("./Configurator"));

/** El taller vacío, con la misma forma que va a tener: es lo que llega en el HTML mientras se baja el diseñador. */
function Preparando() {
  return (
    <section className="taller" aria-labelledby="config-title" aria-busy="true">
      <div className="taller-barra"><h1 id="config-title" className="titulo-4">Diseñá tu casa</h1></div>
      <div className="taller-mesa">
        <div className="taller-riel max-lg:hidden" />
        <div className="taller-visor">
          <div className="config-viewer relative grid place-items-center"><Cargando texto="Preparando tu casa" /></div>
        </div>
        <div className="config-panel" />
      </div>
    </section>
  );
}

/** El diseñador 3D es solo del navegador (WebGL y almacenamiento local): se baja aparte y se monta después de hidratar. */
export function ConfiguratorEntry() {
  return (
    <div id="disenar" data-tema="noche">
      <ClientOnly fallback={<Preparando />}><Suspense fallback={<Preparando />}><Configurator /></Suspense></ClientOnly>
    </div>
  );
}
