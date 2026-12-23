import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { beforeAfterFor } from "@/data/beforeAfter";
import { PROJECT_STORIES, type ProjectStory } from "@/data/projectStories";
import { SITE_URL } from "@/data/servicios";
import { whatsappUrl } from "@/lib/contactInquiry";
import { AREA_MAX, AREA_MIN } from "@/lib/cotizador";
import { EN_CELULAR, responsive } from "@/lib/img";
import { Reveal } from "@/lib/motion";
import { FILAS, columnasDe, epocaDe, medidasDe, nombreDe, recordarObra, renglonesDeNombre, siluetaDe } from "@/lib/obra";
import { medida } from "@/lib/texto";
import { Barras } from "@/components/sitio/Barras";
import { BotonEnlace, BotonPagina } from "@/components/sitio/Boton";
import { Titular } from "@/components/sitio/Titular";
import { BeforeAfter } from "./BeforeAfter";
import { ConversionEvents } from "./ConversionEvents";
import { FloatingWhatsApp } from "./FloatingWhatsApp";
import { Lightbox } from "./Lightbox";
import { ParedChica } from "./ParedChica";
import { ShareButtons } from "./ShareButtons";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import "./obra.css";

/** Todas las obras se dibujan a la misma escala: la superficie más grande ocupa todo el ancho. */
const COLUMNAS = Math.max(...PROJECT_STORIES.flatMap((p) => medidasDe(p.data).superficies.map((s) => columnasDe(s.m2))));

