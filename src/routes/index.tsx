import { createFileRoute } from "@tanstack/react-router";
import { SITE_URL, localBusinessJsonLd, publicPageHead } from "@/data/servicios";
import { FAQSection } from "@/components/faq/FAQSection";
import { faqJsonLd } from "@/data/faqs";
import { Cotizador } from "@/components/cotizador/Cotizador";
import { ConfiguratorEntry } from "@/components/configurator/ConfiguratorEntry";
import { About, CoastBand } from "@/components/home/About";
import { Contact } from "@/components/home/Contact";
import { FloatingWhatsApp } from "@/components/home/FloatingWhatsApp";
import { ConversionEvents } from "@/components/home/ConversionEvents";
import { Hero } from "@/components/home/Hero";
import { Pillars } from "@/components/home/Pillars";
import { Portfolio } from "@/components/home/Portfolio";
import { Process } from "@/components/home/Process";
import { Services } from "@/components/home/Services";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { Social } from "@/components/home/Social";
import { Sistemas } from "@/components/sistemas/Sistemas";
import { CotaCursor } from "@/components/plano/CotaCursor";

const TITLE = "Cabañas y casas en todo Uruguay | SCH Construcciones";
const DESCRIPTION = "Cabañas woodframe, casas tradicionales, reformas y mobiliario a medida en todo Uruguay, con base en Punta del Diablo (Rocha). Presupuesto sin costo.";
const SOCIAL_IMAGE = `${SITE_URL}/images/hero-obra-1280.webp`;

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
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
      <SiteHeader />
      <ConversionEvents />
      <main id="contenido" className="overflow-x-clip bg-background text-foreground">
        <Hero />
        <About />
        <CoastBand />
        <Sistemas />
        <Services />
        <Pillars />
        <Portfolio />
        <Process />
        <ConfiguratorEntry />
        <Cotizador />
        <Social />
        <FAQSection />
        <Contact />
      </main>
      <SiteFooter />
      <FloatingWhatsApp />
      <CotaCursor />
    </>
  );
}
