import { useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Minus } from "lucide-react";
import { PLAZOS } from "@/data/servicios";
import { storyOf } from "@/data/projectStories";
import { formatUSD, type CategoryId, type SystemId } from "@/lib/cotizador";
import { EN_CELULAR, responsive } from "@/lib/img";
import { Reveal } from "@/lib/motion";
import { medida } from "@/lib/texto";
import { ParedChica } from "@/components/home/ParedChica";
import { Barras } from "@/components/sitio/Barras";
import { BotonPagina } from "@/components/sitio/Boton";
import { Foto } from "@/components/sitio/Foto";
import { Tablas } from "@/components/sitio/Titular";
import { LogisticsTable } from "./LogisticsTable";

export type Opcion = {
  id: CategoryId;
  nombre: string;
  precio: number;
  /** Aclaración corta debajo del precio, por ejemplo el descuento por superficie. */
  aparte?: string;
  descripcion: string;
  detalle: ReactNode;
  foto: { src: string; srcSet?: string; ancho: number; alto: number; alt: string };
};

/** Las terminaciones de un sistema, una por renglón: así los precios quedan uno debajo del otro y se comparan de un vistazo. */
export function Opciones({
  titulo,
  bajada,
  sistema,
  opciones,
  nota,
}: {
  titulo: string;
  bajada: string;
  sistema: SystemId;
  opciones: Opcion[];
  nota?: string;
}) {
  return (
    <section id="opciones" data-tema="claro" aria-labelledby="opciones-title" className="aire">
      <div className="lienzo">
        <div className="grid items-end gap-x-16 gap-y-5 lg:grid-cols-12">
          <Reveal as="h2" id="opciones-title" className="titulo-1 lg:col-span-6">
            {titulo}
          </Reveal>
          <Reveal as="p" delay={120} className="bajada lg:col-span-6">
            {bajada}
          </Reveal>
        </div>
        <ul className="opciones">
          {opciones.map((o) => (
            <li key={o.id}>
              <Foto
                {...o.foto}
                sizes={`${EN_CELULAR}, (min-width: 1024px) 31vw, (min-width: 640px) 38vw, 92vw`}
                tablas={5}
                className="opcion-foto"
              />
              <div className="opcion-texto">
                <h3 className="titulo-2">{o.nombre}</h3>
                <p className="mt-4">{o.descripcion}</p>
                <div className="mt-5 text-muted-foreground">{o.detalle}</div>
              </div>
              <div className="opcion-precio">
                <p>
                  <b className="titulo-2 cifras whitespace-nowrap">{formatUSD(o.precio)}</b>{" "}
                  <span className="rotulo text-muted-foreground">por m²</span>
                </p>
                {o.aparte && <p className="rotulo mt-2 text-muted-foreground">{o.aparte}</p>}
                <BotonPagina
                  aspecto="linea"
                  chico
                  className="mt-5"
                  to="/cotizar"
                  search={{ sistema, terminacion: o.id }}
                >
                  Cotizar {o.nombre}
                </BotonPagina>
              </div>
            </li>
          ))}
        </ul>
        {nota && <p className="mt-8 max-w-[70ch]">{nota}</p>}
        <p className="rotulo mt-3 text-muted-foreground">
          Las imágenes son vistas del diseñador 3D, a modo ilustrativo.
        </p>
      </div>
    </section>
  );
}

/** Una ilustración a todo el ancho con lo que cuenta. El rótulo aclara siempre que no es una obra. */
export function Franja({
  id,
  src,
  alt,
  titulo,
  children,
  foco,
}: {
  id: string;
  src: string;
  alt: string;
  titulo: string;
  children: ReactNode;
  foco?: string;
}) {
  return (
    <section id={id} data-tema="noche" aria-labelledby={`${id}-title`}>
      <Foto
        src={src}
        alt={alt}
        ancho={1600}
        alto={900}
        sizes="100vw"
        tablas={8}
        foco={foco}
        className="franja-foto"
      />
      <div className="lienzo grid gap-x-16 gap-y-6 pb-[clamp(3.5rem,7vw,7rem)] pt-4 lg:grid-cols-12">
        <p className="rotulo text-muted-foreground lg:col-span-12">
          Ilustración: no es una obra de SCH.
        </p>
        <Reveal as="h2" id={`${id}-title`} className="titulo-2 mt-4 lg:col-span-6 lg:mt-8">
          {titulo}
        </Reveal>
        <Reveal delay={120} className="lg:col-span-6 lg:mt-8">
          {children}
        </Reveal>
      </div>
    </section>
  );
}

