import { useEffect, useRef, useState, type RefObject } from "react";
import datos from "@/config/portada.json";
import {
  cubre,
  fundido,
  mezclaEn,
  obraEn,
  ordenDeCarga,
  recorridoDe,
  reposoEn,
} from "@/lib/secuencia";
import { reducedMotion } from "@/lib/motion";

type Formato = "ancho" | "alto";
/** AVIF pesa la mitad que WebP: con él entran más cuadros y la cámara gira más suave. Donde no se abre van los WebP, que son menos. */
type Archivo = "avif" | "webp";

/** Pantallas más altas que anchas usan los cuadros verticales. Tiene que coincidir con los `<source>` de la portada. */
export const VERTICAL = "(max-aspect-ratio: 19/20)";

const listaDe = (formato: Formato, archivo: Archivo) =>
  (archivo === "avif" ? datos.cuadros : datos.respaldo)[formato];

/** Una imagen AVIF de 2 × 2 píxeles: si el navegador la abre, abre también los cuadros. */
const AVIF_DE_PRUEBA =
  "AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAHgAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAgAAAAIAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAAJm1kYXQSAAoIGAA2iAhoNCAyEB7Hh4VZ3///4sAAAJA1l/A=";
let prueba: Promise<Archivo> | undefined;
const archivoQueAbre = () =>
  (prueba ??= createImageBitmap(
    new Blob([Uint8Array.from(atob(AVIF_DE_PRUEBA), (c) => c.charCodeAt(0))], {
      type: "image/avif",
    }),
  ).then(
    (bmp): Archivo => {
      bmp.close();
      return "avif";
    },
    (): Archivo => "webp",
  ));

/** Cuántos cuadros ya descomprimidos se guardan en memoria a la vez (cada uno pesa entre 6 y 8 MB sin comprimir). */
const EN_MEMORIA = 11;
/** Cuánto tiene que quedarse quieto el scroll (ms) para que la obra termine de acomodarse en un cuadro entero. */
const QUIETO = 140;
/** Hasta dónde puede correrse para acomodarse: más lejos se notaría que la obra avanza sola. */
const CERCA = 0.02;

type Conexion = Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
/** Ahorro de datos activado o conexión muy lenta: no se baja nada que no se haya pedido. */
export const ahorra = () => {
  const c = (navigator as Conexion).connection;
  return Boolean(c?.saveData) || /(^|-)2g$/.test(c?.effectiveType ?? "");
};

/** Baja los cuadros de un formato y tiene listos para dibujar los que están cerca del momento que se ve. */
class Cuadros {
  private archivos = new Map<number, Blob>();
  private listos = new Map<number, ImageBitmap>();
  private abriendo = new Set<number>();
  private cerrado = false;
  readonly momentos: number[];

  constructor(
    private formato: Formato,
    private archivo: Archivo,
    private avisa: () => void,
  ) {
    this.momentos = listaDe(formato, archivo).map((p) => p / 1000);
  }

  private url(i: number) {
    return `/portada/${this.formato}-${listaDe(this.formato, this.archivo)[i]}.${this.archivo}`;
  }

  async baja(orden: number[], aLaVez: number) {
    const cola = orden.filter((i) => !this.archivos.has(i));
    const uno = async () => {
      for (let i = cola.shift(); i !== undefined && !this.cerrado; i = cola.shift()) {
        try {
          const r = await fetch(this.url(i));
          if (r.ok) {
            this.archivos.set(i, await r.blob());
            this.avisa();
          }
        } catch {
          /* sin conexión: se sigue con los cuadros que haya */
        }
      }
    };
    await Promise.all(Array.from({ length: aLaVez }, uno));
  }

