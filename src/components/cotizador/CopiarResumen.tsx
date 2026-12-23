import { useId, useState } from "react";
import { Copy } from "lucide-react";

/** Copia el resumen de la cotización. Si el navegador no deja, lo muestra para copiarlo a mano. */
export function CopiarResumen({ texto, etiqueta }: { texto: () => string; etiqueta: string }) {
  const id = useId();
  const [estado, setEstado] = useState<{ tipo: "ok" } | { tipo: "a-mano"; texto: string } | null>(
    null,
  );
  const copia = async () => {
    const resumen = texto();
    try {
      if (!navigator.clipboard) throw new Error("sin portapapeles");
      await navigator.clipboard.writeText(resumen);
      setEstado({ tipo: "ok" });
      window.setTimeout(() => setEstado((e) => (e?.tipo === "ok" ? null : e)), 5000);
    } catch {
      setEstado({ tipo: "a-mano", texto: resumen });
    }
  };
  return (
    <div className={estado?.tipo === "a-mano" ? "w-full" : ""}>
      <div className="flex flex-wrap items-center gap-x-4">
        <button
          type="button"
          onClick={copia}
          className="enlace inline-flex min-h-11 cursor-pointer items-center gap-2.5 font-semibold"
        >
          <Copy size={17} aria-hidden="true" />
          {etiqueta}
        </button>
        <span role="status" className="rotulo">
          {estado?.tipo === "ok" ? "Copiado al portapapeles" : ""}
        </span>
      </div>
      {estado?.tipo === "a-mano" && (
        <div className="mt-3">
          <label htmlFor={id} className="rotulo">
            No se pudo copiar solo. Seleccioná el texto y copialo.
          </label>
          <textarea
            id={id}
            readOnly
            value={estado.texto}
            rows={8}
            onFocus={(e) => e.currentTarget.select()}
            className="mt-2 w-full border border-input bg-card p-4 text-sm"
          />
        </div>
      )}
    </div>
  );
}
