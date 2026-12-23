import type { CSSProperties } from "react";
import { Minus, Plus } from "lucide-react";
import { AREA_MIN } from "@/lib/cotizador";
import "./regla.css";

type Props = {
  id: string;
  m2: number;
  /** Hasta dónde llega. */
  max: number;
  /** Los metros que se escriben debajo de la regla. */
  marcas: readonly number[];
  /** Lo que se escucha al mover la regla con un lector de pantalla. */
  valor: string;
  etiqueta?: string;
  onChange: (m2: number) => void;
};

/** Los metros cuadrados, sobre una regla de obra. La usan la home y el cotizador. */
export function Regla({
  id,
  m2,
  max,
  marcas,
  valor,
  etiqueta = "Superficie en metros cuadrados",
  onChange,
}: Props) {
  const parte = (v: number) => (Math.min(v, max) - AREA_MIN) / (max - AREA_MIN);
  const cambia = (v: number) => onChange(Math.min(max, Math.max(AREA_MIN, Math.round(v))));
  return (
    <div
      className="regla"
      style={{ "--v": parte(m2), "--partes": (max - AREA_MIN) / 10 } as CSSProperties}
    >
      <label htmlFor={id} className="sr-only">
        {etiqueta}
      </label>
      <button
        type="button"
        onClick={() => cambia(m2 - 1)}
        disabled={m2 <= AREA_MIN}
        aria-label="Un metro menos"
        className="regla-boton"
      >
        <Minus aria-hidden="true" size={20} />
      </button>
      <div className="regla-cuerpo">
        <input
          id={id}
          type="range"
          min={AREA_MIN}
          max={max}
          step={1}
          value={m2}
          onChange={(e) => cambia(Number(e.target.value))}
          aria-valuetext={valor}
        />
        <span aria-hidden="true" className="regla-lleno" />
        <span aria-hidden="true" className="regla-mango cifras">
          {m2} m²
        </span>
        <span aria-hidden="true" className="regla-marcas cifras">
          {marcas.map((m) => (
            <i key={m} style={{ "--v": parte(m) } as CSSProperties}>
              {m}
            </i>
          ))}
        </span>
      </div>
      <button
        type="button"
        onClick={() => cambia(m2 + 1)}
        disabled={m2 >= max}
        aria-label="Un metro más"
        className="regla-boton"
      >
        <Plus aria-hidden="true" size={20} />
      </button>
    </div>
  );
}
