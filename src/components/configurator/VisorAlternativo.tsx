import { useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FINISH_NAMES } from "@/config/pricing";
import { useConfigurator } from "@/store/useConfigurator";

/**
 * Lo que se ve cuando el dispositivo no puede con el visor 3D: una imagen de la terminación elegida, hecha con el mismo visor
 * (ver `tools/disenador/LEEME.md`). El panel de al lado sigue funcionando: medidas, materiales, extras y precio no dependen del 3D.
 * En una pantalla angosta el aviso va debajo de la imagen, para no taparla.
 */
export function VisorAlternativo({ onRetry }: { onRetry: () => void }) {
  const finish = useConfigurator((s) => s.config.finish),
    // Se guarda cuál falló: si se elige otra terminación, se vuelve a intentar.
    [sinImagen, setSinImagen] = useState<string | null>(null),
    nombre = FINISH_NAMES[finish].charAt(0) + FINISH_NAMES[finish].slice(1).toLowerCase(),
    base = `/images/disenador/${finish}`,
    conImagen = sinImagen !== finish;
  return (
    <div
      className="config-viewer relative flex min-w-0 flex-col overflow-hidden max-lg:!h-auto max-lg:!min-h-0 lg:justify-end"
      data-testid="visor-alternativo"
    >
      {conImagen && (
        <img
          key={finish}
          src={`${base}.webp`}
          srcSet={`${base}-720.webp 720w, ${base}.webp 1440w`}
          sizes="(min-width: 1024px) 820px, 100vw"
          width={1440}
          height={1200}
          decoding="async"
          alt={`Casa ilustrativa con terminación ${nombre}`}
          className="aspect-[4/3] w-full object-cover object-[50%_20%] lg:absolute lg:inset-0 lg:aspect-auto lg:size-full lg:object-center"
          onError={() => setSinImagen(finish)}
        />
      )}
      <div
        role="status"
        className="relative bg-background/95 px-4 py-5 sm:px-6 lg:m-3 lg:max-w-xl lg:rounded-sm lg:border lg:border-border lg:p-4"
      >
        <p className="text-sm font-semibold text-foreground">
          Este dispositivo no pudo abrir el visor 3D
        </p>
        <p className="mt-1 text-sm leading-relaxed text-foreground/80">
          Podés seguir diseñando: las medidas, los materiales y el precio del panel funcionan igual.
          {conImagen
            ? ` La imagen muestra la terminación ${nombre} a modo ilustrativo, no las medidas de tu diseño ni una obra de SCH.`
            : ""}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" className="min-h-11" onClick={onRetry}>
            <RotateCcw size={16} />
            Reintentar 3D
          </Button>
          <Button asChild variant="outline" className="min-h-11">
            <a href="#cotizar">
              Usar cotizador clásico <ArrowRight size={16} />
            </a>
          </Button>
        </div>
      </div>
    </div>
  );
}
