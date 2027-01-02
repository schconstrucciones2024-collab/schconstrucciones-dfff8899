import { useEffect, useMemo, useRef } from "react";
import { conAlfa } from "@/config/marca";
import { WALL_MATERIAL_BASE, wallTextureUrl, type WallMaterialKind } from "@/config/wallSystems";
import { capaEn, dibujaPared, ejes, type CaraPlana } from "@/lib/paredPlana";
import { VIEW_POSES, clampElevation, shortestAngle } from "@/lib/wallCamera";
import type { Vec3 } from "@/lib/wallGeometry";
import { buildWall, explodedBounds } from "@/lib/wallModel";
import type { WallViewerProps } from "./WallViewer";

/**
 * La misma pared del visor 3D para los equipos que no pueden con él: se dibuja en un lienzo 2D, con el mismo modelo, los mismos
 * materiales y los mismos controles (vistas, separación, girar, acercar, elegir y ocultar capas, comparar).
 */

const LADO = 512;
type Muestra = HTMLCanvasElement | null;
const MUESTRAS = new Map<WallMaterialKind, Promise<HTMLCanvasElement[]>>();

/** El material en tres tamaños: achicar de una sola vez una foto grande la llena de puntitos. */
function cargaMuestra(kind: WallMaterialKind): Promise<HTMLCanvasElement[]> {
  const guardada = MUESTRAS.get(kind);
  if (guardada) return guardada;
  const pedido = new Promise<HTMLCanvasElement[]>((listo, falla) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const tamanos: HTMLCanvasElement[] = [];
      let de: CanvasImageSource = img;
      for (const lado of [LADO, LADO / 2, LADO / 4]) {
        const c = document.createElement("canvas");
        c.width = c.height = lado;
        c.getContext("2d")?.drawImage(de, 0, 0, lado, lado);
        tamanos.push(c);
        de = c;
      }
      listo(tamanos);
    };
    img.onerror = () => {
      MUESTRAS.delete(kind);
      falla(new Error(`Sin textura: ${kind}`));
    };
    img.src = wallTextureUrl(kind, "albedo", true);
  });
  MUESTRAS.set(kind, pedido);
  return pedido;
}

const rgb = (kind: WallMaterialKind) => `rgb(${WALL_MATERIAL_BASE[kind].join(" ")})`;

