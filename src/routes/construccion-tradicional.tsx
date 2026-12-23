import { createFileRoute } from "@tanstack/react-router";
import { PieDeObra } from "@/components/servicios/PieDeObra";
import { Alcance, Distancia, Franja, ObrasReales, Opciones, PagoPorAvance, Plazos } from "@/components/servicios/Secciones";
import { ServicePage } from "@/components/servicios/ServicePage";
import { BotonPagina } from "@/components/sitio/Boton";
import { fotoDeObra } from "@/data/projectStories";
import { serviceHead, tradicionalCategories, type ServiceFaq } from "@/data/servicios";
import { formatUSD, type Category } from "@/lib/cotizador";
import { TRADICIONAL_EXCLUIDO, TRADICIONAL_OPCION, TRADICIONAL_TEXTOS, VOLUME_TIERS, discountedRate, incluyeFor, volumeTierRows, type TradicionalId } from "@/config/tradicional";
import { whatsappUrl } from "@/lib/contactInquiry";
import { Reveal } from "@/lib/motion";
import { capital } from "@/lib/texto";

const [esencial, clasica] = tradicionalCategories as [Category, Category];
// Todos los precios salen de las tarifas del cotizador y de los tramos de config/tradicional.ts: nada se escribe a mano.
const [firstTier, lastTier] = [...VOLUME_TIERS].sort((a, b) => a.from - b.from) as [(typeof VOLUME_TIERS)[number], (typeof VOLUME_TIERS)[number]];
const TRADICIONAL_NO_INCLUYE = [...TRADICIONAL_EXCLUIDO.map((e) => e.replace(/\.$/, "")), "Gestión de trámites"];
const faqs: ServiceFaq[] = [
  { question: "¿Cuánto cuesta la construcción tradicional por m²?", answer: `Esencial con techo liviano ${formatUSD(esencial.price)}/m² y Clásica con losa de hormigón armado ${formatUSD(clasica.price)}/m². Desde ${firstTier.from} m² el precio por m² baja ${firstTier.discount}% y desde ${lastTier.from} m² baja ${lastTier.discount}%, por optimización de escala de obra. Fuera de Punta del Diablo se suma un costo logístico sobre el total de la obra.` },
  { question: "¿Cuánto demora?", answer: "Plazos orientativos: 48 a 60 m² entre 4,5 y 10 meses; 80 a 100 m² entre 6 y 16 meses." },
  { question: "¿Qué incluye y qué no?", answer: `Incluye platea de hormigón armado ejecutada in situ, mampostería tradicional apta para salinidad y viento costero, techo liviano o losa de hormigón armado según la opción, instalación eléctrica interior completa con firma de UTE, instalación sanitaria completa hasta la primera cámara sanitaria, aberturas completas y mesadas principales de cocina y baño. ${TRADICIONAL_TEXTOS.exclusiones}` },
  { question: "¿Cómo se paga?", answer: "Por avance de obra: no cobramos por adelantado, cobramos lo ejecutado." },
];
const title = "Construcción tradicional de viviendas en Uruguay | SCH Construcciones";
const description = `Casas de ladrillo (ticholo o común) desde ${formatUSD(esencial.price)}/m², con descuento por superficie desde ${firstTier.from} m². Opciones Esencial y Clásica, pago por avance de obra. Punta del Diablo y todo Uruguay.`;

export const Route = createFileRoute("/construccion-tradicional")({
  staticData: { sitemap: true },
  head: () => serviceHead("/construccion-tradicional", title, description, faqs),
  component: TradicionalPage,
});

const whatsapp = whatsappUrl("Hola SCH, quiero consultar por una vivienda de construcción tradicional.");
/** «USD 1.140 desde 65 m² y USD 1.104 desde 90 m²». */
const conDescuento = (precio: number) => `${formatUSD(discountedRate(precio, firstTier.from))} desde ${firstTier.from} m² y ${formatUSD(discountedRate(precio, lastTier.from))} desde ${lastTier.from} m²`;
const DETALLE = {
  esencial: ["Revoque común", "Cielorraso de yeso", "Piso cerámico estándar", "Aberturas", "Techo liviano de chapa galvanizada trapezoidal con aislación térmica/hidrófuga reforzada"],
  clasica: ["Revoque fino", "Losa llena de hormigón armado con aislación térmica y membrana asfáltica", "Piso porcelanato", "Aberturas", "Sin cielorraso"],
};

