import { useState } from "react";
import { Download, RotateCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NOMBRE_VISTA } from "@/config/fotosCasa";
import { downloadBlob } from "@/lib/mediaCapture";
import { useFotosCasa, type ModoMalla } from "@/store/useFotosCasa";
import "./fotosCasa.css";

const MODOS: { id: ModoMalla; texto: string }[] = [
  { id: "junto", texto: "Al lado" },
  { id: "sola", texto: "Sola" },
  { id: "oculta", texto: "Oculta" },
];

/** En el panel del 3D: las fotos para comparar mientras se edita y, si se generó, los controles de la malla. */
export function ReferenciaFotos() {
  const { fotos, malla, verMalla, quitarMalla } = useFotosCasa(),
    [abierta, setAbierta] = useState<string | null>(null),
    foto = fotos.find((f) => f.id === abierta),
    lista = malla.fase === "lista";
  if (!fotos.length && !lista) return null;
  return (
    <details className="fotos-referencia" open={lista || undefined}>
      <summary>Referencia de tus fotos</summary>
      {fotos.length > 0 && (
        <div className="fotos-tira" role="group" aria-label="Fotos cargadas">
          {fotos.map((f, i) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={f.id === abierta}
              aria-label={`Ver la foto ${i + 1}: ${NOMBRE_VISTA[f.vista]}`}
              onClick={() => setAbierta(f.id === abierta ? null : f.id)}
            >
              <img src={f.url} alt="" />
            </button>
          ))}
        </div>
      )}
      {foto && (
        <img
          className="fotos-grande"
          src={foto.url}
          alt={`${NOMBRE_VISTA[foto.vista]}, foto de referencia`}
        />
      )}
      {lista && (
        <div className="mt-4 space-y-3">
          <p className="text-xs leading-5 text-muted-foreground">
            Malla generada por IA (Meshy) a partir de tus fotos. Es una sola pieza y sus partes
            ocultas son inventadas: sirve para comparar, no para medir ni presupuestar. Está
            escalada al ancho de tu casa.
          </p>
          <div role="group" aria-label="Cómo ver la malla" className="grid grid-cols-3 gap-1">
            {MODOS.map((m) => (
              <Button
                key={m.id}
                type="button"
                variant={malla.modo === m.id ? "elegido" : "outline"}
                className="min-h-11 px-2 text-xs"
                aria-pressed={malla.modo === m.id}
                onClick={() => verMalla({ modo: m.id })}
              >
                {m.texto}
              </Button>
            ))}
          </div>
          <label className="block text-xs">
            Tamaño · {Math.round(malla.escala * 100)} %
            <input
              type="range"
              className="h-11 w-full"
              min={50}
              max={200}
              step={5}
              value={Math.round(malla.escala * 100)}
              onChange={(e) => verMalla({ escala: Number(e.target.value) / 100 })}
            />
          </label>
          <div className="flex flex-wrap gap-1">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 px-3 text-xs"
              onClick={() => verMalla({ giro: (malla.giro + 1) % 4 })}
            >
              <RotateCw aria-hidden="true" />
              Girar
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 px-3 text-xs"
              onClick={() => malla.archivo && downloadBlob(malla.archivo, "casa-desde-fotos.glb")}
            >
              <Download aria-hidden="true" />
              Bajar GLB
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 px-3 text-xs"
              onClick={quitarMalla}
            >
              <Trash2 aria-hidden="true" />
              Quitar
            </Button>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            No se guarda con tu diseño: bajala si la querés conservar.
          </p>
        </div>
      )}
    </details>
  );
}
