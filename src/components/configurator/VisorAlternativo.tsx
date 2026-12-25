import { useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { BotonPagina } from "@/components/sitio/Boton";
import { Button } from "@/components/ui/button";
import { ESCENARIOS, escenarioDe, fotoDeEntorno, type EscenarioId } from "@/config/escenarios";
import { FINISH_NAMES } from "@/config/pricing";
import { reducedMotion } from "@/lib/motion";
import { capital } from "@/lib/texto";
import { useConfigurator } from "@/store/useConfigurator";

/**
 * Lo que se ve cuando el dispositivo no puede con el visor 3D: una imagen de la terminación elegida o de cada entorno, hechas con
 * el mismo visor (ver `tools/disenador/LEEME.md`). El panel de al lado sigue funcionando: medidas, materiales, extras y precio no
 * dependen del 3D. En una pantalla angosta el aviso va debajo de la imagen, para no taparla.
 */
export function VisorAlternativo({ onRetry }: { onRetry: () => void }) {
  const finish = useConfigurator((s) => s.config.finish);
  /** Entorno que se está mirando; sin ninguno se ve la terminación elegida. */
  const [entorno, setEntorno] = useState<EscenarioId | null>(null);
  // Se guarda cuál falló: si se elige otra imagen, se vuelve a intentar.
  const [sinImagen, setSinImagen] = useState<string | null>(null);

  const nombre = capital(FINISH_NAMES[finish]);
  const imagen = entorno
    ? {
        src: fotoDeEntorno(entorno, 1440),
        chica: fotoDeEntorno(entorno, 720),
        alto: 960,
        alt: `Casa ilustrativa en el entorno ${escenarioDe(entorno).name}`,
        // Si la foto se recorta, que quede la casa; en la que está tomada desde más alto, también el mar.
        corte: escenarioDe(entorno).mar?.toma === "alto" ? "object-center" : "object-[50%_72%]",
      }
    : {
        src: `/images/disenador/${finish}.webp`,
        chica: `/images/disenador/${finish}-720.webp`,
        alto: 1200,
        alt: `Casa ilustrativa con terminación ${nombre}`,
        corte: "object-[50%_20%]",
      };
  const conImagen = sinImagen !== imagen.src;

  const marco = useRef<HTMLDivElement>(null);
  const mirar = (id: EscenarioId) => {
    setEntorno((actual) => (actual === id ? null : id));
    // En el celular la imagen queda más arriba que las miniaturas: se vuelve a mostrar.
    marco.current?.scrollIntoView({
      block: "nearest",
      behavior: reducedMotion() ? "auto" : "smooth",
    });
  };

  return (
    <div className="config-viewer visor-alternativo" data-testid="visor-alternativo">
      {conImagen && (
        <div ref={marco} className="visor-alternativo-foto">
          <img
            key={imagen.src}
            src={imagen.src}
            srcSet={`${imagen.chica} 720w, ${imagen.src} 1440w`}
            sizes="(min-width: 1024px) 820px, 100vw"
            width={1440}
            height={imagen.alto}
            decoding="async"
            alt={imagen.alt}
            className={`fade-up ${imagen.corte}`}
            onError={() => setSinImagen(imagen.src)}
          />
        </div>
      )}
      <div className="visor-alternativo-texto">
        <div>
          <div role="status">
            <p className="titulo-4">Este dispositivo no pudo abrir el visor 3D</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Podés seguir diseñando: las medidas, los materiales y el precio del panel funcionan
              igual.
              {conImagen && !entorno
                ? ` La imagen muestra la terminación ${nombre} a modo ilustrativo, no las medidas de tu diseño ni una obra de SCH.`
                : ""}
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button className="min-h-11" onClick={onRetry}>
              <RotateCcw size={16} />
              Reintentar 3D
            </Button>
            <BotonPagina to="/cotizar" aspecto="linea" chico>
              Cotizar sin 3D
            </BotonPagina>
          </div>
        </div>
        <div>
          <p id="entornos-en-imagenes" className="text-sm font-semibold">
            Mirá los entornos en imágenes
          </p>
          <div
            role="group"
            aria-labelledby="entornos-en-imagenes"
            className="entornos entornos--fila mt-2"
          >
            {ESCENARIOS.map((x) => (
              <button
                key={x.id}
                type="button"
                title={x.hint}
                aria-pressed={entorno === x.id}
                onClick={() => mirar(x.id)}
              >
                <span className="entornos-foto">
                  <img
                    src={fotoDeEntorno(x.id, 288)}
                    alt=""
                    width={288}
                    height={192}
                    loading="lazy"
                    decoding="async"
                  />
                </span>
                {x.name}
              </button>
            ))}
          </div>
          <p
            aria-live="polite"
            className="mt-3 text-sm leading-relaxed text-muted-foreground empty:hidden"
          >
            {entorno &&
              `${escenarioDe(entorno).texto} Es una casa de ejemplo en un ambiente ilustrativo, no una obra de SCH.`}
          </p>
        </div>
      </div>
    </div>
  );
}
