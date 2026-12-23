import { useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { Link } from "@tanstack/react-router";
import { FAMILY_CONTINUITY, SCH_PROJECT_COUNT } from "@/data/projects";
import { PROJECT_STORIES, type ProjectStory } from "@/data/projectStories";
import { whatsappUrl } from "@/lib/contactInquiry";
import { EN_CELULAR, responsive } from "@/lib/img";
import { Reveal } from "@/lib/motion";
import { ultimaObra } from "@/lib/obra";
import { Barras } from "@/components/sitio/Barras";
import { BotonEnlace, BotonPagina } from "@/components/sitio/Boton";
import "./pared.css";

/** La tabla que está abierta al llegar, en escritorio. En el celular arranca abierta la primera (ver pared.css). */
const INICIAL = PROJECT_STORIES.findIndex((p) => p.slug === "lo-de-cata");

/** Lo que entra debajo de una tabla angosta: el año, o que es de antes de SCH. */
const marca = (p: ProjectStory) => (p.preSCH ? "Antes" : /^\d/.test(p.year) ? p.year : "");
const cuando = (p: ProjectStory) => (p.preSCH ? "Antes de SCH" : /^\d/.test(p.year) ? p.year : null);

function Datos({ obra, className = "" }: { obra: ProjectStory; className?: string }) {
  const datos = [cuando(obra), obra.location, obra.area].filter(Boolean);
  return <p className={`rotulo flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground ${className}`}>{datos.map((d) => <span key={d}>{d}</span>)}</p>;
}

function Acciones({ obra }: { obra: ProjectStory }) {
  return (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:gap-3">
      <BotonPagina to="/proyectos/$slug" params={{ slug: obra.slug }}>Conocer la obra</BotonPagina>
      <BotonEnlace aspecto="linea" hacia={null} href={whatsappUrl(`Hola SCH, vi el proyecto ${obra.name} y quiero consultar por mi obra.`)}>Quiero algo así</BotonEnlace>
    </div>
  );
}

/**
 * Obras reales como una pared de tablas: cada tabla es una foto, sin texto encima. Al pasar, enfocar o tocar una, se abre y
 * abajo aparece qué es. En el celular la pared va acostada y cada obra se abre en su lugar.
 */
export function Portfolio() {
  // Al volver de una obra, la pared queda abierta en esa.
  const [elegida, setElegida] = useState<number | null>(() => {
    const vista = PROJECT_STORIES.findIndex((p) => p.slug === ultimaObra());
    return vista < 0 ? null : vista;
  });
  const activa = elegida ?? INICIAL;
  const obra = PROJECT_STORIES[activa];

  // Con el dedo, el primer toque abre la tabla y el segundo entra a la obra. Con mouse o teclado ya está abierta al llegar.
  const alTocar = (i: number) => (event: MouseEvent<HTMLAnchorElement>) => {
    const abierta = event.currentTarget.parentElement?.getAttribute("data-abierta") === "true" || (elegida === null && event.currentTarget.offsetHeight > 200 && event.currentTarget.offsetWidth > 200);
    if (abierta || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    setElegida(i);
  };

  return (
    <section id="proyectos" data-tema="papel" aria-labelledby="proyectos-title" className="pt-[var(--aire)]">
      <div className="lienzo grid items-end gap-x-16 gap-y-6 lg:grid-cols-12">
        <Reveal as="h2" id="proyectos-title" className="titulo-1 lg:col-span-7">Resultados que perduran</Reveal>
        <Reveal as="p" delay={120} className="bajada lg:col-span-5">
          {SCH_PROJECT_COUNT} proyectos reales de SCH en Punta del Diablo y, al final, dos obras de la Familia Sánchez anteriores a la marca.
          <span className="hidden lg:inline"> Pasá por la pared y se abre cada una.</span>
          <span className="lg:hidden"> Tocá una foto para abrirla.</span>
        </Reveal>
      </div>

      <Reveal as="ul" entrada="interior" className="pared" data-elegida={elegida !== null || undefined} aria-label="Obras">
        {PROJECT_STORIES.map((p, i) => {
          const foto = responsive(p.photo);
          const abierta = elegida === i;
          return (
            <li
              key={p.slug}
              data-abierta={abierta || undefined}
              style={{ "--i": i, "--r": (p.size[0] / p.size[1]).toFixed(3), "--fx": p.focus[0] / 100, "--fy": `${p.focus[1]}%` } as CSSProperties}
              onPointerEnter={(e: PointerEvent) => { if (e.pointerType === "mouse") setElegida(i); }}
            >
              <Link to="/proyectos/$slug" params={{ slug: p.slug }} aria-label={`${p.name}${cuando(p) ? `, ${cuando(p)}` : ""}. ${p.subtitle}. Conocer la obra`} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setElegida(i); }} onClick={alTocar(i)} className="pared-foto" style={i === activa ? { viewTransitionName: "obra-foto" } : undefined}>
                <img src={foto.src} srcSet={foto.srcSet} sizes={`${EN_CELULAR}, (min-width: 1024px) ${i === activa ? "42vw" : "400px"}, 92vw`} alt={p.alt} width={p.size[0]} height={p.size[1]} loading="lazy" decoding="async" />
              </Link>
              <span aria-hidden="true" className="pared-marca rotulo cifras">{marca(p)}</span>
              <div className="pared-ficha">
                <button type="button" onClick={() => setElegida(abierta ? null : i)} aria-expanded={abierta} className="flex min-h-12 w-full items-center justify-between gap-4 text-left">
                  <span className="titulo-4">{p.name}</span>
                  <span className="flex shrink-0 items-center gap-3"><span className="rotulo cifras text-muted-foreground">{marca(p)}</span><Barras hacia={abierta ? "arriba" : "abajo"} className="text-primary" /></span>
                </button>
                <div className="pared-detalle"><div className="overflow-hidden"><div className="pb-7 pt-1">
                  <Datos obra={p} />
                  <p className="my-4">{p.description}</p>
                  <Acciones obra={p} />
                </div></div></div>
              </div>
            </li>
          );
        })}
      </Reveal>

      <div className="lienzo hidden pb-[var(--aire)] pt-10 lg:block">
        {obra && (
          <div key={obra.slug} className="fade-up grid min-h-[17rem] gap-x-16 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h3 className="titulo-2">{obra.name}</h3>
              <Datos obra={obra} className="mt-4" />
              {obra.preSCH && <p className="mt-4 max-w-[52ch] text-muted-foreground">Obra de cuando éramos la Familia Sánchez, antes de que existiera SCH Construcciones. {FAMILY_CONTINUITY}</p>}
            </div>
            <div className="lg:col-span-5">
              <p className="mb-6">{obra.description}</p>
              <Acciones obra={obra} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