type Punto = string | { titulo: string; texto: string };

function Lista({ puntos, incluido }: { puntos: readonly Punto[]; incluido: boolean }) {
  const Icono = incluido ? Check : Minus;
  return (
    <ul className="alcance-lista">
      {puntos.map((p) => {
        const punto = typeof p === "string" ? { titulo: p, texto: null } : p;
        return (
          <li key={punto.titulo}>
            <Icono
              aria-hidden="true"
              className={incluido ? "text-primary" : "text-muted-foreground"}
            />
            <span>
              {punto.texto ? (
                <>
                  <b className="titulo-4 block">{punto.titulo}</b>
                  <span className="mt-1 block text-muted-foreground">{punto.texto}</span>
                </>
              ) : (
                punto.titulo
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Lo que entra en el precio y lo que no, lado a lado y con el mismo tamaño de letra: sin letra chica. */
export function Alcance({
  titulo = "Qué incluye",
  incluye,
  noIncluye,
  nota,
}: {
  titulo?: string;
  incluye: readonly Punto[];
  noIncluye: readonly string[];
  nota?: string;
}) {
  return (
    <div className="alcance">
      <section id="incluye" data-tema="mar" aria-labelledby="incluye-title">
        <Reveal as="h2" id="incluye-title" className="titulo-2">
          {titulo}
        </Reveal>
        <Lista puntos={incluye} incluido />
      </section>
      <section id="no-incluye" data-tema="papel" aria-labelledby="no-incluye-title">
        <Reveal as="h2" id="no-incluye-title" className="titulo-2">
          Qué no incluye
        </Reveal>
        <Lista puntos={noIncluye} incluido={false} />
        {nota && <p className="mt-8 text-muted-foreground">{nota}</p>}
      </section>
    </div>
  );
}

/** Largo de la regla, en meses. */
const REGLA = 16;
const SISTEMAS: Record<keyof typeof PLAZOS, string> = {
  woodframe: "Woodframe",
  tradicional: "Construcción tradicional",
};

/** Los plazos sobre una misma regla de meses: cada tabla va del plazo más corto al más largo. El otro sistema queda en gris, para comparar. */
export function Plazos({
  sistema,
  titulo,
  children,
}: {
  sistema: keyof typeof PLAZOS;
  titulo: string;
  children?: ReactNode;
}) {
  const otro = sistema === "woodframe" ? "tradicional" : "woodframe";
  return (
    <section id="plazos" data-tema="claro" aria-labelledby="plazos-title" className="aire">
      <div className="lienzo grid gap-x-16 gap-y-12 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <Reveal as="h2" id="plazos-title" className="titulo-2">
            {titulo}
          </Reveal>
          <div className="mt-5 max-w-[42ch]">{children}</div>
        </div>
        <Reveal entrada="interior" className="plazos lg:col-span-8">
          {([sistema, otro] as const).map((s) => (
            <div key={s} data-otro={s === otro || undefined}>
              <h3 className="titulo-4">
                {SISTEMAS[s]}
                {s === otro && (
                  <span className="rotulo ml-3 font-normal text-muted-foreground">
                    para comparar
                  </span>
                )}
              </h3>
              <ul>
                {PLAZOS[s].map((p, i) => (
                  <li
                    key={p.m2}
                    style={
                      {
                        "--desde": p.desde / REGLA,
                        "--largo": (p.hasta - p.desde) / REGLA,
                        "--i": i,
                      } as CSSProperties
                    }
                  >
                    <span className="plazos-rotulo">
                      <b className="cifras">
                        {medida(p.desde)} a {medida(p.hasta)} meses
                      </b>{" "}
                      <span>{p.m2}</span>
                    </span>
                    <i aria-hidden="true" />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p aria-hidden="true" className="plazos-regla rotulo cifras">
            {Array.from({ length: REGLA / 2 + 1 }, (_, i) => (
              <span key={i} style={{ "--en": (i * 2) / REGLA } as CSSProperties}>
                {i * 2}
                {i * 2 === REGLA && " meses"}
              </span>
            ))}
          </p>
        </Reveal>
      </div>
    </section>
  );
}

/** Cómo se paga: la frase de SCH, a todo el ancho. */
export function PagoPorAvance() {
  return (
    <section id="pago" data-tema="noche" aria-labelledby="pago-title" className="aire">
      <div className="lienzo">
        <h2 id="pago-title" className="titulo-4 text-muted-foreground">
          Pago por avance de obra
        </h2>
        <Reveal as="p" entrada="interior" className="mt-7">
          <span className="sr-only">No cobramos por adelantado: cobramos lo ejecutado.</span>
          <Tablas
            className="max-md:hidden"
            alto={5.4}
            lineas={[
              "No cobramos por adelantado",
              { texto: "Cobramos lo ejecutado", className: "text-primary" },
            ]}
          />
          <Tablas
            className="md:hidden"
            alto={11.5}
            lineas={[
              "No cobramos",
              "por adelantado",
              { texto: "Cobramos", className: "text-primary" },
              { texto: "lo ejecutado", className: "text-primary" },
            ]}
          />
        </Reveal>
      </div>
    </section>
  );
}

/** Obras lejos de Punta del Diablo: cuánto se suma según la distancia. */
export function Distancia({ sistema }: { sistema: SystemId }) {
  return (
    <section id="distancia" data-tema="claro" aria-labelledby="distancia-title" className="aire">
      <div className="lienzo grid gap-x-16 gap-y-10 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Reveal as="h2" id="distancia-title" className="titulo-2">
            Obras fuera de Punta del Diablo
          </Reveal>
          <p className="bajada mt-5">
            Se suma un costo logístico extra sobre el total de la obra. El cotizador ya lo calcula.
          </p>
          <BotonPagina aspecto="linea" className="mt-8" to="/cotizar" search={{ sistema }}>
            Calcularlo con mi distancia
          </BotonPagina>
        </div>
        <div className="lg:col-span-7">
          <LogisticsTable />
        </div>
      </div>
    </section>
  );
}

/** Obras reales de este sistema: la pared de la home en escritorio y una grilla de fotos en el celular. */
export function ObrasReales({
  titulo,
  bajada,
  slugs,
}: {
  titulo: string;
  bajada: string;
  slugs: readonly string[];
}) {
  const obras = slugs.map((slug) => storyOf(slug));
  const [activa, setActiva] = useState(0);
  const obra = obras[activa]!;
  return (
    <section id="obras" data-tema="papel" aria-labelledby="obras-title" className="aire">
      <div className="lienzo grid items-end gap-x-16 gap-y-5 lg:grid-cols-12">
        <Reveal as="h2" id="obras-title" className="titulo-1 lg:col-span-7">
          {titulo}
        </Reveal>
        <Reveal as="p" delay={120} className="bajada lg:col-span-5">
          {bajada}
        </Reveal>
      </div>
      <ParedChica obras={obras} activa={activa} onActiva={setActiva} etiqueta={titulo} />
      <div className="lienzo hidden items-baseline justify-between gap-8 pt-6 lg:flex">
        <p>
          <Link
            to="/proyectos/$slug"
            params={{ slug: obra.slug }}
            className="group inline-flex items-center gap-4"
          >
            <b className="titulo-3">{obra.name}</b> <Barras className="text-primary" />
          </Link>
          <span className="mt-1 block text-muted-foreground">
            {[obra.preSCH ? "Antes de SCH" : obra.year, obra.location].filter(Boolean).join(". ")}
          </span>
        </p>
        <Link
          to="/"
          hash="proyectos"
          className="enlace inline-flex min-h-11 items-center font-semibold"
        >
          Ver todas las obras
        </Link>
      </div>
      <ul className="lienzo mt-9 grid grid-cols-2 gap-x-3 gap-y-7 lg:hidden">
        {obras.map((o) => {
          const foto = responsive(o.photo);
          return (
            <li key={o.slug}>
              <Link to="/proyectos/$slug" params={{ slug: o.slug }} className="group block">
                <img
                  src={foto.src}
                  srcSet={foto.srcSet}
                  sizes="46vw"
                  alt=""
                  width={o.size[0]}
                  height={o.size[1]}
                  loading="lazy"
                  decoding="async"
                  className="aspect-[4/5] w-full object-cover"
                  style={{ objectPosition: `${o.focus[0]}% ${o.focus[1]}%` }}
                />
                <b className="mt-3 flex items-center justify-between gap-2 leading-tight">
                  {o.name} <Barras className="text-primary" />
                </b>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="lienzo mt-7 lg:hidden">
        <Link
          to="/"
          hash="proyectos"
          className="enlace inline-flex min-h-11 items-center font-semibold"
        >
          Ver todas las obras
        </Link>
      </p>
    </section>
  );
}
