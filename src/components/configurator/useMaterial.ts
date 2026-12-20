import { useEffect, useMemo, useRef, useState } from "react";
import type * as THREE from "three";
import type { MaterialKind } from "@/config/materials";
import { createPBR, disposePBR, loadPBR } from "./pbr";

/**
 * Material PBR del visor. Arranca con una muestra provisoria dibujada en el navegador y, en cuanto se descargan,
 * pasa a los mapas reales (color + normal + rugosidad/oclusión) de `public/textures/`, compartidos entre todas las piezas.
 * Si la descarga falla queda la provisoria.
 *
 * Al cambiar de material (por ejemplo, de terminación) se sigue viendo el anterior hasta que el nuevo está listo: el cambio
 * es uno solo, sin pasar por la muestra provisoria.
 */
export function useMaterial(kind: MaterialKind): THREE.Texture {
  const low = useMemo(() => window.matchMedia("(max-width:767px)").matches, []);
  const placeholder = useMemo(() => createPBR(kind, 256), [kind]);
  useEffect(() => () => disposePBR(placeholder), [placeholder]);
  const [loaded, setLoaded] = useState<{ kind: MaterialKind; map: THREE.Texture } | null>(null);
  // El material que está en pantalla: se libera recién cuando lo reemplaza el siguiente (o al desmontar).
  const shown = useRef<(() => void) | null>(null);
  useEffect(() => {
    let alive = true;
    const handle = loadPBR(kind, low);
    handle.promise
      .then((map) => {
        if (!alive) return;
        setLoaded({ kind, map });
        const before = shown.current;
        shown.current = handle.release;
        if (before && before !== handle.release) before();
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (shown.current !== handle.release) handle.release();
    };
  }, [kind, low]);
  useEffect(
    () => () => {
      shown.current?.();
      shown.current = null;
    },
    [],
  );
  return loaded && (loaded.kind === kind || shown.current) ? loaded.map : placeholder;
}
