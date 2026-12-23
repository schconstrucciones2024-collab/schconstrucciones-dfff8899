import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import { SERVICE_GROUPS, type ServiceGroup } from "@/data/serviceCatalog";
import { SERVICE_LINKS } from "@/data/servicios";
import { storyOf } from "@/data/projectStories";
import { whatsappUrl } from "@/lib/contactInquiry";
import { Reveal } from "@/lib/motion";
import { EN_CELULAR, responsive } from "@/lib/img";
import { Barras } from "@/components/sitio/Barras";
import { BotonEnlace } from "@/components/sitio/Boton";
import { WhatsAppIcon } from "./socialLinks";

/** Obra real que ilustra cada situación. */
const OBRA_DE: Record<string, string> = { "obra-nueva": "laslu", ampliaciones: "ampliacion-en-proceso", renovar: "transformacion-contenedor" };

/** Una situación del cliente: la pregunta es una tabla que se abre y muestra los servicios que la resuelven. */
function Situacion({ grupo, abierta, onAbrir }: { grupo: ServiceGroup; abierta: boolean; onAbrir: () => void }) {
  const id = useId();
  const obra = storyOf(OBRA_DE[grupo.id] ?? "laslu");
  const foto = responsive(obra.photo);
  return (
    <div className="situacion" data-abierta={abierta || undefined}>
      <h3>
        <button type="button" id={`${id}-t`} aria-expanded={abierta} aria-controls={`${id}-p`} onClick={onAbrir} className="situacion-boton">
          <span className="lienzo flex items-center justify-between gap-6">
            <span className="titulo-2">{grupo.question}</span>
            <Barras hacia={abierta ? "arriba" : "abajo"} className="!h-6 !w-7 text-primary" />
          </span>
        </button>
      </h3>
      <div id={`${id}-p`} role="region" aria-labelledby={`${id}-t`} inert={!abierta} className="situacion-panel">
        <div className="overflow-hidden">
          <div className="lienzo grid gap-x-16 gap-y-10 pb-16 pt-4 lg:grid-cols-12 lg:pb-24">
            <figure className="lg:col-span-5">
              <Link to="/proyectos/$slug" params={{ slug: obra.slug }} className="group block overflow-hidden">
                <img src={foto.src} srcSet={foto.srcSet} sizes={`${EN_CELULAR}, (min-width: 1024px) 38vw, 92vw`} alt={obra.alt} width={obra.size[0]} height={obra.size[1]} loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover transition-transform duration-700 ease-tabla group-hover:scale-[1.03] lg:aspect-[5/6]" style={{ objectPosition: `50% ${obra.focus[1]}%` }} />
              </Link>
              <figcaption className="rotulo mt-3 text-muted-foreground">Obra real: <Link to="/proyectos/$slug" params={{ slug: obra.slug }} className="enlace text-foreground">{obra.name}, {obra.location?.split(",")[0]}</Link></figcaption>
            </figure>
            <div className="lg:col-span-7">
              <ul className="grid gap-x-10 sm:grid-cols-2">
                {grupo.services.map((servicio) => (
                  <li key={servicio.id} className="flex flex-col border-t border-border py-6">
                    <h4 className="titulo-4">{servicio.title}</h4>
                    <p className="mt-2 text-muted-foreground">{servicio.problem}</p>
                    <p className="mt-2 flex-1">{servicio.value}</p>
                    <p className="mt-3 flex flex-wrap gap-x-6">
                      <a href={whatsappUrl(servicio.message)} target="_blank" rel="noopener noreferrer" aria-label={`Consultar por WhatsApp: ${servicio.title}`} className="enlace inline-flex min-h-11 items-center gap-2 font-semibold text-primary"><WhatsAppIcon size={18} /> Consultar</a>
                      {servicio.to && <Link to={servicio.to} className="enlace group inline-flex min-h-11 items-center gap-2 font-semibold">Ver detalle <Barras /></Link>}
                    </p>
                  </li>
                ))}
              </ul>
              <BotonEnlace href={whatsappUrl(grupo.message)} className="mt-6">{grupo.cta}</BotonEnlace>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Services() {
  const [abierta, setAbierta] = useState<string | null>(SERVICE_GROUPS[0]?.id ?? null);
  return (
    <section id="servicios" data-tema="papel" aria-labelledby="servicios-title" className="pt-[var(--aire)]">
      <div className="lienzo grid items-end gap-x-16 gap-y-8 pb-14 lg:grid-cols-12 lg:pb-20">
        <Reveal as="h2" id="servicios-title" className="titulo-1 lg:col-span-7">Una solución para cada etapa de tu propiedad</Reveal>
        <Reveal as="p" delay={120} className="bajada lg:col-span-5">
          Once servicios en tres caminos. Elegí el que se parece a tu situación y escribinos: cada botón abre WhatsApp con un mensaje listo sobre ese servicio.
        </Reveal>
      </div>

      {SERVICE_GROUPS.map((grupo) => (
        <Situacion key={grupo.id} grupo={grupo} abierta={abierta === grupo.id} onAbrir={() => setAbierta((id) => (id === grupo.id ? null : grupo.id))} />
      ))}

      <nav aria-label="Páginas de servicios" className="border-t border-border">
        <ul className="grid md:grid-cols-3">
          {SERVICE_LINKS.map((link) => {
            const dibujo = responsive(link.image);
            return (
              <li key={link.to} className="border-b border-border md:border-b-0 md:[&:not(:last-child)]:border-r">
                <Link to={link.to} className="group servicio-pagina">
                  <img src={dibujo.src} srcSet={dibujo.srcSet} sizes={`${EN_CELULAR}, (min-width: 768px) 34vw, 100vw`} alt="" width={800} height={600} loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
                  <span className="flex items-center justify-between gap-4 px-[var(--margen)] py-7 md:px-8">
                    <span><b className="titulo-4 block">{link.label}</b><span className="mt-1 block text-muted-foreground">{link.detail}</span></span>
                    <Barras className="!h-5 !w-6 text-primary" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="lienzo rotulo border-t border-border py-5 text-muted-foreground">Las tres imágenes son ilustraciones hechas en 3D, no obras de SCH.</p>
      </nav>
    </section>
  );
}