  /** Abre los cuadros más cercanos al momento pedido y suelta los que quedaron lejos. */
  prepara(obra: number) {
    const cerca = [...this.archivos.keys()]
      .sort((a, b) => Math.abs(this.momentos[a] - obra) - Math.abs(this.momentos[b] - obra))
      .slice(0, EN_MEMORIA);
    // Los vecinos inmediatos de cada lado van siempre, aunque uno esté más lejos que el resto.
    const m = mezclaEn(obra, this.momentos, (i) => this.archivos.has(i));
    if (m) for (const i of [m.a, m.b]) if (!cerca.includes(i)) cerca.unshift(i);
    for (const [i, bmp] of this.listos)
      if (!cerca.includes(i)) {
        bmp.close();
        this.listos.delete(i);
      }
    for (const i of cerca) {
      const archivo = this.archivos.get(i);
      if (!archivo || this.listos.has(i) || this.abriendo.has(i)) continue;
      this.abriendo.add(i);
      createImageBitmap(archivo)
        .then((bmp) => {
          if (this.cerrado) bmp.close();
          else {
            this.listos.set(i, bmp);
            this.avisa();
          }
        })
        .catch(() => {
          this.archivos.delete(i);
        })
        .finally(() => this.abriendo.delete(i));
    }
  }

  dibuja(ctx: CanvasRenderingContext2D, obra: number): boolean {
    const m = mezclaEn(obra, this.momentos, (i) => this.listos.has(i));
    if (!m) return false;
    const { width: w, height: h } = ctx.canvas;
    const pone = (i: number, alfa: number) => {
      const bmp = this.listos.get(i)!;
      const r = cubre(bmp.width, bmp.height, w, h);
      ctx.globalAlpha = alfa;
      ctx.drawImage(bmp, r.x, r.y, r.w, r.h);
    };
    const t = fundido(m.t);
    if (t < 1) pone(m.a, 1);
    if (m.b !== m.a && t > 0.002) pone(m.b, t);
    return true;
  }

  /** El momento del cuadro entero más cercano, de los que ya se pueden dibujar. */
  reposo(obra: number) {
    return reposoEn(obra, this.momentos, (i) => this.listos.has(i));
  }

  cierra() {
    this.cerrado = true;
    for (const bmp of this.listos.values()) bmp.close();
    this.listos.clear();
    this.archivos.clear();
  }
}

/**
 * Mueve la portada con el scroll: a cada punto del recorrido le corresponde un momento de la obra.
 *
 * - Con `prefers-reduced-motion`, ahorro de datos o conexión muy lenta la portada no queda fija ni sigue al scroll: es una
 *   imagen y las etapas se eligen con botones.
 * - Los cuadros se piden cuando la página ya cargó, así no compiten con lo que se ve primero.
 */
