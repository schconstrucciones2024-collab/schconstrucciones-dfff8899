import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useEntorno } from "@/store/useEntorno";
import type { CalidadDeNubes } from "@/lib/renderQuality";
import { cieloUniforms, nubesUniforms, versionDeNubes } from "../cieloUniforms";
import { GuionDeNubes } from "./guionDeNubes";
import { MotorDeNubes } from "./motorDeNubes";

/**
 * Nubes del visor. Las calcula la placa de video (`MotorDeNubes`) y quedan guardadas en un mapa del cielo: una vez hechas, dibujarlas cuesta lo
 * que leer una textura. Cuándo se rehacen y cómo se pasa de un mapa al otro lo decide `GuionDeNubes`. Si el equipo no puede con ellas, quedan
 * las de una foto. Nada de esto corre mientras el visor no está en pantalla.
 */

/** Si la primera pasada demora más que esto (ms de trabajo, sin contar lo que la página estuvo ocupada en otra cosa), el equipo no da. */
const PACIENCIA = 45000;
/** Cuadros por segundo mientras el cielo se mueve: alcanza, porque las nubes van despacio. */
const RITMO = 15;

/** Qué alumbra a las nubes: el sol, hasta un rato después de ponerse, y de noche la luna. */
function luzDeNubes(out: THREE.Vector3): THREE.Vector3 {
  const sol = cieloUniforms.sunDir.value,
    luna = cieloUniforms.moonDir.value;
  return out.copy(sol.y > -0.09 || luna.y <= 0.05 ? sol : luna).normalize();
}

/** La foto de respaldo (gris, un solo canal). */
async function cargarFoto(chica: boolean): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(`/paisaje/nubes${chica ? "-2k" : ""}.webp`);
  t.format = THREE.RedFormat;
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

const otras = () => void versionDeNubes.valor++;

export function Nubes({
  calidad,
  low,
  active,
}: {
  calidad: CalidadDeNubes;
  /** Equipo limitado: las nubes quedan quietas. */
  low: boolean;
  /** El visor está en pantalla. */
  active: boolean;
}) {
  const gl = useThree((s) => s.gl),
    invalidate = useThree((s) => s.invalidate),
    clouds = useEntorno((s) => s.clouds),
    animateSky = useEntorno((s) => s.animateSky),
    quieto = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []),
    deriva = clouds && animateSky && !low && !quieto && active,
    derivaRef = useRef(deriva),
    activoRef = useRef(active),
    guion = useRef<GuionDeNubes | null>(null),
    taller = useRef<{ motor: MotorDeNubes; foto: boolean; lleva: number } | null>(null),
    montado = useRef(false),
    /** Las nubes de la calidad anterior, que se siguen viendo hasta que están las nuevas. */
    previo = useRef<{ guion: GuionDeNubes; soltar: () => void } | null>(null);
  derivaRef.current = deriva;
  activoRef.current = active;

  // (va primero: al desmontar, los demás efectos ya lo encuentran en `false`)
  useEffect(() => {
    montado.current = true;
    return () => void (montado.current = false);
  }, []);

  // El motor y sus texturas duran mientras haya nubes y no cambie la calidad.
  useEffect(() => {
    if (!clouds) return;
    try {
      const motor = new MotorDeNubes(gl, calidad);
      taller.current = { motor, foto: false, lleva: 0 };
      guion.current = new GuionDeNubes(
        motor,
        nubesUniforms,
        otras,
        quieto,
        previo.current ?? undefined,
      );
    } catch (error) {
      console.warn("[entorno] No se pudieron preparar las nubes; el cielo queda despejado.", error);
      previo.current?.guion.limpiar();
      previo.current?.soltar();
    }
    previo.current = null;
    return () => {
      const g = guion.current,
        motor = taller.current?.motor;
      guion.current = taller.current = null;
      if (g?.hay && motor && montado.current && useEntorno.getState().clouds) {
        // solo cambió la calidad
        previo.current = { guion: g, soltar: () => motor.dispose() };
        return;
      }
      g?.limpiar();
      motor?.dispose();
      otras();
      invalidate();
    };
  }, [clouds, calidad, gl, quieto, invalidate]);

  // El trabajo va por fuera de los cuadros del visor: calcular nubes no obliga a redibujar la casa.
  useEffect(() => {
    if (!clouds || !active) return;
    invalidate(); // al volver a la vista, sigue el paso de un mapa al otro que haya quedado por la mitad
    let id = 0,
      vigente = true,
      antes = 0;
    const luz = new THREE.Vector3();
    const conFoto = (motivo: unknown) => {
      const t = taller.current,
        g = guion.current;
      if (!t || !g || t.foto) return;
      t.foto = true;
      console.warn(
        "[entorno] Este equipo no pudo calcular las nubes; se usan las de una foto.",
        motivo,
      );
      cargarFoto(low)
        .then((foto) => {
          if (taller.current !== t) return foto.dispose();
          t.motor.conFoto(foto);
          g.mostrarFijo(t.motor.mapa);
          foto.dispose();
          invalidate();
        })
        .catch((error: unknown) => console.warn("[entorno] El cielo queda despejado.", error));
    };
    const paso = (ahora: number) => {
      if (!vigente) return;
      id = requestAnimationFrame(paso);
      const t = taller.current,
        g = guion.current;
      if (!t || !g || t.foto) return;
      try {
        t.lleva += Math.min(ahora - (antes || ahora), 50);
        antes = ahora;
        const habia = g.hay;
        if (g.trabajar(ahora, luzDeNubes(luz), derivaRef.current)) invalidate();
        if (!habia && g.hay)
          t.motor.dibujo().then(
            (hay) => void (hay || conFoto("el mapa salió vacío")),
            () => {},
          );
        else if (!g.hay && t.lleva > PACIENCIA) conFoto("tarda demasiado");
      } catch (error) {
        conFoto(error);
      }
    };
    id = requestAnimationFrame(paso);
    return () => {
      vigente = false;
      cancelAnimationFrame(id);
    };
  }, [clouds, active, calidad, low, gl, invalidate]);

  useEffect(() => {
    if (!deriva) return;
    const id = window.setInterval(() => invalidate(), 1000 / RITMO);
    return () => window.clearInterval(id);
  }, [deriva, invalidate]);

  useFrame((_, delta) => {
    if (guion.current?.mostrar(Math.min(delta, 0.25), derivaRef.current) && activoRef.current)
      invalidate();
  });
  return null;
}
