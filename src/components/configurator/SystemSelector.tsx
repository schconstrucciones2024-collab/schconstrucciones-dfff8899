import { SYSTEMS, formatUSD, type SystemId } from "@/lib/cotizador";
import { systemOf, systemPatch } from "@/config/systems";
import { VOLUME_TIERS, type TradicionalId } from "@/config/tradicional";
import { IncluyeAccordion } from "@/components/cotizador/PrecioTradicional";
import { useConfigurator } from "@/store/useConfigurator";

/** «Desde USD 1.200/m²» y los tramos de bonificación, leídos de la misma tarifa y los mismos tramos que usa el cálculo. */
const tradicionalPrecio = () =>
  `Desde ${formatUSD(Math.min(...SYSTEMS.tradicional.categories.map((c) => c.price)))}/m² · ` +
  [...VOLUME_TIERS].sort((a, b) => a.from - b.from).map((t) => `-${t.discount}% desde ${t.from} m²`).join(" · ");

const OPTIONS: { id: SystemId; name: string; line: string }[] = [
  { id: "woodframe", name: "Woodframe", line: "Paneles de madera curada sobre pilotes. Obra seca y rápida." },
  { id: "tradicional", name: "Tradicional", line: "Mampostería con revoque sobre platea de hormigón armado. Obra húmeda." },
];

/**
 * Con qué sistema constructivo se diseña. Es la primera decisión del panel porque condiciona las terminaciones, la base, el
 * techo y las distribuciones que se ofrecen. Cambiar de sistema conserva el diseño.
 */
export function SystemSelector() {
  const config = useConfigurator((s) => s.config),
    update = useConfigurator((s) => s.update),
    system = systemOf(config.finish),
    elegido = OPTIONS.find((o) => o.id === system);
  return (
    <fieldset className="pt-5">
      <legend className="sr-only">Elegí cómo querés construir</legend>
      <div className="taller-sistemas">
        {OPTIONS.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={system === id}
            onClick={() => {
              const patch = systemPatch(config, id);
              if (Object.keys(patch).length) update(patch);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="mt-2.5 text-xs leading-5 text-muted-foreground">
        {elegido?.line}{system === "tradicional" ? ` ${tradicionalPrecio()}.` : ""} Podés cambiarlo sin perder tu diseño.
      </p>
      {system === "tradicional" && <IncluyeAccordion className="mt-3" variant="panel" option={config.finish as TradicionalId} />}
    </fieldset>
  );
}
