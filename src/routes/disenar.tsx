import { createFileRoute } from "@tanstack/react-router";
import { ConfiguratorEntry } from "@/components/configurator/ConfiguratorEntry";
import { GuiaDisenador } from "@/components/configurator/GuiaDisenador";
import { ConversionEvents } from "@/components/home/ConversionEvents";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { publicPageHead } from "@/data/servicios";

const TITLE = "Diseñá tu casa en 3D y mirá el precio | SCH Construcciones";
const DESCRIPTION =
  "Armá tu casa en pantalla antes de construirla: tamaño, distribución, aberturas, techo y terminación. Recorrela en 3D por fuera y por dentro y mirá la inversión estimada.";

export const Route = createFileRoute("/disenar")({
  staticData: { sitemap: true },
  // Un diseño compartido viaja entero en `?design=`; lo valida el diseñador al abrirlo (store/useDesignLibrary.ts).
  validateSearch: (search: Record<string, unknown>): { design?: string } =>
    typeof search.design === "string" ? { design: search.design } : {},
  head: () => publicPageHead("/disenar", TITLE, DESCRIPTION),
  component: DisenarPage,
});

function DisenarPage() {
  return (
    <>
      <SiteHeader home={false} tema="noche" />
      <ConversionEvents />
      <main id="contenido">
        <ConfiguratorEntry />
        <GuiaDisenador />
      </main>
      <SiteFooter home={false} />
    </>
  );
}
