import { createFileRoute } from "@tanstack/react-router";
import { ServicePage } from "@/components/servicios/ServicePage";
import { BotonPagina } from "@/components/sitio/Boton";
import { Foto } from "@/components/sitio/Foto";
import { Tablas } from "@/components/sitio/Titular";
import { serviceHead, type ServiceFaq } from "@/data/servicios";
import { whatsappUrl } from "@/lib/contactInquiry";
import { Reveal } from "@/lib/motion";

const faqs: ServiceFaq[] = [
  { question: "¿Qué muebles hacen?", answer: "Mesadas, islas, mesas, camas, muebles a medida y mobiliario en drywall, por ejemplo mesadas de drywall." },
  { question: "¿La cabaña completa incluye muebles?", answer: "Sí: cada cabaña completa incluye mesada de cocina y mesada de baño." },
  { question: "¿Hacen muebles para casas que no construyeron ustedes?", answer: "Sí, hacemos mobiliario a medida para tu cabaña o casa. Escribinos por WhatsApp con las medidas y lo que necesitás." },
  { question: "¿Cómo pido presupuesto?", answer: "Por WhatsApp al 095 564 068, con las medidas y una foto o idea del mueble." },
];
const title = "Mobiliario a medida en Punta del Diablo | SCH Construcciones";
const description = "Mesadas, islas, mesas, camas y muebles de drywall a medida para tu cabaña o casa. Punta del Diablo, Rocha. Presupuesto por WhatsApp 095 564 068.";

export const Route = createFileRoute("/mobiliario")({
  staticData: { sitemap: true },
  head: () => serviceHead("/mobiliario", title, description, faqs),
  component: MobiliarioPage,
});

const whatsapp = whatsappUrl("Hola SCH, quiero consultar por un mueble a medida.");
/** Cada mueble abre WhatsApp con su consulta. Van en dos columnas; el texto que se lee es `nombre`. */
const MUEBLES = [
  [{ nombre: "Mesadas", pide: "una mesada" }, { nombre: "Islas de cocina", pide: "una isla de cocina" }, { nombre: "Mesas", pide: "una mesa" }],
  [{ nombre: "Camas", pide: "una cama" }, { nombre: "Muebles a medida", pide: "un mueble a medida" }, { nombre: "Mobiliario en drywall", pide: "mobiliario en drywall" }],
] as const;

function MobiliarioPage() {
  return (
    <ServicePage
      ruta="/mobiliario"
      title="Mobiliario a medida para tu cabaña o casa"
      lineas={["Mobiliario a medida", "para tu cabaña o casa"]}
      alto={7.6}
      celular={{ lineas: ["Mobiliario", "a medida para", "tu cabaña o casa"], alto: 13 }}
      whatsapp={whatsapp}
      faqs={faqs}
      intro="En SCH Construcciones hacemos mesadas, islas, mesas, camas, muebles y mobiliario en drywall a medida. Estamos en Av. Central, Punta del Diablo (Rocha) desde 2015 y trabajamos en todo Uruguay con más de 40 años de trayectoria. El plazo depende de cada pieza: pedinos presupuesto por WhatsApp y te lo confirmamos."
      foto={{ src: "/images/servicios/mobiliario.webp", ancho: 1600, alto: 1200, foco: "50% 62%", alt: "Cocina de una cabaña con mesada, isla y estantes de pino sobre cuerpos de drywall", pie: "Ilustración: no es un mueble hecho por SCH." }}
      cierre={{
        titulo: "Pedí tu presupuesto",
        lineas: ["Pedí tu presupuesto"],
        alto: 7,
        celular: { lineas: ["Pedí tu", "presupuesto"], alto: 14 },
        texto: "Mandanos por WhatsApp las medidas y qué mueble necesitás.",
      }}
    >
      <section id="muebles" data-tema="noche" aria-labelledby="muebles-title" className="aire">
        <div className="lienzo">
          <div className="grid items-end gap-x-16 gap-y-5 lg:grid-cols-12">
            <Reveal as="h2" id="muebles-title" className="titulo-2 lg:col-span-5">Qué hacemos</Reveal>
            <Reveal as="p" delay={120} className="bajada lg:col-span-7">Tocá el que necesitás: se abre WhatsApp con la consulta ya empezada.</Reveal>
          </div>
          <Reveal entrada="interior" className="muebles">
            {MUEBLES.map((columna) => (
              <ul key={columna[0].nombre}>
                {columna.map((m) => (
                  <li key={m.nombre}>
                    <a href={whatsappUrl(`Hola SCH, quiero consultar por ${m.pide}.`)} target="_blank" rel="noopener noreferrer">
                      <span className="sr-only">{m.nombre}: consultar por WhatsApp</span>
                      <Tablas lineas={[m.nombre]} alto={9} />
                    </a>
                  </li>
                ))}
              </ul>
            ))}
          </Reveal>
        </div>
      </section>

      <section id="en-tu-cabana" data-tema="claro" aria-labelledby="cabana-title" className="aire">
        <div className="lienzo grid items-center gap-x-16 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Foto src="/images/disenador/vista-dentro.webp" srcSet="/images/disenador/vista-dentro-960.webp 960w, /images/disenador/vista-dentro.webp 1920w" alt="Interior ilustrativo de una cabaña con la mesada de cocina" ancho={1920} alto={1080} sizes="(min-width: 1024px) 55vw, 92vw" className="aspect-[16/10]" />
            <p className="rotulo mt-3 text-muted-foreground">Vista del diseñador 3D, a modo ilustrativo.</p>
          </div>
          <div className="lg:col-span-5">
            <Reveal as="h2" id="cabana-title" className="titulo-2">Incluido en cada cabaña completa</Reveal>
            <p className="bajada mt-5">Cada cabaña completa que construimos incluye mesada de cocina y mesada de baño.</p>
            <BotonPagina aspecto="linea" className="mt-8" to="/disenar">Probar mesadas en 3D</BotonPagina>
          </div>
        </div>
      </section>

      <section id="pedir" data-tema="papel" aria-labelledby="pedir-title" className="aire !pb-0">
        <div className="lienzo grid gap-x-16 gap-y-10 lg:grid-cols-12">
          <Reveal as="h2" id="pedir-title" className="titulo-2 lg:col-span-5">Qué nos tenés que mandar</Reveal>
          <ol className="pedir bajada lg:col-span-7">
            <li><b className="titulo-3 cifras text-primary">1</b> Las medidas del lugar donde va.</li>
            <li><b className="titulo-3 cifras text-primary">2</b> Una foto o una idea del mueble que necesitás.</li>
            <li><b className="titulo-3 cifras text-primary">3</b> Todo por WhatsApp. Te pasamos el presupuesto y te confirmamos el plazo, que depende de cada pieza.</li>
          </ol>
        </div>
      </section>
    </ServicePage>
  );
}
