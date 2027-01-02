import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { VERTICAL, ahorra } from "@/components/portada/useSecuencia";
import { Barras } from "@/components/sitio/Barras";
import { Titular } from "@/components/sitio/Titular";
import { DURA, TOMAS } from "@/config/bienvenida";
import { reducedMotion } from "@/lib/motion";

/** Cuánto va de un tramo del recorrido, de 0 a 1, arrancando y frenando suave. */
const tramo = (v: number, desde: number, hasta: number) => {
  const t = Math.min(1, Math.max(0, (v - desde) / (hasta - desde)));
  return t * t * (3 - 2 * t);
};

/**
 * Mueve la sala con el scroll: la ventana arranca como una franja de cine en medio del negro, se abre hasta llenar la pantalla y, antes
 * de irse, dos bandas la vuelven a cerrar. Deja `--abre`, `--sigue` y `--cierra` (de 0 a 1) en la sección; sin JavaScript o con
 * movimiento reducido no están, y la ventana se ve abierta.
 */
function useSala(seccion: RefObject<HTMLElement | null>, alAbrir: (abierta: boolean) => void) {
  const avisa = useRef(alAbrir);
  avisa.current = alAbrir;
  useEffect(() => {
    const el = seccion.current;
    if (!el || reducedMotion()) {
      avisa.current(true);
      return;
    }
    let frame = 0;
    let va = 0;
    let esta: number | null = null;
    const pone = () => {
      frame = 0;
      // Con un poco de inercia, como la portada: los pasos de la rueda del mouse no se notan.
      esta = esta === null || Math.abs(va - esta) < 0.0006 ? va : esta + (va - esta) * 0.16;
      const abre = tramo(esta, -0.32, 0.4);
      el.style.setProperty("--abre", abre.toFixed(4));
      el.style.setProperty("--sigue", tramo(esta, 0, 1.1).toFixed(4));
      el.style.setProperty("--cierra", tramo(esta, 0.82, 1.05).toFixed(4));
      avisa.current(abre > 0.55);
      if (esta !== va) frame = requestAnimationFrame(pone);
    };
    const mide = () => {
      const caja = el.getBoundingClientRect();
      const largo = Math.max(1, caja.height - window.innerHeight);
      va = Math.min(1.2, Math.max(-1, -caja.top / largo));
      if (!frame) frame = requestAnimationFrame(pone);
    };
    mide();
    window.addEventListener("scroll", mide, { passive: true });
    window.addEventListener("resize", mide);
    return () => {
      window.removeEventListener("scroll", mide);
      window.removeEventListener("resize", mide);
      cancelAnimationFrame(frame);
    };
  }, [seccion]);
}

/**
 * Bienvenida: apenas termina la casa de la portada, una sala a oscuras se abre a Punta del Diablo. Es un solo video, sin sonido, con
 * tomas aéreas reales que se funden una en otra (tools/bienvenida); el archivo no se toca, lo que cambia es cómo entra y cómo se ve.
 * Los años son los de "Nosotros" (About.tsx).
 *
 * El video se monta y se descarga recién al acercarse. Con movimiento reducido o ahorro de datos queda la imagen fija y arranca
 * solo si la persona lo pide; esa imagen también es lo que se ve sin JavaScript.
 */
