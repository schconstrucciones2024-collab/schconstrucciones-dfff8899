import type { CSSProperties } from "react";

type Direccion = "derecha" | "izquierda" | "arriba" | "abajo";

/** Tres tablas escalonadas, como el sol y el mar del logo. Apuntan a un lado: es la flecha de todo el sitio. */
const FORMAS: Record<
  Direccion,
  { rects: [x: number, y: number, w: number, h: number][]; mueve: string }
> = {
  derecha: {
    rects: [
      [1, 0, 4, 16],
      [7, 3, 4, 10],
      [13, 6, 4, 4],
    ],
    mueve: "translateX(2px)",
  },
  izquierda: {
    rects: [
      [13, 0, 4, 16],
      [7, 3, 4, 10],
      [1, 6, 4, 4],
    ],
    mueve: "translateX(-2px)",
  },
  abajo: {
    rects: [
      [0, 0, 18, 3.5],
      [3.5, 6, 11, 3.5],
      [7, 12, 4, 3.5],
    ],
    mueve: "translateY(2px)",
  },
  arriba: {
    rects: [
      [0, 12, 18, 3.5],
      [3.5, 6, 11, 3.5],
      [7, 0, 4, 3.5],
    ],
    mueve: "translateY(-2px)",
  },
};

export function Barras({
  hacia = "derecha",
  className = "",
}: {
  hacia?: Direccion;
  className?: string;
}) {
  const { rects, mueve } = FORMAS[hacia];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 18 16"
      fill="currentColor"
      className={`barras h-[0.8em] w-[0.9em] ${className}`}
      style={{ "--barras-mueve": mueve } as CSSProperties}
    >
      {rects.map(([x, y, w, h]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} />
      ))}
    </svg>
  );
}

/** Señal de carga: las tres barras del mar se completan una detrás de otra. */
export function Cargando({ texto, className = "" }: { texto: string; className?: string }) {
  return (
    <span role="status" className={`inline-flex flex-col items-center gap-4 ${className}`}>
      <span
        aria-hidden="true"
        className="cargando flex w-16 flex-col items-center gap-1.5 text-primary"
      >
        <i className="block h-1.5 w-16 bg-current" />
        <i className="block h-1.5 w-11 bg-current" />
        <i className="block h-1.5 w-6 bg-current" />
      </span>
      <span className="rotulo">{texto}</span>
    </span>
  );
}