function TradicionalPage() {
  return (
    <ServicePage
      ruta="/construccion-tradicional"
      title="Construcción tradicional de viviendas en Uruguay"
      lineas={["Construcción tradicional", "de viviendas"]}
      alto={7}
      celular={{ lineas: ["Construcción", "tradicional", "de viviendas"], alto: 13 }}
      desde={esencial.price}
      sistema="tradicional"
      whatsapp={whatsapp}
      faqs={faqs}
      intro={`En SCH Construcciones construimos viviendas tradicionales con muros de ladrillo hueco (ticholo) o ladrillo común, desde ${formatUSD(esencial.price)} por m², con descuento por superficie desde ${firstTier.from} m². Estamos en Av. Central, Punta del Diablo (Rocha) desde 2015 y construimos en todo Uruguay con más de 40 años de trayectoria. Una vivienda de 48 a 60 m² demora entre 4,5 y 10 meses.`}
      foto={{ ...fotoDeObra("complejo-alvear"), pie: <PieDeObra slug="complejo-alvear" /> }}
      cierre={{
        titulo: "Presupuesto a medida gratis",
        lineas: ["Presupuesto", "a medida gratis"],
        alto: 8,
        celular: { lineas: ["Presupuesto", "a medida", "gratis"], alto: 13 },
        texto: "Pasanos los m² que querés construir y te enviamos el presupuesto sin costo.",
      }}
    >
      <Opciones
        titulo="Dos opciones por m²"
        bajada="Muros de ladrillo hueco (ticholo) o ladrillo común, a elección. Lo que cambia es el techo y las terminaciones."
        sistema="tradicional"
        opciones={tradicionalCategories.map((c) => {
          const id = c.id as TradicionalId;
          return {
            id: c.id,
            nombre: capital(c.name),
            precio: c.price,
            aparte: conDescuento(c.price),
            descripcion: `${id === "clasica" ? `${TRADICIONAL_OPCION[id]} de hormigón armado` : TRADICIONAL_OPCION[id]}. ${c.description}`,
            detalle: <ul className="opcion-lista">{DETALLE[id].map((d) => <li key={d}>{d}</li>)}</ul>,
            foto: { src: `/images/disenador/${id}.webp`, srcSet: `/images/disenador/${id}-720.webp 720w, /images/disenador/${id}.webp 1440w`, ancho: 1440, alto: 1200, alt: `Casa ilustrativa con terminación ${capital(c.name)}` },
          };
        })}
      />
      <section id="descuento" data-tema="papel" aria-labelledby="descuento-title" className="aire">
        <div className="lienzo grid gap-x-16 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Reveal as="h2" id="descuento-title" className="titulo-2">{TRADICIONAL_TEXTOS.tramosTitulo}</Reveal>
            <p className="bajada mt-5">{TRADICIONAL_TEXTOS.tramosIntro}</p>
          </div>
          <div className="lg:col-span-7">
            <table className="tramos">
              <caption className="sr-only">Precio por m² según la superficie</caption>
              <thead><tr className="rotulo text-muted-foreground"><th scope="col">Superficie</th><th scope="col">Esencial</th><th scope="col">Clásica</th></tr></thead>
              <tbody>
                {volumeTierRows().map((tier) => (
                  <tr key={tier.desde}>
                    <th scope="row"><span className="titulo-4 block">{tier.hasta === null ? `${tier.desde} m² o más` : `${tier.desde} a ${tier.hasta} m²`}</span><span className="mt-1 block font-normal text-muted-foreground">{tier.descuento > 0 ? `${tier.descuento}% menos por m²` : "Tarifa base"}</span></th>
                    <td className="titulo-4 cifras">{formatUSD(discountedRate(esencial.price, tier.desde))}</td>
                    <td className="titulo-4 cifras">{formatUSD(discountedRate(clasica.price, tier.desde))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      <Franja id="por-dentro" src="/images/servicios/tradicional.webp" alt="Casa de ladrillo común en obra: las paredes suben en escalera, con dintel de hormigón en la ventana, losa y el revoque empezado" titulo="Ladrillo, hormigón armado y revoque">
        <p className="bajada">La mampostería da cuerpo a la pared, los elementos de hormigón armado la rodean y la refuerzan, y el revoque la empareja y la deja lista para pintar.</p>
        <div className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
          <BotonPagina to="/" hash="sistemas">Ver la pared capa por capa</BotonPagina>
          <BotonPagina aspecto="linea" to="/disenar">Diseñar mi casa en 3D</BotonPagina>
        </div>
      </Franja>
      <Alcance titulo={TRADICIONAL_TEXTOS.incluyeTitulo} incluye={incluyeFor().map(({ titulo, texto }) => ({ titulo, texto }))} noIncluye={TRADICIONAL_NO_INCLUYE} nota={TRADICIONAL_TEXTOS.exclusiones} />
      <Plazos sistema="tradicional" titulo="Plazos orientativos">
        <p className="bajada">Una vivienda de 48 a 60 m² demora entre 4,5 y 10 meses; una de 80 a 100 m², entre 6 y 16.</p>
      </Plazos>
      <PagoPorAvance />
      <Distancia sistema="tradicional" />
      <ObrasReales titulo="De cuando éramos la Familia Sánchez" bajada="Dos obras que la familia dirigió antes de que existiera SCH Construcciones." slugs={["complejo-alvear", "le-sirenuse"]} />
    </ServicePage>
  );
}
