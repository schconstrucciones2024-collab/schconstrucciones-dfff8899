import { useCallback, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDownRight, ArrowUpRight, Expand, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FAMILY_CONTINUITY, SCH_PROJECT_COUNT } from "@/data/projects";
import { PROJECT_STORIES, type ProjectStory } from "@/data/projectStories";
import { whatsappUrl } from "@/lib/contactInquiry";
import { responsive } from "@/lib/img";
import { Reveal } from "@/lib/motion";
import { Cota, SheetMarks } from "@/components/plano/Plano";
import { sheetNumber } from "@/components/plano/sheet";
import { Lightbox } from "./Lightbox";
import { SectionHeading } from "./SectionHeading";

/** Número de lámina de cada obra dentro de la sección Proyectos (Lámina 05): 05.01, 05.02… */
const SECTION_SHEET = "05";
const sheetOf = (index: number) => `${SECTION_SHEET}.${sheetNumber(index + 1)}`;
const anchorOf = (project: ProjectStory) => `obra-${project.slug}`;
const yearOf = (project: ProjectStory) => (project.preSCH ? "Antes de SCH" : project.year);
const placeOf = (project: ProjectStory) => project.location?.split(",")[0];

/** Las portadas son afiches 4:5 con el título de la obra incluido: se muestran enteras, sin recortar. */
function Poster({ project, sizes, onOpen, priority = false }: { project: ProjectStory; sizes: string; onOpen: () => void; priority?: boolean }) {
  const image = responsive(project.src);
  return (
    <Button variant="ghost" type="button" onClick={onOpen} aria-label={`Ver galería de ${project.name}`} className="group block h-auto w-full whitespace-normal rounded-none p-0 text-left hover:bg-transparent">
      <span className="relative block aspect-[1600/1987] overflow-hidden bg-card">
        <img
          src={image.src}
          srcSet={image.srcSet}
          sizes={sizes}
          alt={project.alt}
          width={1600}
          height={1987}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          className="size-full object-cover"
        />
        <span className="plano-label absolute bottom-3 right-3 inline-flex items-center gap-1.5 bg-background/85 px-2.5 py-1.5 text-foreground opacity-0 backdrop-blur-sm transition-opacity duration-500 group-hover:opacity-100 group-focus-visible:opacity-100">
          <Expand aria-hidden="true" className="size-3.5" /> {project.images.length} imágenes
        </span>
      </span>
    </Button>
  );
}

