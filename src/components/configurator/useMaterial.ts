import { useEffect, useMemo, useState } from "react";
import type * as THREE from "three";
import type { MaterialKind } from "@/config/materials";
import { createPBR, disposePBR, loadPBR } from "./pbr";

/**
 * Material PBR del visor. Arranca con una muestra provisoria dibujada en el navegador y, en cuanto se descargan,
 * pasa a los mapas reales (color + normal + rugosidad/oclusión) de `public/textures/`, compartidos entre todas las piezas.
 * Si la descarga falla queda la provisoria.
 */
export function useMaterial(kind: MaterialKind): THREE.Texture {
  const low = useMemo(() => window.matchMedia("(max-width:767px)").matches, []);
  const placeholder = useMemo(() => createPBR(kind, 256), [kind]);
  useEffect(() => () => disposePBR(placeholder), [placeholder]);
  const [loaded, setLoaded] = useState<{ kind: MaterialKind; map: THREE.Texture } | null>(null);
  useEffect(() => {
    let alive = true;
    const handle = loadPBR(kind, low);
    handle.promise
      .then((map) => {
        if (alive) setLoaded({ kind, map });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      handle.release();
      setLoaded((current) => (current && current.kind === kind ? null : current));
    };
  }, [kind, low]);
  return loaded && loaded.kind === kind ? loaded.map : placeholder;
}
