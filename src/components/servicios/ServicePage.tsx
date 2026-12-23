import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { SERVICE_LINKS, type ServiceFaq } from "@/data/servicios";
import { CONTACT } from "@/data/projects";
import { formatUSD, type SystemId } from "@/lib/cotizador";
import { EN_CELULAR, responsive } from "@/lib/img";
import { Reveal } from "@/lib/motion";
import { ConversionEvents } from "@/components/home/ConversionEvents";
import { FloatingWhatsApp } from "@/components/home/FloatingWhatsApp";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { Barras } from "@/components/sitio/Barras";
import { BotonEnlace, BotonPagina } from "@/components/sitio/Boton";
import { Titular, type Linea } from "@/components/sitio/Titular";
import "./servicios.css";

type ServicePageProps = {
  /** Ruta de esta página: sirve para no ofrecerla otra vez al final. */
  ruta: (typeof SERVICE_LINKS)[number]["to"];
  title: string;
  lineas: readonly Linea[];
  alto: number;
  celular: { lineas: readonly Linea[]; alto: number };
  intro: string;
  /** Precio por m² más bajo del sistema. Mobiliario se cotiza por pieza y no lleva. */
  desde?: number;
  /** Sistema con el que abre el cotizador. */
  sistema?: SystemId;
  foto: { src: string; alt: string; ancho: number; alto: number; foco?: string; pie: ReactNode };
  /** Enlace de WhatsApp con el mensaje ya escrito para este servicio. */
  whatsapp: string;
  faqs: ServiceFaq[];
  cierre: { titulo: string; lineas: readonly Linea[]; alto: number; celular: { lineas: readonly Linea[]; alto: number }; texto: string };
  children: ReactNode;
};

/** Página de un servicio: título a medida, una imagen grande con su pie, las secciones propias, preguntas y pedido de presupuesto. */
export function ServicePage({ ruta, title, lineas, alto, celular, intro, desde, sistema, foto, whatsapp, faqs, cierre, children }: ServicePageProps) {
  const imagen = responsive(foto.src);
  const otros = SERVICE_LINKS.filter((link) => link.to !== ruta);
  return (
    <>
      <SiteHeader home={false} tema="papel" /><ConversionEvents />
      <main id="contenido">
        <section id="servicio" data-tema="papel" aria-labelledby="servicio-title" className="servicio">
          <div className="lienzo">
            <Link to="/" hash="servicios" className="group inline-flex min-h-11 items-center gap-3 font-semibold"><Barras hacia="izquierda" className="text-primary" /> <span className="enlace">Todos los servicios</span></Link>
            <Titular as="h1" id="servicio-title" className="mt-5 text-primary lg:mt-6" texto={title} lineas={lineas} alto={alto} celular={celular} />
          </div>
          <div className="servicio-apertura">
            <figure className="servicio-foto">
              <img src={imagen.src} srcSet={imagen.srcSet} sizes={`${EN_CELULAR}, (min-width: 1024px) 66vw, 100vw`} alt={foto.alt} width={foto.ancho} height={foto.alto} fetchPriority="high" decoding="async" style={foto.foco ? { objectPosition: foto.foco } : undefined} />
              <figcaption className="rotulo text-muted-foreground">{foto.pie}</figcaption>
            </figure>
            <div className="servicio-ficha">
              <p>{intro}</p>
              {desde !== undefined && <p className="servicio-precio"><span className="rotulo text-muted-foreground">Desde</span> <b>{formatUSD(desde)}</b> <span className="rotulo text-muted-foreground">por m²</span></p>}
              <div className="mt-7 grid gap-2.5">
                <BotonEnlace href={whatsapp}>Consultar por WhatsApp</BotonEnlace>
                {sistema && <BotonPagina aspecto="linea" to="/cotizar" search={{ sistema }}>Calcular el precio de mi casa</BotonPagina>}
              </div>
            </div>
          </div>
        </section>

        {children}

        <section id="preguntas" data-tema="papel" aria-labelledby="faq-servicio" className="aire">
          <div className="lienzo">
            <Reveal as="h2" id="faq-servicio" className="titulo-2">Preguntas frecuentes</Reveal>
            <div className="servicio-preguntas">
              {faqs.map((faq) => <div key={faq.question}><h3 className="titulo-4">{faq.question}</h3><p className="mt-3">{faq.answer}</p></div>)}
            </div>
          </div>
        </section>

        <section id="presupuesto" data-tema="mar" aria-labelledby="cta-servicio" className="aire">
          <div className="lienzo">
            <Reveal entrada="interior"><Titular id="cta-servicio" texto={cierre.titulo} lineas={cierre.lineas} alto={cierre.alto} celular={cierre.celular} /></Reveal>
            <div className="mt-9 grid items-end gap-x-16 gap-y-8 lg:mt-12 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <p className="bajada">{cierre.texto}</p>
                <p className="mt-4 text-muted-foreground">SCH Construcciones, {CONTACT.address}. <span className="whitespace-nowrap">WhatsApp {CONTACT.whatsappLabel}.</span></p>
              </div>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap lg:col-span-6 lg:justify-end">
                <BotonEnlace href={whatsapp}>Pedir presupuesto por WhatsApp</BotonEnlace>
                {sistema && <BotonPagina aspecto="linea" to="/cotizar" search={{ sistema }}>Cotizar online</BotonPagina>}
              </div>
            </div>
          </div>
        </section>

        <nav aria-label="Otros servicios" data-tema="claro" className="servicio-otros">
          {otros.map((link) => (
            <Link key={link.to} to={link.to} className="group">
              <span><b className="titulo-2 block">{link.label}</b><span className="mt-2 block text-muted-foreground">{link.detail}</span></span>
              <Barras className="!h-7 !w-8 text-primary" />
            </Link>
          ))}
        </nav>
      </main>
      <SiteFooter home={false} /><FloatingWhatsApp />
    </>
  );
}