/** Ficha técnica en HTML, con los datos de src/data/projectFacts.ts (los mismos de la ficha original). */
function Ficha({ project, limit }: { project: ProjectStory; limit?: number }) {
  return (
    <dl className="text-sm">
      {project.data.slice(0, limit).map(([label, value]) => (
        <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 border-b border-dashed border-border py-2.5 first:border-t first:border-solid">
          <dt className="text-foreground/65">{label}</dt>
          <dd className="plano-label text-right text-[0.75rem] text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Rótulo de la lámina: número, año y lugar, como el bloque de título de un plano. */
function Rotulo({ project, sheet }: { project: ProjectStory; sheet: string }) {
  return (
    <div className="rotulo text-foreground [grid-template-columns:minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1.6fr)]">
      <p className="plano-label"><span className="block text-foreground/50">Lámina</span>{sheet}</p>
      <p className="plano-label"><span className="block text-foreground/50">Año</span>{yearOf(project)}</p>
      <p className="plano-label truncate"><span className="block text-foreground/50">Lugar</span>{placeOf(project) ?? "—"}</p>
    </div>
  );
}

/** Índice de láminas: la lista de obras con año y superficie, para leer todo de un vistazo y saltar a cada una. */
function Indice({ projects }: { projects: ProjectStory[] }) {
  return (
    <Reveal className="mt-14">
      <div className="flex items-baseline justify-between gap-4 border-b border-foreground/25 pb-3">
        <h3 className="plano-label text-primary">Índice de láminas</h3>
        <p className="plano-label text-foreground/55">{SCH_PROJECT_COUNT} proyectos · Punta del Diablo</p>
      </div>
      <ol className="divide-y divide-border">
        {projects.map((project, i) => (
          <li key={project.slug} className="indice-row">
            <a href={`#${anchorOf(project)}`} className="group grid min-h-12 grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-x-4 py-3 sm:grid-cols-[4.5rem_minmax(0,1fr)_7rem_minmax(0,14rem)_1.5rem]">
              <span className="plano-label text-foreground/55">{sheetOf(i)}</span>
              <span className="truncate font-display text-lg font-medium transition-colors group-hover:text-primary">{project.name}</span>
              <span className="plano-label text-right text-foreground/70 sm:text-left">{project.year}</span>
              <span className="plano-label col-start-2 truncate text-foreground/55 sm:col-start-auto">{project.area ?? project.subtitle}</span>
              <ArrowDownRight aria-hidden="true" className="hidden size-4 text-foreground/40 transition-colors group-hover:text-primary sm:block" />
            </a>
          </li>
        ))}
      </ol>
    </Reveal>
  );
}

/** Obra más reciente, a gran formato: portada, ficha completa, ambientes y acciones. */
function Featured({ project, onOpen }: { project: ProjectStory; onOpen: () => void }) {
  return (
    <Reveal as="article" id={anchorOf(project)} aria-labelledby={`${anchorOf(project)}-t`} data-cota={`Lámina ${sheetOf(0)}`} className="obra-sheet sheet mt-16 scroll-mt-24 bg-background/50">
      <SheetMarks />
      <div className="grid lg:grid-cols-12">
        <div className="border-b border-border p-4 sm:p-6 lg:col-span-5 lg:border-b-0 lg:border-r">
          <Poster project={project} sizes="(min-width: 1024px) 38vw, 92vw" onOpen={onOpen} priority />
        </div>
        <div className="flex flex-col p-5 sm:p-8 lg:col-span-7 lg:p-10">
          <p className="plano-label text-primary">Obra más reciente · {project.year}</p>
          <h3 id={`${anchorOf(project)}-t`} className="mt-4 font-display text-3xl font-semibold leading-tight tracking-[-0.01em] sm:text-5xl">{project.name}</h3>
          <p className="mt-2 text-sm uppercase tracking-[0.18em] text-foreground/60">{project.subtitle}</p>
          {project.area && <Cota className="mt-8 max-w-md text-foreground" label={project.area} />}
          <p className="mt-6 max-w-2xl text-base leading-8 text-foreground/80">{project.description}</p>
          <div className="mt-8 grid gap-8 sm:grid-cols-2">
            <div>
              <p className="plano-label mb-3 text-foreground/55">Ficha</p>
              <Ficha project={project} />
            </div>
            {project.spaces.length > 0 && (
              <div>
                <p className="plano-label mb-3 text-foreground/55">Espacios</p>
                <ul className="space-y-2 text-sm leading-6 text-foreground/80">
                  {project.spaces.map((space) => <li key={space} className="flex gap-3"><span aria-hidden="true" className="mt-3 h-px w-3 shrink-0 bg-primary" />{space}</li>)}
                </ul>
              </div>
            )}
          </div>
          <div className="mt-auto flex flex-col gap-3 pt-10 sm:flex-row">
            <Button asChild className="h-auto min-h-12 rounded-none px-6 py-3 text-xs uppercase tracking-[0.14em]">
              <Link to="/proyectos/$slug" params={{ slug: project.slug }}>Conocer la obra <ArrowUpRight aria-hidden="true" /></Link>
            </Button>
            <Button asChild variant="outline" className="h-auto min-h-12 rounded-none bg-transparent px-6 py-3 text-xs uppercase tracking-[0.14em]">
              <a href={whatsappUrl(`Hola SCH, vi el proyecto ${project.name} y quiero consultar por mi obra.`)} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" /> Quiero algo así</a>
            </Button>
          </div>
        </div>
      </div>
      <Rotulo project={project} sheet={sheetOf(0)} />
    </Reveal>
  );
}

/** Lámina de obra: portada entera, título, ficha (primeras filas) y rótulo. */
function Sheet({ project, sheet, index, onOpen }: { project: ProjectStory; sheet: string; index: number; onOpen: () => void }) {
  return (
    <Reveal as="li" id={anchorOf(project)} delay={(index % 3) * 90} data-cota={`Lámina ${sheet}`} className="obra-sheet sheet flex scroll-mt-24 flex-col bg-background/50">
      <SheetMarks />
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <span className="plano-label text-primary">{sheet}</span>
        <span className="plano-label truncate text-foreground/55">{project.area ?? project.subtitle}</span>
      </div>
      <div className="p-3 sm:p-4">
        <Poster project={project} sizes="(min-width: 1280px) 28vw, (min-width: 640px) 45vw, 92vw" onOpen={onOpen} />
      </div>
      <div className="flex flex-1 flex-col px-4 pb-5 sm:px-5">
        <h3 className="font-display text-xl font-semibold leading-snug">{project.name}</h3>
        <p className="mt-1 text-sm leading-6 text-foreground/65">{project.subtitle}</p>
        <div className="mt-4"><Ficha project={project} limit={3} /></div>
        <Link to="/proyectos/$slug" params={{ slug: project.slug }} className="group mt-auto inline-flex min-h-11 items-center gap-2 self-start pt-4 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
          <span className="border-b border-primary/50 transition-colors group-hover:border-primary">Conocer la obra</span>
          <ArrowUpRight aria-hidden="true" className="size-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none" />
          <span className="sr-only">: {project.name}</span>
        </Link>
      </div>
      <Rotulo project={project} sheet={sheet} />
    </Reveal>
  );
}

export function Portfolio() {
  const [selected, setSelected] = useState<ProjectStory | null>(null);
  const close = useCallback(() => setSelected(null), []);
  const schProjects = PROJECT_STORIES.filter((project) => !project.preSCH);
  const history = PROJECT_STORIES.filter((project) => project.preSCH);
  const [featured, ...rest] = schProjects;

  return (
    <>
      <section id="proyectos" aria-labelledby="proyectos-title" className="surface-dark">
        <div aria-hidden="true" className="plano-grid absolute inset-0 -z-10 text-foreground opacity-60" />
        <div className="mx-auto max-w-7xl px-5 py-24 lg:px-8 lg:py-36">
          <Reveal>
            <SectionHeading sheet={SECTION_SHEET} eyebrow="Proyectos" title="Resultados que perduran" id="proyectos-title">
              <p className="mt-8 max-w-xl text-base leading-8 text-foreground/75 sm:text-lg">{SCH_PROJECT_COUNT} proyectos reales de SCH en Punta del Diablo, cada uno con su lámina: portada, ficha con las superficies documentadas y la historia de la obra. Tocá una portada para ver la galería.</p>
            </SectionHeading>
          </Reveal>

          <Indice projects={schProjects} />

          {featured && <Featured project={featured} onOpen={() => setSelected(featured)} />}

          <ul className="mt-12 grid gap-8 sm:grid-cols-2 xl:grid-cols-3" aria-label="Más obras de SCH Construcciones">
            {rest.map((project, i) => <Sheet key={project.slug} project={project} sheet={sheetOf(i + 1)} index={i} onOpen={() => setSelected(project)} />)}
          </ul>

          {history.length > 0 && (
            <>
              <Reveal className="mt-24 grid gap-8 border-t border-primary/40 pt-12 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <p className="plano-label text-primary">Antes de SCH · Nuestra historia</p>
                  <h3 className="mt-4 font-display text-3xl font-semibold leading-tight sm:text-4xl">Obras de la Familia Sánchez</h3>
                </div>
                <p className="max-w-2xl text-base leading-8 text-foreground/75 lg:col-span-7 lg:pt-8">Estas obras son de cuando éramos la Familia Sánchez, antes de que existiera SCH Construcciones. {FAMILY_CONTINUITY}</p>
              </Reveal>
              <ul className="mt-12 grid gap-8 sm:grid-cols-2 xl:grid-cols-3" aria-label="Obras de la Familia Sánchez, anteriores a SCH Construcciones">
                {history.map((project, i) => <Sheet key={project.slug} project={project} sheet={`H.${sheetNumber(i + 1)}`} index={i} onOpen={() => setSelected(project)} />)}
              </ul>
            </>
          )}
        </div>
      </section>
      {/* Fuera de la sección: así el visor queda por encima del header fijo (la sección crea su propio contexto de apilado). */}
      {selected && <Lightbox project={selected} onClose={close} />}
    </>
  );
}
