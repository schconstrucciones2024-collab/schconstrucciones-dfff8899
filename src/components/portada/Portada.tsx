import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Barras } from "@/components/sitio/Barras";
import { BotonEnlace, BotonPagina } from "@/components/sitio/Boton";
import { Tablas } from "@/components/sitio/Titular";
import { whatsappUrl } from "@/lib/contactInquiry";
import { reglasDeRenglones } from "@/lib/titular";
import { ETAPAS, etapaEn } from "./etapas";
import { useSecuencia, VERTICAL } from "./useSecuencia";
import "./portada.css";

const LEMA = ["Construimos", "más que espacios."] as const;
const REMATE = ["Construimos", "confianza."] as const;

/** Alto de las letras según la proporción de la pantalla: tienen que entrar entre la cabecera y la casa. */
const TRAMOS = [
  { media: "(max-aspect-ratio: 19/20)", alto: 14 },
  { media: "(min-aspect-ratio: 19/20)", alto: 11.6 },
  { media: "(min-aspect-ratio: 29/20)", alto: 9.6 },
  { media: "(min-aspect-ratio: 17/10)", alto: 8.4 },
  { media: "(min-aspect-ratio: 39/20)", alto: 6.8 },
  { media: "(min-aspect-ratio: 45/20)", alto: 6 },
];
const REGLAS = `${reglasDeRenglones(".portada-lema", LEMA, TRAMOS)}\n${reglasDeRenglones(
  ".portada-remate",
  REMATE,
  TRAMOS.map((t, i) => (i ? t : { ...t, alto: 20 })),
)}`;

/** Capas fijas del primer y del último cuadro: las letras van entre el cielo y la casa. */
function Capa({
  parte,
  momento,
  className = "",
  urgente = false,
}: {
  parte: "cielo" | "casa";
  momento: 0 | 1000;
  className?: string;
  urgente?: boolean;
}) {
  return (
    <picture className={className}>
      <source
        media={VERTICAL}
        srcSet={`/portada/alto-${parte}-${momento}.webp`}
        width={864}
        height={1728}
      />
      <img
        src={`/portada/ancho-${parte}-${momento}.webp`}
        alt=""
        width={1920}
        height={1080}
        decoding="async"
        loading={urgente ? "eager" : "lazy"}
        fetchPriority={urgente ? "high" : "low"}
        className="portada-imagen"
      />
    </picture>
  );
}

/**
 * Portada: una casa de madera con sus capas a la vista que se termina de construir mientras se baja, del amanecer a la noche.
 * Es un modelo 3D ilustrativo (tools/portada), no una obra: está rotulado y al final lleva a las obras reales.
 */