export function useSecuencia({
  seccion,
  lienzo,
  alAvanzar,
}: {
  seccion: RefObject<HTMLElement | null>;
  lienzo: RefObject<HTMLCanvasElement | null>;
  /** Momento de la obra que se está viendo (0 a 1) y punto del recorrido. Se llama en cada cuadro dibujado. */
  alAvanzar: (obra: number, recorrido: number) => void;
}) {
  const [quieta, setQuieta] = useState(false);
  const irA = useRef<(obra: number) => void>(() => {});
  const avisa = useRef(alAvanzar);
  avisa.current = alAvanzar;

  useEffect(() => {
    const el = seccion.current;
    const canvas = lienzo.current;
    const ctx = canvas?.getContext("2d", { alpha: true });
    if (!el || !canvas || !ctx || typeof createImageBitmap !== "function") return;
    const sinMovimiento = reducedMotion() || ahorra();
    setQuieta(sinMovimiento);

    const vertical = window.matchMedia(VERTICAL);
    let cuadros: Cuadros;
    let archivo: Archivo = "avif";
    /** Ya se sabe qué tipo de archivo abre el navegador: antes de eso no se baja nada. */
    let sabido = false;
    let espera: ReturnType<typeof setTimeout> | undefined;
    let quieto = false;
    let vista = 0;
    let destino = 0;
    let recorrido = 0;
    let frame = 0;
    let visible = true;
    let pedido = false;
    let vivo = true;

    const pinta = () => {
      frame = 0;
      if (quieto) {
        // También cuando llega un cuadro nuevo: puede ser más cercano que los que había.
        const punto = cuadros.reposo(destino);
        if (punto !== null && Math.abs(punto - destino) < CERCA) destino = punto;
      }
      // La obra persigue al scroll con un poco de inercia: los pasos de la rueda del mouse no se notan.
      const falta = destino - vista;
      vista = sinMovimiento || Math.abs(falta) < 0.0008 ? destino : vista + falta * 0.16;
      cuadros.prepara(vista);
      const primero = cuadros.momentos[0];
      const hay = vista > 0.001 && cuadros.dibuja(ctx, vista);
      canvas.style.opacity = hay ? Math.min(1, vista / primero).toFixed(3) : "0";
      avisa.current(vista, recorrido);
      if (vista !== destino && visible) pide();
    };
    const pide = () => {
      if (!frame && vivo) frame = requestAnimationFrame(pinta);
    };

    const mide = () => {
      const escala = Math.min(window.devicePixelRatio || 1, 2);
      const [maxW, maxH] = vertical.matches ? datos.medidas.alto : datos.medidas.ancho;
      const w = canvas.clientWidth * escala;
      const h = canvas.clientHeight * escala;
      // Nunca más grande que el cuadro original: sería trabajo sin ganar detalle.
      const k = Math.min(1, Math.max(maxW / w, maxH / h));
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(h * k);
      pide();
    };
    const sigue = () => {
      const caja = el.getBoundingClientRect();
      const largo = caja.height - window.innerHeight;
      recorrido = largo > 0 ? Math.min(1, Math.max(0, -caja.top / largo)) : 0;
      destino = obraEn(recorrido);
      if (recorrido > 0) bajaTodo();
      quieto = false;
      clearTimeout(espera);
      espera = setTimeout(() => {
        quieto = true;
        pide();
      }, QUIETO);
      pide();
    };
    const arma = () => {
      cuadros?.cierra();
      cuadros = new Cuadros(vertical.matches ? "alto" : "ancho", archivo, pide);
      if (pedido) {
        pedido = false;
        bajaTodo();
      }
      mide();
    };
    const bajaTodo = () => {
      if (pedido) return;
      pedido = true;
      if (sabido) void cuadros.baja(ordenDeCarga(cuadros.momentos.length), 4);
    };

    arma();
    const sabe = archivoQueAbre().then((cual) => {
      if (!vivo) return;
      sabido = true;
      archivo = cual;
      // Vuelve a armar si hacen falta los otros archivos o si alguien ya había pedido los cuadros.
      if (cual !== "avif" || pedido) arma();
    });
    vertical.addEventListener("change", arma);
    const tamano = new ResizeObserver(mide);
    tamano.observe(canvas);

    if (sinMovimiento) {
      irA.current = (obra) => {
        destino = obra;
        recorrido = obra >= 1 ? 1 : 0;
        // Solo se baja el cuadro que se pidió.
        void sabe
          .then(() => {
            const cerca = cuadros.momentos.reduce(
              (m, v, i) => (Math.abs(v - obra) < Math.abs(cuadros.momentos[m] - obra) ? i : m),
              0,
            );
            return cuadros.baja([cerca], 1);
          })
          .then(pide);
        pide();
      };
      return () => {
        vivo = false;
        vertical.removeEventListener("change", arma);
        tamano.disconnect();
        cancelAnimationFrame(frame);
        cuadros.cierra();
      };
    }

    irA.current = (obra) => {
      const largo = el.offsetHeight - window.innerHeight;
      const arriba = el.getBoundingClientRect().top + window.scrollY;
      const punto = obra <= 0 ? 0 : obra >= 1 ? 0.9 : recorridoDe(obra);
      window.scrollTo({ top: arriba + largo * punto, behavior: "smooth" });
    };
    const pantalla = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
      if (visible) sigue();
    });
    pantalla.observe(el);
    window.addEventListener("scroll", sigue, { passive: true });
    window.addEventListener("resize", sigue);
    sigue();

    // Cuando la página terminó de cargar y el navegador está libre se bajan todos.
    let demora: ReturnType<typeof setTimeout> | undefined;
    const libre = () => {
      demora = setTimeout(bajaTodo, 600);
    };
    if (document.readyState === "complete") libre();
    else window.addEventListener("load", libre, { once: true });

    return () => {
      vivo = false;
      clearTimeout(demora);
      clearTimeout(espera);
      window.removeEventListener("load", libre);
      window.removeEventListener("scroll", sigue);
      window.removeEventListener("resize", sigue);
      vertical.removeEventListener("change", arma);
      pantalla.disconnect();
      tamano.disconnect();
      cancelAnimationFrame(frame);
      cuadros.cierra();
    };
  }, [seccion, lienzo]);

  return { quieta, irA };
}
