import { useEffect, useMemo, useState } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { bounds } from "@/config/geometry";
import { SEPARACION, encajar } from "@/lib/mallaReferencia";
import { useConfigurator } from "@/store/useConfigurator";
import { useFotosCasa } from "@/store/useFotosCasa";

function liberar(raiz: THREE.Object3D) {
  raiz.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat() as THREE.Material[]) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}

/** La malla que devolvió el servicio, apoyada en el lote y escalada al frente de la casa. No forma parte del diseño. */
export function MallaReferencia({ sombras }: { sombras: boolean }) {
  const { archivo, modo, giro, escala } = useFotosCasa((s) => s.malla),
    mallaDanada = useFotosCasa((s) => s.mallaDanada),
    contour = useConfigurator((s) => s.config.contour),
    position = useConfigurator((s) => s.config.position),
    rotation = useConfigurator((s) => s.config.rotation),
    invalidate = useThree((s) => s.invalidate),
    [malla, setMalla] = useState<{ raiz: THREE.Object3D; caja: THREE.Box3 } | null>(null);
  useEffect(() => {
    if (!archivo) return;
    let vale = true,
      cargada: THREE.Object3D | null = null;
    void (async () => {
      try {
        // El lector de GLB se baja solo cuando hay una malla para abrir.
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const { scene } = await new GLTFLoader().parseAsync(await archivo.arrayBuffer(), "");
        const caja = new THREE.Box3().setFromObject(scene);
        if (caja.isEmpty()) throw new Error("malla vacía");
        if (!vale) return liberar(scene);
        cargada = scene;
        setMalla({ raiz: scene, caja });
      } catch (e) {
        console.warn("[malla] No se pudo abrir el GLB.", e);
        if (vale) mallaDanada();
      }
    })();
    return () => {
      vale = false;
      setMalla(null);
      if (cargada) liberar(cargada);
    };
  }, [archivo, mallaDanada]);
  useEffect(() => {
    malla?.raiz.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = sombras;
    });
    invalidate();
  }, [malla, sombras, modo, giro, escala, invalidate]);
  const b = useMemo(() => bounds(contour), [contour]);
  if (!malla || modo === "oculta") return null;
  const ancho = b.width * escala,
    e = encajar(malla.caja, giro, ancho),
    x = modo === "junto" ? b.maxX + SEPARACION + ancho / 2 : (b.minX + b.maxX) / 2;
  return (
    <group position={[position.x, 0, position.z]} rotation-y={-rotation}>
      <group
        position={[x, 0, (b.minZ + b.maxZ) / 2]}
        rotation-y={(giro * Math.PI) / 2}
        scale={e.escala}
      >
        <primitive object={malla.raiz} position={e.corrimiento} />
      </group>
    </group>
  );
}
