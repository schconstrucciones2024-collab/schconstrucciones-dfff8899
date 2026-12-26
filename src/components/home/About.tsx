import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Reveal } from "@/lib/motion";
import { Barras } from "@/components/sitio/Barras";
import { TomasAereas } from "@/components/costa/TomasAereas";

const obra = (slug: string, texto: string) => (
  <Link to="/proyectos/$slug" params={{ slug }} className="group enlace inline-flex min-h-11 items-center gap-2.5 font-semibold">{texto} <Barras /></Link>
);

/**
 * Historia de la familia (datos declarados por la empresa), de hoy hacia los cimientos. Va apilada como las tablas del logo:
 * el sol arriba, el mar abajo y la experiencia de la familia sosteniendo todo.
 */
const TABLAS: { cuando: string; texto: string; enlaces?: ReactNode; clase: string }[] = [
  {
    cuando: "Hoy",
    texto: "Seguimos siendo la Familia Sánchez, ahora bajo el nombre de SCH Construcciones, con la misma familia al frente de cada proyecto. Construimos cabañas y viviendas en woodframe y tradicional, reformas, ampliaciones y mobiliario a medida.",
    clase: "historia-hoy",
  },
  { cuando: "2015", texto: "Empezamos a construir en el pueblo, con el proyecto fundacional: Pequeñas Diablitas.", enlaces: obra("pequenas-diablitas", "Ver la obra"), clase: "historia-2015" },
  { cuando: "2014", texto: "La familia se instala a vivir en Punta del Diablo.", clase: "historia-2014" },
  {
    cuando: "Ayer",
    texto: "Dirigimos obras de gran porte por todo el país: edificios, complejos habitacionales y centros hospitalarios.",
    enlaces: <>{obra("le-sirenuse", "Le Sirenuse, Punta del Este")}{obra("complejo-alvear", "Complejo Alvear, Piriápolis")}</>,
    clase: "historia-ayer",
  },
];

export function About() {
  return (
    <section id="nosotros" data-tema="claro" aria-labelledby="nosotros-title">
      <div className="lienzo pt-[var(--aire)]">
        <div className="grid items-end gap-x-16 gap-y-8 lg:grid-cols-12">
          <Reveal as="h2" id="nosotros-title" className="titulo-1 lg:col-span-8">Una familia que construye para generaciones.</Reveal>
          <Reveal as="p" delay={120} className="bajada lg:col-span-4">
            Somos una familia de constructores. Lo que empezó como un oficio hoy es nuestro mayor propósito: crear hogares seguros y duraderos.
          </Reveal>
        </div>
      </div>

      <ol className="historia" aria-label="Nuestro camino, de hoy hacia atrás">
        {TABLAS.map(({ cuando, texto, enlaces, clase }, i) => (
          <Reveal as="li" key={cuando} delay={(TABLAS.length - 1 - i) * 90} className={`historia-tabla ${clase}`}>
            <span className="historia-cuando">{cuando}</span>
            <span className="historia-texto">{texto}</span>
            {enlaces && <span className="historia-enlaces">{enlaces}</span>}
          </Reveal>
        ))}
        <li className="historia-tabla historia-base">
          <span className="historia-cuando">+40</span>
          <span className="historia-texto bajada">Más de 40 años de experiencia familiar en construcción sostienen todo lo demás.</span>
        </li>
      </ol>
      <CoastBand />
      <TomasAereas />
    </section>
  );
}

/**
 * Costa de Punta del Diablo, la imagen completa (sin recortes) a todo el ancho.
 * Es una imagen ilustrada, no una fotografía de obra: el epígrafe lo dice.
 */
function CoastBand() {
  return (
    <figure data-tema="noche" className="relative">
      <img
        src="/images/costa-punta-del-diablo.webp"
        srcSet="/images/costa-punta-del-diablo-1200.webp 1200w, /images/costa-punta-del-diablo.webp 2334w"
        sizes="100vw"
        alt="Vista aérea de la costa de Punta del Diablo al atardecer, con rocas, playa y pueblo. Un cartel de mármol dice «Punta del Diablo: tu nuevo estándar» y muestra los logos de SCH Design y SCH Construcciones."
        width={2334}
        height={987}
        loading="lazy"
        decoding="async"
        className="block h-auto w-full"
      />
      <figcaption className="lienzo rotulo flex justify-between gap-6 py-4 text-tenue"><span>Punta del Diablo, Rocha</span><span>Ilustración</span></figcaption>
    </figure>
  );
}
