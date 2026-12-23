import { useRef, useState, type CSSProperties } from "react";
import { BotonPagina } from "@/components/sitio/Boton";
import { Reveal } from "@/lib/motion";
import "./entradas.css";

type Vista = { id: string; nombre: string; detalle: string; alt: string };

/** Capturas del propio diseñador, todas del mismo diseño de ejemplo (tools/disenador/LEEME.md). */
const VISTAS: Vista[] = [
  {
    id: "fuera",
    nombre: "Por fuera",
    detalle: "Forma, techo y aberturas",
    alt: "Casa de ejemplo en el diseñador 3D, vista desde afuera de día",
  },
  {
    id: "dentro",
    nombre: "Por dentro",
    detalle: "Terminaciones y muebles",
    alt: "El interior de la misma casa de ejemplo, con sus muebles",
  },
  {
    id: "corte",
    nombre: "En corte",
    detalle: "Sin techo, para ver todo",
    alt: "La misma casa de ejemplo sin el techo, con las habitaciones a la vista",
  },
  {
    id: "planta",
    nombre: "En planta",
    detalle: "Medidas reales",
    alt: "La planta de la misma casa de ejemplo, vista desde arriba",
  },
  {
    id: "noche",
    nombre: "De noche",
    detalle: "Con la luz de cada hora",
    alt: "La misma casa de ejemplo de noche, con las luces encendidas",
  },
];
/** Tablas con las que se arma cada vista nueva sobre la anterior. */
const TABLAS = 6;

const PARADA = "(max-width: 47.99rem) and (orientation: portrait)";
const fuente = (id: string) => ({
  src: `/images/disenador/vista-${id}.webp`,
  srcSet: `/images/disenador/vista-${id}-960.webp 960w, /images/disenador/vista-${id}.webp 1920w`,
  sizes: "100vw",
});
/** Para el celular parado hay otra toma, encuadrada a lo alto. */
const fuenteParada = (id: string) => `/images/disenador/vista-${id}-vertical.webp`;

function Imagen({ vista }: { vista: Vista }) {
  return (
    <picture>
      <source media={PARADA} srcSet={fuenteParada(vista.id)} width={900} height={1200} />
      <img
        {...fuente(vista.id)}
        alt=""
        width={1920}
        height={1080}
        loading="lazy"
        decoding="async"
      />
    </picture>
  );
}

/** Entrada al diseñador 3D: las cinco maneras de mirar la misma casa. La vista nueva se arma tabla por tabla sobre la anterior. */
export function EntradaDisenador() {
  const [elegida, setElegida] = useState(0);
  const [pila, setPila] = useState<{ antes: number | null; ahora: number }>({
    antes: null,
    ahora: 0,
  });
  const pedido = useRef(0);

  const trae = async (i: number) => {
    const img = new Image(),
      { src, srcSet: srcset, sizes } = fuente(VISTAS[i].id);
    Object.assign(
      img,
      matchMedia(PARADA).matches ? { src: fuenteParada(VISTAS[i].id) } : { sizes, srcset, src },
    );
    await img.decode().catch(() => undefined);
  };
  const elegir = async (i: number) => {
    if (i === elegida) return;
    const turno = ++pedido.current;
    setElegida(i);
    // La animación arranca con la imagen ya lista; si mientras tanto se eligió otra, gana la última.
    await trae(i);
    if (turno === pedido.current) setPila((p) => ({ antes: p.ahora, ahora: i }));
  };

  return (
    <section id="disenar" data-tema="claro" aria-labelledby="disenar-title">
      <div className="vistas" role="img" aria-label={VISTAS[elegida].alt}>
        {pila.antes !== null && <Imagen key={`antes-${pila.antes}`} vista={VISTAS[pila.antes]} />}
        {pila.antes === null ? (
          <Imagen vista={VISTAS[pila.ahora]} />
        ) : (
          Array.from({ length: TABLAS }, (_, n) => (
            <span
              key={`${pila.ahora}-${n}`}
              className="vistas-tabla"
              style={{ "--n": n } as CSSProperties}
            >
              <Imagen vista={VISTAS[pila.ahora]} />
            </span>
          ))
        )}
      </div>
      <div className="vistas-cinta" role="group" aria-label="Vistas del diseñador">
        {VISTAS.map((v, i) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={i === elegida}
            onClick={() => void elegir(i)}
            onPointerEnter={() => void trae(i)}
          >
            <b>{v.nombre}</b>
            <span>{v.detalle}</span>
          </button>
        ))}
      </div>
      <div className="lienzo grid items-end gap-x-16 gap-y-8 pb-20 pt-12 lg:grid-cols-12 lg:pb-24 lg:pt-16">
        <Reveal as="h2" id="disenar-title" className="titulo-1 lg:col-span-7">
          Armá tu casa en pantalla antes de construirla
        </Reveal>
        <Reveal delay={120} className="lg:col-span-5">
          <p className="bajada">
            Elegís cómo construir, el tamaño y la distribución, ponés puertas y ventanas y la
            recorrés por fuera y por dentro. Mientras diseñás ves los metros cuadrados y la
            inversión estimada.
          </p>
          <div className="mt-7 flex flex-col items-start gap-5 xl:flex-row xl:items-center">
            <BotonPagina to="/disenar">Abrir el diseñador 3D</BotonPagina>
            <p className="rotulo max-w-[30ch] text-muted-foreground">
              Imágenes del diseñador con una casa de ejemplo, no de una obra.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