function Metros({ m2 }: { m2: number }) {
  const ancho = columnasDe(m2);
  const juntas = [...Array.from({ length: ancho - 1 }, (_, i) => `M${i + 1} 0V${FILAS}`), ...Array.from({ length: FILAS - 1 }, (_, i) => `M0 ${i + 1}H${ancho}`)].join("");
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${ancho} ${FILAS}`} style={{ width: `${(ancho / COLUMNAS) * 100}%` }}>
      <path d={siluetaDe(m2)} fill="currentColor" />
      <path d={juntas} fill="none" stroke="var(--background)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Superficies({ project }: { project: ProjectStory }) {
  const { superficies, datos } = medidasDe(project.data);
  return (
    <Reveal as="section" entrada="interior" aria-labelledby="medidas-title" className="mt-14">
      <h2 id="medidas-title" className="titulo-3">{superficies.length ? "Metro por metro" : "Datos de la obra"}</h2>
      {superficies.length > 0 && (
        <>
          <p className="mt-2 text-muted-foreground">Cada cuadro es un metro cuadrado.{superficies.some((s) => s.afuera) && " En dorado, los espacios de afuera."}</p>
          <ul className="metros mt-7">
            {superficies.map((s) => (
              <li key={s.rotulo} data-afuera={s.afuera || undefined}>
                <span className="flex flex-wrap items-baseline gap-x-3"><b className="titulo-4 cifras">{medida(s.m2)} m²</b><span>{nombreDe(s)}</span></span>
                <Metros m2={s.m2} />
              </li>
            ))}
          </ul>
        </>
      )}
      {datos.length > 0 && (
        <dl className="mt-7 border-t border-border">
          {datos.map(([rotulo, valor]) => <div key={rotulo} className="flex flex-wrap justify-between gap-x-6 border-b border-border py-3"><dt className="text-muted-foreground">{rotulo}</dt><dd className="font-semibold">{valor}</dd></div>)}
        </dl>
      )}
    </Reveal>
  );
}

/** Las demás obras, en la misma pared de la home pero más baja. Arranca abierta en la que sigue. */
function OtrasObras({ actual }: { actual: number }) {
  const sigue = (actual + 1) % PROJECT_STORIES.length;
  const [activa, setActiva] = useState(sigue);
  const obra = PROJECT_STORIES[activa];
  const foto = responsive(obra.photo);
  return (
    <section id="otras-obras" data-tema="noche" aria-labelledby="otras-title" className="pt-[clamp(3.5rem,6vw,6rem)]">
      <div className="lienzo">
        <Link to="/proyectos/$slug" params={{ slug: obra.slug }} className="group block">
          <span className="text-muted-foreground">{activa === sigue ? "Siguiente obra" : activa === actual ? "La obra que estás viendo" : "Otra obra"}</span>
          <span className="mt-2 flex items-end justify-between gap-6">
            <h2 id="otras-title" key={obra.slug} className="titulo-1 fade-up">{obra.name}</h2>
            <Barras className="mb-[0.18em] text-[clamp(1.6rem,3.4vw,3.4rem)] text-primary" />
          </span>
          <img src={foto.src} srcSet={foto.srcSet} sizes="92vw" alt="" width={obra.size[0]} height={obra.size[1]} loading="lazy" decoding="async" className="mt-7 aspect-[4/3] w-full object-cover lg:hidden" style={{ objectPosition: `${obra.focus[0]}% ${obra.focus[1]}%` }} />
        </Link>
      </div>
      <ParedChica obras={PROJECT_STORIES} activa={activa} onActiva={setActiva} actual={actual} etiqueta="Todas las obras" />
      <div className="lienzo pb-[clamp(3.5rem,6vw,6rem)] pt-8"><Link to="/" hash="proyectos" className="enlace inline-flex min-h-11 items-center font-semibold">Ver todas las obras juntas</Link></div>
    </section>
  );
}

export function ProjectExperience({ project }: { project: ProjectStory }) {
  /** Imagen de la ficha que está abierta en grande. */
  const [abierta, setAbierta] = useState<number | null>(null);
  useEffect(() => recordarObra(project.slug), [project.slug]);

  const foto = responsive(project.photo);
  const actual = PROJECT_STORIES.findIndex((p) => p.slug === project.slug);
  const pares = beforeAfterFor(project.slug);
  const renglones = renglonesDeNombre(project.name);
  const cuando = epocaDe(project);
  // Solo las que son una casa entera, en los m² con los que trabaja el cotizador.
  const casa = medidasDe(project.data).superficies.find((s) => s.rotulo === "Superficie" && Number.isInteger(s.m2) && s.m2 >= AREA_MIN && s.m2 <= AREA_MAX);

  return (
    <>
      <SiteHeader home={false} tema="papel" /><ConversionEvents />
      <main id="contenido">
        <section id="obra" data-tema="papel" aria-labelledby="obra-title" className="obra">
          <figure className="obra-foto" style={{ "--r": `${project.size[0]} / ${project.size[1]}`, "--foco": `${project.focus[0]}% ${project.focus[1]}%` } as CSSProperties}>
            <img src={foto.src} srcSet={foto.srcSet} sizes={`${EN_CELULAR}, (min-width: 1024px) 59vw, 100vw`} alt={project.alt} width={project.size[0]} height={project.size[1]} fetchPriority="high" decoding="async" />
          </figure>
          <div className="obra-ficha">
            <Link to="/" hash="proyectos" className="group inline-flex min-h-11 items-center gap-3 font-semibold"><Barras hacia="izquierda" className="text-primary" /> <span className="enlace">Todas las obras</span></Link>
            <Titular as="h1" id="obra-title" className="mt-7" texto={project.name} lineas={renglones} alto={renglones.length > 1 ? 13.5 : 17} />
            <p className="mt-7 flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">{[cuando, project.location].filter(Boolean).map((d) => <span key={d}>{d}</span>)}</p>
            <p className="titulo-3 mt-6">{project.subtitle}</p>
            <p className="mt-4 max-w-[60ch]">{project.description}</p>
            <div className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
              <BotonEnlace href={whatsappUrl(`Hola SCH, vi el proyecto ${project.name} y quiero consultar por mi obra.`)}>Quiero algo así</BotonEnlace>
              {casa && <BotonPagina aspecto="linea" to="/cotizar" search={{ m2: casa.m2 }}>Cotizar {medida(casa.m2)} m²</BotonPagina>}
            </div>

            <Superficies project={project} />

            {project.spaces.length > 0 && (
              <section aria-labelledby="espacios-title" className="mt-14">
                <h2 id="espacios-title" className="titulo-3">Espacios y trabajos</h2>
                <ul className="obra-lista mt-5">{project.spaces.map((espacio) => <li key={espacio}>{espacio}</li>)}</ul>
              </section>
            )}
            {project.note && <p className="mt-8 bg-card p-6 text-card-foreground">{project.note}</p>}
          </div>
        </section>

        {pares.length > 0 && (
          <section id="antes-y-despues" data-tema="noche" aria-labelledby="antes-despues-title" className="aire">
            <div className="lienzo">
              <h2 id="antes-despues-title" className="titulo-2">Antes y después</h2>
              <div className="mt-10 grid gap-10 lg:grid-cols-2">{pares.map((par) => <BeforeAfter key={par.before} pair={par} />)}</div>
            </div>
          </section>
        )}

        <section id="ficha" data-tema="claro" aria-labelledby="ficha-title" className="aire">
          <div className="lienzo grid gap-x-16 gap-y-12 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 id="ficha-title" className="titulo-2">La ficha original</h2>
              <p className="bajada mt-5 max-w-[36ch]">Los datos de esta página salen de acá. Tocá una imagen para verla completa.</p>
              <div className="mt-12">
                <h3 className="titulo-4">Compartí esta obra</h3>
                <ShareButtons url={`${SITE_URL}/proyectos/${project.slug}`} title={project.preSCH ? `${project.name} · Familia Sánchez, antes de SCH` : `${project.name} · SCH Construcciones`} text={project.subtitle} item={project.slug} />
              </div>
            </div>
            <ul className={`grid grid-cols-2 items-start gap-3 sm:gap-5 lg:col-span-7 ${project.images.length > 2 ? "sm:grid-cols-3" : ""}`}>
              {project.images.map((src, i) => {
                const image = responsive(src);
                return (
                  <li key={src}>
                    <button type="button" onClick={() => setAbierta(i)} aria-label={`Ver en grande la imagen ${i + 1} de ${project.images.length} de ${project.name}`} className="obra-documento">
                      <img src={image.src} srcSet={image.srcSet} sizes="(min-width: 1024px) 28vw, 46vw" alt={`${project.name}: ${i === 0 ? "presentación de la obra" : `ficha con los datos${project.images.length > 2 ? `, ${i}` : ""}`}`} width={1600} height={1987} loading="lazy" decoding="async" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <OtrasObras actual={actual} />
      </main>
      <SiteFooter home={false} /><FloatingWhatsApp />
      {abierta !== null && <Lightbox project={project} inicial={abierta} onClose={() => setAbierta(null)} />}
    </>
  );
}