export function Portada() {
  const seccion = useRef<HTMLElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const barras = useRef<HTMLOListElement>(null);
  const borde = useRef<HTMLSpanElement>(null);
  /** -1: primera pantalla · 0 a 4: etapa · 5: casa terminada, de noche. */
  const [paso, setPaso] = useState(-1);
  const [obscura, setObscura] = useState(false);
  /** La portada ya se está yendo hacia arriba: la cabecera deja de ser transparente y vuelve a su negro. */
  const [seVa, setSeVa] = useState(false);

  const alAvanzar = useCallback((obra: number, recorrido: number) => {
    seccion.current?.style.setProperty("--sube", Math.min(1, recorrido / 0.12).toFixed(3));
    setPaso(obra >= 0.985 ? 5 : obra <= 0.004 ? -1 : etapaEn(obra));
    setObscura(obra > 0.085);
    // Cada tabla del pie se llena mientras dura su etapa.
    const lista = barras.current?.children;
    if (lista)
      ETAPAS.forEach((e, i) => {
        const hasta = ETAPAS[i + 1]?.desde ?? 1;
        (lista[i] as HTMLElement).style.setProperty(
          "--llena",
          Math.min(1, Math.max(0, (obra - e.desde) / (hasta - e.desde))).toFixed(3),
        );
      });
  }, []);
  const { quieta, irA } = useSecuencia({ seccion, lienzo, alAvanzar });

  useEffect(() => {
    const marca = borde.current;
    if (!marca || !seccion.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      () => setSeVa(marca.getBoundingClientRect().top < window.innerHeight - 10),
      { rootMargin: "0px 0px -10px 0px" },
    );
    observer.observe(marca);
    // Un salto (un enlace del menú, una dirección con ancla) puede pasar la marca sin cruzarla: avisa la portada entera.
    observer.observe(seccion.current);
    return () => observer.disconnect();
  }, []);

  const inicio = paso === -1;
  const final = paso === 5;

  return (
    <section
      ref={seccion}
      id="inicio"
      aria-labelledby="hero-title"
      data-tema={obscura ? "noche" : "claro"}
      data-cabecera={seVa ? undefined : "sobre"}
      data-quieta={quieta || undefined}
      className="portada"
    >
      <style dangerouslySetInnerHTML={{ __html: REGLAS }} />
      <noscript>
        <style>{".portada{height:100lvh}.portada-pie ol{display:none}"}</style>
      </noscript>

      <div className="portada-fija">
        <div aria-hidden="true" className="portada-escena">
          <Capa parte="cielo" momento={0} urgente />
          <div className="portada-letras portada-letras--dia">
            <Tablas lineas={LEMA} alto={11.4} className="portada-lema portada-lema--ancha" />
            <Tablas
              lineas={[
                { texto: "Construimos", alto: 18.6 },
                { texto: "más que", alto: 24 },
                { texto: "espacios.", alto: 22.5 },
              ]}
              alto={20}
              className="portada-lema--angosta"
            />
          </div>
          <Capa parte="casa" momento={0} urgente />
          <canvas ref={lienzo} className="portada-imagen" style={{ opacity: 0 }} />
          <div className="portada-velo" data-ve={obscura || undefined} />
          <div className="portada-letras portada-letras--noche" data-ve={final || undefined}>
            <Tablas lineas={REMATE} alto={11.4} className="portada-remate" />
          </div>
          <Capa
            parte="casa"
            momento={1000}
            className={`portada-noche ${final ? "portada-noche--ve" : ""}`}
          />
        </div>

        <div className="portada-texto lienzo">
          <h1 id="hero-title" className="sr-only">
            SCH Construcciones. Construimos más que espacios. Construimos confianza.
          </h1>

          <div className="portada-mensajes">
            <div className="portada-mensaje" data-ve={inicio || undefined} inert={!inicio}>
              <div className="portada-fila portada-primera">
                <p className="portada-parrafo font-medium">
                  Más de 40 años de experiencia familiar en construcción. Desde 2015, desarrollando
                  proyectos en Punta del Diablo, Rocha
                  <span className="portada-extra">
                    , con planificación, calidad y compromiso en cada etapa
                  </span>
                  .
                </p>
                <div className="portada-acciones">
                  <BotonEnlace
                    href={whatsappUrl(
                      "Hola SCH, quiero consultar por la construcción de una vivienda",
                    )}
                  >
                    Quiero construir mi proyecto
                  </BotonEnlace>
                  <BotonEnlace
                    aspecto="linea"
                    hacia={null}
                    href="#proyectos"
                    className="portada-segundo"
                  >
                    Explorar nuestros proyectos
                  </BotonEnlace>
                </div>
              </div>
            </div>

            {ETAPAS.map((e, i) => (
              <div
                key={e.id}
                className="portada-mensaje"
                data-ve={paso === i || undefined}
                aria-hidden={paso !== i}
              >
                <div className="portada-fila portada-fila--etapa">
                  <p className="titulo-2">{e.nombre}</p>
                  <p className="portada-parrafo">{e.texto}</p>
                </div>
              </div>
            ))}

            <div className="portada-mensaje" data-ve={final || undefined} inert={!final}>
              <div className="portada-fila">
                <p className="bajada max-w-[34rem] font-medium">
                  Esta casa es un modelo 3D. Las que siguen más abajo las construimos nosotros.
                </p>
                <div className="portada-acciones">
                  <BotonEnlace href="#proyectos" hacia="abajo">
                    Ver las obras reales
                  </BotonEnlace>
                  <BotonPagina to="/disenar" aspecto="linea">
                    Diseñar mi casa en 3D
                  </BotonPagina>
                </div>
              </div>
            </div>
          </div>

          <div className="portada-pie" data-inicio={(inicio && !quieta) || undefined}>
            <p aria-hidden="true" className="rotulo portada-baja">
              Bajá: la casa se arma <span>capa por capa</span>{" "}
              <Barras hacia="abajo" className="portada-flecha" />
            </p>
            <ol ref={barras} aria-label="Etapas de la casa">
              {ETAPAS.map((e, i) => (
                <li key={e.id} style={{ "--llena": 0 } as CSSProperties}>
                  <button
                    type="button"
                    onClick={() => irA.current(e.muestra)}
                    aria-current={paso === i ? "step" : undefined}
                  >
                    <span className="portada-etapa rotulo">{e.nombre}</span>
                    <i aria-hidden="true" />
                  </button>
                </li>
              ))}
              {quieta && (
                <li style={{ "--llena": final ? 1 : 0 } as CSSProperties}>
                  <button
                    type="button"
                    onClick={() => irA.current(1)}
                    aria-current={final ? "step" : undefined}
                  >
                    <span className="portada-etapa rotulo">Terminada</span>
                    <i aria-hidden="true" />
                  </button>
                </li>
              )}
            </ol>
            <p className="rotulo portada-nota">Modelo 3D ilustrativo</p>
          </div>
        </div>
      </div>
      <span ref={borde} aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px" />
    </section>
  );
}
