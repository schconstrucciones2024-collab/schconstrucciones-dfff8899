import { createFileRoute, redirect } from "@tanstack/react-router";
import { SITE_URL, localBusinessJsonLd, publicPageHead } from "@/data/servicios";
import { faqJsonLd } from "@/data/faqs";
import { FAQSection } from "@/components/faq/FAQSection";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { ConversionEvents } from "@/components/home/ConversionEvents";
import { Portada } from "@/components/portada/Portada";
import { Bienvenida } from "@/components/home/Bienvenida";
import { About } from "@/components/home/About";
import { Services } from "@/components/home/Services";
import { Sistemas } from "@/components/sistemas/Sistemas";
import { Pillars } from "@/components/home/Pillars";
import { Portfolio } from "@/components/home/Portfolio";
import { Process } from "@/components/home/Process";
import { EntradaDisenador } from "@/components/home/EntradaDisenador";
import { EntradaCotizador } from "@/components/home/EntradaCotizador";
import { Social } from "@/components/home/Social";
import { Contact } from "@/components/home/Contact";
import { FloatingWhatsApp } from "@/components/home/FloatingWhatsApp";
import "@/components/home/home.css";

const TITLE = "Cabañas y casas en todo Uruguay | SCH Construcciones";
const DESCRIPTION = "Cabañas woodframe, casas tradicionales, reformas y mobiliario a medida en todo Uruguay, con base en Punta del Diablo (Rocha). Presupuesto sin costo.";
const SOCIAL_IMAGE = `${SITE_URL}/images/hero-obra-1280.webp`;

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  // Los diseños compartidos antes de que el diseñador tuviera su página llegan como `/?design=…#disenar`.
  beforeLoad: ({ location }) => {
    const { design } = location.search as { design?: unknown };
    if (typeof design === "string") throw redirect({ to: "/disenar", search: { design }, hash: "disenar" });
  },
  head: () => ({
    ...publicPageHead("/", TITLE, DESCRIPTION),
    meta: [
      ...publicPageHead("/", TITLE, DESCRIPTION).meta,
      { property: "og:image", content: SOCIAL_IMAGE },
      { property: "og:image:width", content: "1280" },
      { property: "og:image:height", content: "720" },
      { property: "og:image:alt", content: "Casa celeste con piscina, obra Lo de Cata de SCH Construcciones en Punta del Diablo" },
      { name: "twitter:image", content: SOCIAL_IMAGE },
      { name: "twitter:image:alt", content: "Casa celeste con piscina, obra Lo de Cata de SCH Construcciones en Punta del Diablo" },
    ],
    scripts: [
      { type: "application/ld+json", children: JSON.stringify(faqJsonLd) },
      { type: "application/ld+json", children: JSON.stringify(localBusinessJsonLd) },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <>
      <SiteHeader sobre="claro" />
      <ConversionEvents />
      <main id="contenido">
        <Portada />
        <Bienvenida />
        <About />
        <Sistemas />
        <Services />
        <Pillars />
        <Portfolio />
        <Process />
        <EntradaDisenador />
        <EntradaCotizador />
        <Social />
        <FAQSection />
        <Contact />
      </main>
      <SiteFooter />
      <FloatingWhatsApp />
    </>
  );
}
