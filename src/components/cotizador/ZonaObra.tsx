import { useId } from "react";
import { LOGISTICS_ZONES, type LogisticsSelection } from "@/lib/cotizador";

/** Dónde se construye: cada tramo de distancia tiene su porcentaje sobre el valor de la obra. */
export function ZonaObra({
  selection,
  onChange,
}: {
  selection: LogisticsSelection;
  onChange: (selection: LogisticsSelection) => void;
}) {
  const id = useId();
  return (
    <>
      <p className="max-w-[68ch]">
        Fuera de Punta del Diablo hay un costo logístico: un porcentaje del valor de la obra según
        la distancia. Se suma aparte y no cambia el precio por metro cuadrado.
      </p>
      <fieldset className="zonas">
        <legend className="sr-only">Distancia de la obra desde Punta del Diablo</legend>
        {LOGISTICS_ZONES.map((zona) => (
          <label key={zona.id} className="zona">
            <input
              type="radio"
              name={`${id}-zona`}
              checked={selection.zoneId === zona.id}
              onChange={() => onChange({ zoneId: zona.id, separateTrip: false })}
              className="sr-only"
            />
            <b className="titulo-4">{zona.label}</b>
            <span>{zona.places}</span>
            <strong className="titulo-4 cifras">{zona.max === 0 ? "0%" : `+${zona.max}%`}</strong>
          </label>
        ))}
      </fieldset>
      {selection.zoneId === "far" && (
        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={selection.separateTrip}
            onChange={(e) => onChange({ ...selection, separateTrip: e.target.checked })}
            className="size-5 accent-primary"
          />
          Prefiero cotizar el viaje aparte
        </label>
      )}
      <p className="rotulo mt-4 max-w-[68ch] text-muted-foreground">
        Las localidades son una referencia: lo que cuenta es la distancia hasta la obra. SCH
        confirma el costo logístico según la ubicación y lo que necesite.
      </p>
    </>
  );
}
