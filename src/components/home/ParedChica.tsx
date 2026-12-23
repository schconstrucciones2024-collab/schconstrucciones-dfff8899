import type { CSSProperties, PointerEvent } from "react";
import { Link } from "@tanstack/react-router";
import type { ProjectStory } from "@/data/projectStories";
import { responsive } from "@/lib/img";
import { Reveal } from "@/lib/motion";
import "./pared.css";

type ParedChicaProps = {
  obras: readonly ProjectStory[];
  /** La que está abierta. */
  activa: number;
  onActiva: (i: number) => void;
  /** La obra de la página en la que se está, si es una de estas. */
  actual?: number;
  etiqueta: string;
};

/** La pared de obras de la home, más baja, para pasar de una obra a otra. Solo en escritorio: en el celular cada página pone sus fotos. */
export function ParedChica({ obras, activa, onActiva, actual, etiqueta }: ParedChicaProps) {
  // Con pocas obras, la abierta crece menos: las demás se siguen reconociendo. La foto mide lo que mide la tabla abierta.
  const pocas = obras.length < 7;
  const crece = pocas ? 2.4 : 5;
  const medidas = {
    "--crece": crece,
    "--abre": `${((crece / (obras.length - 1 + crece)) * 100 + 1).toFixed(1)}vw`,
  } as CSSProperties;
  return (
    <Reveal
      as="ul"
      entrada="interior"
      className="pared pared--chica"
      style={medidas}
      data-pocas={pocas || undefined}
      data-elegida
      aria-label={etiqueta}
    >
      {obras.map((obra, i) => {
        const foto = responsive(obra.photo);
        return (
          <li
            key={obra.slug}
            data-abierta={i === activa || undefined}
            style={
              {
                "--i": i,
                "--r": (obra.size[0] / obra.size[1]).toFixed(3),
                "--fx": obra.focus[0] / 100,
                "--fy": `${obra.focus[1]}%`,
              } as CSSProperties
            }
            onPointerEnter={(e: PointerEvent) => {
              if (e.pointerType === "mouse") onActiva(i);
            }}
          >
            <Link
              to="/proyectos/$slug"
              params={{ slug: obra.slug }}
              aria-label={obra.name}
              aria-current={i === actual ? "page" : undefined}
              onFocus={() => onActiva(i)}
              className="pared-foto"
            >
              <img
                src={foto.src}
                srcSet={foto.srcSet}
                sizes={pocas ? "60vw" : "32vw"}
                alt=""
                width={obra.size[0]}
                height={obra.size[1]}
                loading="lazy"
                decoding="async"
              />
            </Link>
          </li>
        );
      })}
    </Reveal>
  );
}
