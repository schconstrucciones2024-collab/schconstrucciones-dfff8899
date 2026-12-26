import { Link } from "@tanstack/react-router";
import { FAMILY_CONTINUITY, PRE_SCH_PROJECTS, SCH_PROJECT_COUNT } from "@/data/projects";
import { INSTITUTIONAL_PHRASE, PILLAR_DEFS } from "@/data/pillars";
import { Reveal } from "@/lib/motion";
import { Barras } from "@/components/sitio/Barras";
import { Tablas } from "@/components/sitio/Titular";

/** La frase institucional, escrita como la suma que es: tres tablas, un igual y el resultado. */
const [SUMA, RESULTADO] = INSTITUTIONAL_PHRASE.split(" = ");
const SUMANDOS = SUMA.split(" + ").map((s, i) => (i ? `+ ${s}` : s));

export function Pillars() {
  return (
    <section id="pilares" data-tema="carbon" aria-labelledby="pilares-title" className="aire">
      <div className="lienzo">
        <Reveal as="h2" id="pilares-title" className="titulo-3 max-w-[24ch]">¿Por qué confiar tu proyecto a SCH?</Reveal>
        <Reveal as="blockquote" entrada="interior" className="mt-10 lg:mt-14">
          <p className="sr-only">«{INSTITUTIONAL_PHRASE}»</p>
          <Tablas lineas={[{ texto: SUMANDOS[0], alto: 8.4 }, { texto: SUMANDOS[1], alto: 12 }, { texto: SUMANDOS[2], alto: 12 }]} alto={12} junta={0.17} />
          <span aria-hidden="true" className="igual"><i /><i /></span>
          <Tablas lineas={[{ texto: RESULTADO, alto: 7.4 }]} alto={7.4} className="text-acento" />
        </Reveal>

        <ul className="mt-20 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:mt-28 lg:grid-cols-4">
          {PILLAR_DEFS.map((pilar, i) => {
            const to = pilar.evidence.to;
            const clase = "enlace group mt-3 inline-flex min-h-11 items-center gap-2.5 self-start font-semibold";
            return (
              <Reveal as="li" key={pilar.id} delay={i * 90} className="flex flex-col">
                <h3 className="titulo-3">{pilar.title}</h3>
                <p className="mt-3 max-w-[34ch] flex-1 text-muted-foreground">{pilar.text}</p>
                {"id" in to
                  ? <a href={`#${to.id}`} className={clase}>{pilar.evidence.label} <Barras className="text-acento" /></a>
                  : <Link to="/proyectos/$slug" params={{ slug: to.slug }} className={clase}>{pilar.evidence.label} <Barras className="text-acento" /></Link>}
              </Reveal>
            );
          })}
        </ul>

        <Reveal className="mt-20 grid items-start gap-x-10 gap-y-6 lg:mt-28 lg:grid-cols-12">
          <p className="titulo-3 lg:col-span-6"><a href="#proyectos" className="enlace">{SCH_PROJECT_COUNT} proyectos de SCH en Punta del Diablo</a>, con sus fotografías y datos originales.</p>
          <p className="text-muted-foreground lg:col-span-5 lg:col-start-8">
            Aparte, en Proyectos también están {PRE_SCH_PROJECTS.map((p) => p.name).join(" y ")}: obras de nuestra historia, de cuando éramos la Familia Sánchez, antes de que existiera SCH. {FAMILY_CONTINUITY}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