export function Bienvenida() {
  const seccion = useRef<HTMLElement>(null);
  const sala = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const tablas = useRef<HTMLOListElement>(null);
  /** Una toma pedida antes de que el video estuviera listo. */
  const pedida = useRef<number | null>(null);
  const [cerca, setCerca] = useState(false);
  const [visible, setVisible] = useState(false);
  /** Lo que quiere la persona; el video además se detiene cuando sale de la pantalla. */
  const [andando, setAndando] = useState(false);
  const [abierta, setAbierta] = useState(true);
  const [toma, setToma] = useState(0);
  useSala(seccion, setAbierta);

  useEffect(() => {
    const el = sala.current;
    if (!el) return;
    setAndando(!reducedMotion() && !ahorra());
    const previa = new IntersectionObserver(([e]) => e.isIntersecting && setCerca(true), {
      rootMargin: "100% 0px",
    });
    const vista = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), {
      threshold: 0.15,
    });
    previa.observe(el);
    vista.observe(el);
    return () => {
      previa.disconnect();
      vista.disconnect();
    };
  }, []);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (!andando || !visible) {
      v.pause();
      return;
    }
    // React no escribe el atributo `muted`, y sin él algunos navegadores no dejan arrancar solo.
    v.muted = true;
    v.play().catch((error: DOMException) => {
      if (error.name === "NotAllowedError") setAndando(false);
    });
  }, [cerca, andando, visible]);

  // La tabla de cada toma se llena mientras dura, igual que las etapas de la portada.
  useEffect(() => {
    if (!cerca || !visible) return;
    let frame = 0;
    const sigue = () => {
      const t = video.current?.currentTime ?? 0;
      TOMAS.forEach((x, i) => {
        const hasta = TOMAS[i + 1]?.desde ?? DURA;
        const llena = Math.min(1, Math.max(0, (t - x.desde) / (hasta - x.desde)));
        (tablas.current?.children[i] as HTMLElement | undefined)?.style.setProperty(
          "--llena",
          llena.toFixed(3),
        );
      });
      setToma(TOMAS.filter((x) => t >= x.desde).length - 1);
      if (andando) frame = requestAnimationFrame(sigue);
    };
    sigue();
    return () => cancelAnimationFrame(frame);
  }, [cerca, visible, andando]);

  const va = (i: number) => {
    const v = video.current;
    if (v && v.readyState > 0) v.currentTime = TOMAS[i]!.desde + 0.05;
    else pedida.current = i;
    setAndando(true);
  };

  return (
    <section
      ref={seccion}
      id="bienvenida"
      data-tema="noche"
      data-abierta={abierta || undefined}
      aria-labelledby="bienvenida-title"
      className="bienvenida"
    >
      <div ref={sala} className="bienvenida-sala">
        <div className="bienvenida-ventana">
          <picture>
            <source
              media={VERTICAL}
              srcSet="/videos/bienvenida-alto.webp"
              width={800}
              height={1000}
            />
            <img
              src="/videos/bienvenida-ancho.webp"
              alt="Punta del Diablo desde el aire: el pueblo, la punta de rocas y la ensenada."
              width={1920}
              height={824}
              loading="lazy"
              decoding="async"
            />
          </picture>
          {cerca && (
            <video
              ref={video}
              aria-hidden="true"
              muted
              loop
              playsInline
              disablePictureInPicture
              preload={andando ? "auto" : "none"}
              onLoadedMetadata={(e) => {
                if (pedida.current === null) return;
                e.currentTarget.currentTime = TOMAS[pedida.current]!.desde + 0.05;
                pedida.current = null;
              }}
            >
              <source src="/videos/bienvenida-alto.mp4" type="video/mp4" media={VERTICAL} />
              <source src="/videos/bienvenida-ancho.mp4" type="video/mp4" />
            </video>
          )}
        </div>
        <i aria-hidden="true" className="bienvenida-banda" />
        <i aria-hidden="true" className="bienvenida-banda bienvenida-banda--abajo" />

        <div className="lienzo bienvenida-texto">
          <div
            className="reveal bienvenida-titulo"
            data-entrada="interior"
            data-reveal={abierta ? undefined : "pending"}
          >
            <Titular
              id="bienvenida-title"
              texto="Bienvenidos a Punta del Diablo"
              lineas={["Bienvenidos a", "Punta del Diablo"]}
              alto={11.5}
            />
          </div>
          <p className="bajada bienvenida-sube font-medium">
            Acá vivimos desde 2014 y construimos desde 2015.
          </p>
          <div className="bienvenida-pie bienvenida-sube">
            <ol ref={tablas} aria-label="Tomas del video">
              {TOMAS.map((x, i) => (
                <li key={x.nombre} style={{ "--llena": 0 } as CSSProperties}>
                  <button
                    type="button"
                    onClick={() => va(i)}
                    aria-current={toma === i ? "step" : undefined}
                  >
                    <span className="rotulo">{x.nombre}</span>
                    <i aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="bienvenida-pausa"
              aria-label={andando ? "Pausar el video" : "Reproducir el video"}
              onClick={() => setAndando((a) => !a)}
            >
              {andando ? (
                <svg aria-hidden="true" viewBox="0 0 18 16" fill="currentColor">
                  <rect x="3" width="4" height="16" />
                  <rect x="11" width="4" height="16" />
                </svg>
              ) : (
                <Barras />
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
