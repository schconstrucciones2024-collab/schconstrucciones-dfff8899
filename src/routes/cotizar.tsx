import { createFileRoute } from "@tanstack/react-router";
import { ConversionEvents } from "@/components/home/ConversionEvents";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { Cotizador } from "@/components/cotizador/Cotizador";
import { leeBusqueda } from "@/components/cotizador/busqueda";
import { publicPageHead } from "@/data/servicios";

const TITLE = "Cotizá tu casa: precio por m² en Uruguay | SCH Construcciones";
const DESCRIPTION =
  "Calculá cuánto cuesta tu casa woodframe o tradicional: precio por metro cuadrado, logística en todo Uruguay, deck, pintura y parrillero. Presupuesto sin costo.";

export const Route = createFileRoute("/cotizar")({
  staticData: { sitemap: true },
  validateSearch: leeBusqueda,
  head: () => publicPageHead("/cotizar", TITLE, DESCRIPTION),
  component: CotizarPage,
});

function CotizarPage() {
  const inicio = Route.useSearch();
  return (
    <>
      <SiteHeader home={false} tema="claro" />
      <ConversionEvents />
      <main id="contenido">
        <Cotizador inicio={inicio} />
      </main>
      <SiteFooter home={false} />
    </>
  );
}