export default function ParedPlana(
  props: Omit<WallViewerProps, "onFail" | "onReady" | "presente">,
) {
  const {
    system,
    optionsA,
    optionsB,
    hidden,
    selected,
    explode,
    view,
    resetKey,
    zoom,
    locked,
    onSelect,
  } = props;
  const lienzo = useRef<HTMLCanvasElement>(null);
  const claveA = JSON.stringify(optionsA),
    claveB = optionsB ? JSON.stringify(optionsB) : "";

  const escena = useMemo(() => {
    const a = buildWall(system, optionsA),
      b = optionsB ? buildWall(system, optionsB) : null;
    const corre = b ? (a.max[0] - a.min[0]) / 2 + 0.45 : 0;
    const en = (m: typeof a, lado: number): Vec3 => [lado * corre - m.center[0], 0, -m.center[2]];
    const paredes = [
      { modelo: a, origen: en(a, -1) },
      ...(b ? [{ modelo: b, origen: en(b, 1) }] : []),
    ];
    /** Centro y medio diagonal de lo que se ve con esa separación. */
    const encuadre = (e: number) => {
      const min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity];
      for (const { modelo, origen } of paredes) {
        const caja = explodedBounds(modelo, e);
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k]!, caja.min[k]! + origen[k]!);
          max[k] = Math.max(max[k]!, caja.max[k]! + origen[k]!);
        }
      }
      return {
        centro: [0, 1, 2].map((k) => (min[k]! + max[k]!) / 2) as Vec3,
        radio: Math.hypot(...[0, 1, 2].map((k) => max[k]! - min[k]!)) / 2,
      };
    };
    const materiales = [
      ...new Set(
        paredes.flatMap((p) => p.modelo.layers.flatMap((l) => l.parts.map((q) => q.material))),
      ),
    ];
    return { paredes, encuadre, materiales };
  }, [system, claveA, claveB]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Lo que se está dibujando ahora y hacia dónde va. */
  const vista = useRef({
    az: VIEW_POSES[view].az,
    el: VIEW_POSES[view].el,
    acerca: 1,
    separacion: explode,
  });
  const meta = useRef({ ...vista.current });
  const dibujo = useRef<{ caras: CaraPlana[]; aPantalla: [number, number, number] }>({
    caras: [],
    aPantalla: [1, 0, 0],
  });
  const datos = useRef({ escena, hidden, selected, encima: null as string | null });
  datos.current = { ...datos.current, escena, hidden, selected };
  const muestras = useRef(new Map<WallMaterialKind, HTMLCanvasElement[]>());
  const pide = useRef<() => void>(() => undefined);

  useEffect(() => {
    const c = lienzo.current,
      ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const quieta = window.matchMedia("(prefers-reduced-motion: reduce)");
    let cuadro = 0,
      antes = 0;

    const pinta = () => {
      const {
        escena: { paredes, encuadre },
        hidden: ocultas,
        selected: elegida,
        encima,
      } = datos.current;
      const v = vista.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2),
        W = c.clientWidth,
        H = c.clientHeight;
      if (!W || !H) return;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
      }
      const { centro, radio } = encuadre(v.separacion);
      const escala = (Math.min(W * 0.94, H * 0.86) / (2 * radio)) * v.acerca;
      const { derecha, arriba } = ejes(v);
      const eje = (e: Vec3, p: Vec3) => e[0] * p[0] + e[1] * p[1] + e[2] * p[2];
      const tx = W / 2 - eje(derecha, centro) * escala,
        ty = H * 0.49 + eje(arriba, centro) * escala;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // el piso: un claro de luz y la sombra de apoyo
      const pie: Vec3 = [centro[0], 0, centro[2]];
      const px = eje(derecha, pie) * escala + tx,
        py = -eje(arriba, pie) * escala + ty;
      for (const [r, aplasta, color, alfa] of [
        [radio * 2.1, 1, "hormigon", 0.26],
        [radio * 1.15, 0.62, "negro", 0.55],
      ] as const) {
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(1, Math.max(0.04, Math.sin(v.el) * aplasta));
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * escala);
        g.addColorStop(0, conAlfa(color, alfa));
        g.addColorStop(1, conAlfa(color, 0));
        ctx.fillStyle = g;
        ctx.fillRect(-r * escala, -r * escala, 2 * r * escala, 2 * r * escala);
        ctx.restore();
      }

      const caras = dibujaPared(paredes, { az: v.az, el: v.el, separacion: v.separacion, ocultas });
      dibujo.current = { caras, aPantalla: [escala, tx, ty] };
      const patrones = new Map<WallMaterialKind, { patron: CanvasPattern; lado: number }>();
      ctx.lineJoin = "round";
      for (const cara of caras) {
        let area = 0;
        ctx.beginPath();
        cara.puntos.forEach(([x, y], i) => {
          const [x2, y2] = cara.puntos[(i + 1) % cara.puntos.length]!;
          area += x * y2 - x2 * y;
          ctx[i ? "lineTo" : "moveTo"](x * escala + tx, y * escala + ty);
        });
        ctx.closePath();
        area = (Math.abs(area) / 2) * escala * escala;
        ctx.globalAlpha = cara.opacidad;
        let relleno: string | CanvasPattern = rgb(cara.material);
        const juego = area > 14 ? muestras.current.get(cara.material) : undefined;
        if (juego) {
          let p = patrones.get(cara.material);
          if (!p) {
            const m: Muestra =
              juego.find((x, i) => i === juego.length - 1 || x.width <= escala * dpr * 1.5) ?? null;
            const patron = m && ctx.createPattern(m, "repeat");
            if (m && patron) patrones.set(cara.material, (p = { patron, lado: m.width }));
          }
          if (p) {
            const [a, b, d, e, f, g] = cara.uv.map((n) => n * escala) as CaraPlana["uv"];
            p.patron.setTransform(
              new DOMMatrix([
                a / p.lado,
                b / p.lado,
                -d / p.lado,
                -e / p.lado,
                f + d + tx,
                g + e + ty,
              ]),
            );
            relleno = p.patron;
          }
        }
        ctx.fillStyle = relleno;
        ctx.fill();
        // sombra propia, capa elegida y canto
        if (cara.luz < 0.995) {
          ctx.fillStyle = conAlfa("negro", Math.min(0.75, 1 - cara.luz));
          ctx.fill();
        } else if (cara.luz > 1.01) {
          ctx.fillStyle = conAlfa("cal", Math.min(0.3, (cara.luz - 1) * 0.7));
          ctx.fill();
        }
        if (cara.capa === elegida || cara.capa === encima) {
          ctx.fillStyle = conAlfa("laton", cara.capa === elegida ? 0.38 : 0.16);
          ctx.fill();
        }
        ctx.lineWidth = cara.linea ? 0.8 : 0.6;
        ctx.strokeStyle = cara.linea ? conAlfa("negro", 0.42) : relleno;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    const anda = (t: number) => {
      const dt = Math.min(0.05, antes ? (t - antes) / 1000 : 0.016);
      antes = t;
      const v = vista.current,
        m = meta.current,
        k = quieta.matches ? 1 : 1 - Math.exp(-dt * 7);
      const giro = shortestAngle(v.az, m.az);
      const falta =
        Math.abs(giro) +
        Math.abs(m.el - v.el) +
        Math.abs(m.acerca - v.acerca) +
        Math.abs(m.separacion - v.separacion);
      v.az += giro * k;
      v.el += (m.el - v.el) * k;
      v.acerca += (m.acerca - v.acerca) * k;
      v.separacion += (m.separacion - v.separacion) * k;
      const llego = k === 1 || falta < 2e-3;
      if (llego) Object.assign(v, m);
      pinta();
      cuadro = llego ? 0 : requestAnimationFrame(anda);
    };
    pide.current = () => {
      if (!cuadro) {
        antes = 0;
        cuadro = requestAnimationFrame(anda);
      }
    };
    const tamano = new ResizeObserver(() => pide.current());
    tamano.observe(c);
    return () => {
      cancelAnimationFrame(cuadro);
      cuadro = 0;
      tamano.disconnect();
      pide.current = () => undefined;
    };
  }, []);

  useEffect(() => {
    let vivo = true;
    for (const kind of escena.materiales)
      if (kind !== "acero")
        cargaMuestra(kind)
          .then((m) => {
            if (vivo) {
              muestras.current.set(kind, m);
              pide.current();
            }
          })
          .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [escena]);
  useEffect(() => {
    Object.assign(meta.current, { az: VIEW_POSES[view].az, el: VIEW_POSES[view].el, acerca: 1 });
    pide.current();
  }, [view, resetKey, system]);
  useEffect(() => {
    meta.current.separacion = explode;
    pide.current();
  }, [explode]);
  const veces = useRef(zoom.n);
  useEffect(() => {
    if (veces.current === zoom.n) return;
    veces.current = zoom.n;
    meta.current.acerca = Math.min(3, Math.max(0.5, meta.current.acerca / zoom.factor));
    pide.current();
  }, [zoom]);
  useEffect(() => {
    pide.current();
  }, [escena, hidden, selected]);

  // Girar arrastrando y elegir con un toque, igual que en el visor 3D.
  const arrastre = useRef<{ id: number; x: number; y: number; movio: number } | null>(null);
  const capaDe = (e: { clientX: number; clientY: number }) => {
    const r = lienzo.current?.getBoundingClientRect(),
      [escala, tx, ty] = dibujo.current.aPantalla;
    return r
      ? capaEn(
          dibujo.current.caras,
          (e.clientX - r.left - tx) / escala,
          (e.clientY - r.top - ty) / escala,
        )
      : null;
  };

  return (
    <canvas
      ref={lienzo}
      className="h-full w-full"
      style={{ touchAction: locked ? "pan-y" : "none" }}
      onPointerDown={(e) => {
        if (locked || e.button) return;
        arrastre.current = { id: e.pointerId, x: e.clientX, y: e.clientY, movio: 0 };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const a = arrastre.current;
        if (a?.id === e.pointerId) {
          const dx = e.clientX - a.x,
            dy = e.clientY - a.y;
          Object.assign(a, { x: e.clientX, y: e.clientY, movio: a.movio + Math.hypot(dx, dy) });
          if (a.movio < 5) return;
          meta.current.az = vista.current.az = vista.current.az - dx * 0.008;
          meta.current.el = vista.current.el = clampElevation(vista.current.el + dy * 0.006);
          pide.current();
        } else if (e.pointerType === "mouse") {
          const encima = capaDe(e);
          e.currentTarget.style.cursor = encima ? "pointer" : "grab";
          if (encima !== datos.current.encima) {
            datos.current.encima = encima;
            pide.current();
          }
        }
      }}
      onPointerUp={(e) => {
        const a = arrastre.current;
        arrastre.current = null;
        if (a && a.movio < 5) onSelect(capaDe(e));
      }}
      onPointerCancel={() => {
        arrastre.current = null;
      }}
      onPointerLeave={() => {
        if (datos.current.encima) {
          datos.current.encima = null;
          pide.current();
        }
      }}
    />
  );
}
