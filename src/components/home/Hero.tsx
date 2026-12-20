import { useRef } from "react";
import { ArrowRight } from "lucide-react";
import { CountUp, Words, delay, useHeroExit } from "@/lib/motion";
import { MagneticLink } from "./MagneticLink";
import { Button } from "@/components/ui/button";
import { whatsappUrl } from "@/lib/contactInquiry";
import { HeroSheet } from "@/components/plano/HeroSheet";

/** Quiénes somos y qué hicimos / qué hacemos hoy. Datos declarados por la empresa; nada de esto se repite más abajo. */
const TIMELINE: [label: string, text: string][] = [
  ["Ayer", "Dirigimos obras de gran porte por todo el país: edificios, complejos habitacionales y centros hospitalarios."],
  ["Hoy", "Construimos cabañas y viviendas en woodframe y tradicional, reformas, ampliaciones y mobiliario a medida."],
];

/**
 * Portada "Plano a obra": a la izquierda quién es SCH y qué hace; a la derecha una lámina que pasa del plano
 * (maqueta woodframe) a la obra real (fotos de Lo de Cata y otras obras). En celular la lámina va entre el
 * titular y el detalle, para que lo primero que se lea sea qué hace SCH.
 */
export function Hero() {
  const sectionRef = useRef<HTMLElement>(null);
  useHeroExit(sectionRef);

  return (
    <section ref={sectionRef} id="inicio" aria-labelledby="hero-title" className="texture-dark relative isolate overflow-hidden bg-background">
      {/* Retícula de plano de fondo, desvanecida hacia los bordes. */}
      <div aria-hidden="true" className="plano-grid plano-grid-fade absolute inset-0 -z-10 text-foreground" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-background to-transparent" />

      <div className="hero-content relative mx-auto grid min-h-[100svh] w-full max-w-7xl gap-x-12 gap-y-10 px-5 pb-14 pt-28 lg:grid-cols-12 lg:content-center lg:px-8 lg:pb-16 lg:pt-32">
        <div className="lg:col-span-6 lg:row-start-1">
          <p className="hero-rise plano-label flex flex-wrap items-center gap-x-3 gap-y-1 text-primary" style={delay(150)}>
            <span aria-hidden="true" className="hero-rule h-px w-10 bg-primary" style={delay(150)} />
            <span>SCH Construcciones</span>
            <span aria-hidden="true" className="hidden text-foreground/40 sm:inline">/</span>
            <span className="text-foreground/70">Punta del Diablo, Rocha</span>
          </p>

          {/* La cifra: el texto accesible es estático; la cuenta animada se oculta a los lectores de pantalla. */}
          <p className="sr-only">Más de 40 años de experiencia en el rubro de la construcción.</p>
          <p aria-hidden="true" className="hero-rise mt-6 flex items-end gap-4 sm:gap-6" style={delay(280)}>
            <span className="hero-figure -ml-1 font-display text-7xl font-semibold leading-[0.8] tracking-[-0.04em] sm:text-8xl xl:text-[8.5rem]">
              +<CountUp to={40} duration={2200} />
            </span>
            <span className="plano-label pb-1 leading-[1.8] text-foreground/75 sm:pb-2">
              años de experiencia<br />en el rubro
            </span>
          </p>

          <h1 id="hero-title" className="hero-words mt-7 font-display text-[1.9rem] font-semibold uppercase leading-[1] tracking-[-0.02em] text-foreground sm:text-5xl lg:text-[2.6rem] xl:text-[3.1rem]">
            <span className="sr-only">SCH Construcciones: </span>
            <span className="block" style={delay(480)}><Words text="Construimos más que espacios." /></span>{" "}
            <span className="block text-primary" style={delay(700)}><Words text="Construimos confianza." /></span>
          </h1>

          <p className="hero-rise mt-6 max-w-xl text-base leading-7 text-foreground/85" style={delay(900)}>
            Más de 40 años de experiencia familiar en construcción. Desde 2015, desarrollando proyectos en Punta del Diablo, Rocha, con planificación, calidad y compromiso en cada etapa.
          </p>

          <div className="hero-rise mt-8 flex flex-col gap-3 sm:flex-row" style={delay(1050)}>
            <Button asChild className="h-auto rounded-none whitespace-normal p-0"><MagneticLink href={whatsappUrl("Hola SCH, quiero consultar por la construcción de una vivienda")} target="_blank" rel="noopener noreferrer" className="group inline-flex min-h-14 items-center justify-center gap-3 bg-primary px-7 text-xs font-semibold uppercase tracking-[0.18em] text-primary-foreground hover:bg-foreground">
              Quiero construir mi proyecto <ArrowRight aria-hidden="true" className="size-4 transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none" />
            </MagneticLink></Button>
            <Button asChild variant="outline" className="h-auto rounded-none whitespace-normal p-0"><MagneticLink href="#proyectos" className="inline-flex min-h-14 items-center justify-center border border-foreground/40 bg-transparent px-7 text-xs font-semibold uppercase tracking-[0.18em] text-foreground hover:border-foreground hover:bg-foreground/10">
              Explorar nuestros proyectos
            </MagneticLink></Button>
          </div>
        </div>

        <div className="hero-rise lg:col-span-6 lg:col-start-7 lg:row-span-2 lg:row-start-1 lg:self-center" style={delay(400)}>
          <HeroSheet sectionRef={sectionRef} />
        </div>

        <dl className="hero-rise grid gap-5 border-t border-foreground/20 pt-6 sm:grid-cols-2 sm:gap-8 lg:col-span-6 lg:row-start-2" style={delay(1200)}>
          {TIMELINE.map(([label, text]) => (
            <div key={label}>
              <dt className="plano-label flex items-center gap-3 text-primary">
                <span aria-hidden="true" className="h-px w-6 bg-primary" />
                {label}
              </dt>
              <dd className="mt-2 text-sm leading-7 text-foreground/80">{text}</dd>
            </div>
          ))}
          <p className="plano-label flex items-center gap-3 text-foreground/55 sm:col-span-2">
            <span aria-hidden="true" className="relative block h-px w-10 overflow-hidden bg-foreground/20"><span className="scroll-cue-x absolute inset-y-0 left-0 block w-1/2 bg-primary" /></span>
            Construir confianza. Edificar futuro.
          </p>
        </dl>
      </div>

    </section>
  );
}
