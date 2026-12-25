import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useEntorno } from "@/store/useEntorno";

/** Cuadros por segundo del oleaje: alcanza para que se vea fluido sin dibujar de más. */
const CUADROS = 24;

/**
 * Mueve el mar: hace correr su reloj y pide los cuadros que hacen falta. Solo si el cielo está animado y el sistema no pide menos
 * movimiento; quieto se ve igual que en una foto.
 */
export function useOleaje(animado: boolean, tiempo: { value: number }): void {
  const animateSky = useEntorno((s) => s.animateSky),
    invalidate = useThree((s) => s.invalidate),
    quieto = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []),
    mueve = animado && animateSky && !quieto;
  useEffect(() => {
    if (!mueve) return;
    const id = window.setInterval(() => {
      if (!document.hidden) invalidate();
    }, 1000 / CUADROS);
    return () => window.clearInterval(id);
  }, [mueve, invalidate]);
  useFrame((_, delta) => {
    if (mueve) tiempo.value += Math.min(delta, 0.1);
  });
}
