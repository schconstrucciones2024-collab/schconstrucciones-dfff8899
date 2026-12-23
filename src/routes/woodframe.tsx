import { createFileRoute } from "@tanstack/react-router";
import { PieDeObra } from "@/components/servicios/PieDeObra";
import { Alcance, Distancia, Franja, ObrasReales, Opciones, PagoPorAvance, Plazos } from "@/components/servicios/Secciones";
import { ServicePage } from "@/components/servicios/ServicePage";
import { BotonPagina } from "@/components/sitio/Boton";
import { fotoDeObra } from "@/data/projectStories";
import { SERVICE_EXCLUDED, serviceHead, woodframeCategories, type ServiceFaq } from "@/data/servicios";
import { EXTERIOR_REVESTIMIENTO, formatUSD, type Category } from "@/lib/cotizador";
import { whatsappUrl } from "@/lib/contactInquiry";
import { capital } from "@/lib/texto";

const [rustica, moderna, allwood] = woodframeCategories as [Category, Category, Category];
const faqs: ServiceFaq[] = [
  { question: "¿Cuánto cuesta una cabaña woodframe por m²?", answer: `Rústica ${formatUSD(rustica.price)}/m², Moderna ${formatUSD(moderna.price)}/m² y Allwood ${formatUSD(allwood.price)}/m². Fuera de Punta del Diablo se suma un costo logístico sobre el total de la obra.` },
  { question: "¿Cuánto demora?", answer: "Plazos orientativos llave en mano: 48 a 60 m² entre 3 y 5 meses; 80 a 100 m² entre 4 y 8 meses. El woodframe reduce entre 30% y 50% el tiempo de obra frente a la construcción tradicional." },
  { question: "¿Qué incluye y qué no?", answer: "Incluye eléctrica interior completa con firma de UTE, sanitaria completa hasta la primera cámara y mesadas de cocina y baño. No incluye grifería, artefactos sanitarios, pintura, decks, pérgolas, parrilleros ni gestión de trámites." },
  { question: "¿Pilotes o platea?", answer: "En suelo arenoso de zona costera recomendamos pilotes de hormigón o de madera curada, porque la platea se lava y se mueve con el tiempo. En suelo firme se puede hacer platea." },
];
const title = "Cabañas woodframe llave en mano en Uruguay | SCH Construcciones";
const description = "Cabañas de madera woodframe desde USD 850/m², llave en mano en 3 a 5 meses. Punta del Diablo y todo Uruguay. Pago por avance de obra.";

export const Route = createFileRoute("/woodframe")({
  staticData: { sitemap: true },
  head: () => serviceHead("/woodframe", title, description, faqs),
  component: WoodframePage,
});

const [{ price: desde }] = [...woodframeCategories].sort((a, b) => a.price - b.price) as [Category];
const whatsapp = whatsappUrl("Hola SCH, quiero consultar por una cabaña woodframe.");

function WoodframePage() {
  return (
    <ServicePage
      ruta="/woodframe"
      title="Cabañas de madera woodframe llave en mano en Uruguay"
      lineas={["Cabañas woodframe", "llave en mano"]}
      alto={7}
      celular={{ lineas: ["Cabañas", "woodframe", "llave en mano"], alto: 15 }}
      desde={desde}
      sistema="woodframe"
      whatsapp={whatsapp}
      faqs={faqs}
      intro="En SCH Construcciones construimos cabañas woodframe llave en mano con madera 100% curada y tratada, desde USD 850 por m². Estamos en Av. Central, Punta del Diablo (Rocha) desde 2015 y construimos en todo Uruguay con más de 40 años de trayectoria. Una cabaña de 48 a 60 m² se entrega en 3 a 5 meses."
      foto={{ ...fotoDeObra("proyecto-2021"), pie: <PieDeObra slug="proyecto-2021" /> }}
      cierre={{
        titulo: "Presupuesto a medida gratis",
        lineas: ["Presupuesto", "a medida gratis"],
        alto: 8,
        celular: { lineas: ["Presupuesto", "a medida", "gratis"], alto: 13 },
        texto: "Pasanos los m² que querés construir y te enviamos el presupuesto sin costo.",
      }}
    >
      <Opciones
        titulo="Tres opciones por m²"
        bajada="Las tres incluyen lo mismo. Lo que cambia son los revestimientos de adentro y el precio."
        sistema="woodframe"
        nota={EXTERIOR_REVESTIMIENTO}
        opciones={woodframeCategories.map((c) => ({
          id: c.id,
          nombre: capital(c.name),
          precio: c.price,
          descripcion: c.description,
          detalle: <><b className="block font-semibold text-foreground">Revestimientos interiores</b>{c.interior}</>,
          foto: { src: `/images/disenador/interior-${c.id}.webp`, ancho: 720, alto: 600, alt: `Interior ilustrativo con terminación ${capital(c.name)}` },
        }))}
      />
      <Franja id="por-dentro" src="/images/servicios/woodframe.webp" alt="Interior de una cabaña con el entramado de madera a la vista: tirantes en el techo, montantes con aislación en una pared y piso de placas" titulo="Así es antes de cerrar las paredes">
        <p className="bajada">Montantes y soleras de madera sostienen la pared, la lana de vidrio rellena los huecos entre ellos y los revestimientos que elijas cierran todo.</p>
        <div className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
          <BotonPagina to="/" hash="sistemas">Ver la pared capa por capa</BotonPagina>
          <BotonPagina aspecto="linea" to="/disenar">Diseñar mi casa en 3D</BotonPagina>
        </div>
      </Franja>
      <Alcance
        incluye={["Madera 100% curada y tratada", "Eléctrica interior completa con firma de UTE", "Sanitaria completa hasta la primera cámara", "Mesada de cocina y mesada de baño"]}
        noIncluye={SERVICE_EXCLUDED}
      />
      <Plazos sistema="woodframe" titulo="Plazos orientativos llave en mano">
        <p className="bajada">El woodframe reduce entre 30% y 50% el tiempo de obra.</p>
      </Plazos>
      <PagoPorAvance />
      <Distancia sistema="woodframe" />
      <ObrasReales titulo="Cabañas woodframe que hicimos" bajada="Obras reales de SCH en Punta del Diablo. Entrá a cada una para ver sus medidas y su ficha." slugs={["lo-de-cata", "proyecto-2021", "laslu", "mi-sueno"]} />
    </ServicePage>
  );
}
