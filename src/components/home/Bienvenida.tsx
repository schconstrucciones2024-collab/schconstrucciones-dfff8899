import { useEffect, useRef, useState } from "react";
import { VERTICAL, ahorra } from "@/components/portada/useSecuencia";
import { Barras } from "@/components/sitio/Barras";
import { Titular } from "@/components/sitio/Titular";
import { Reveal, reducedMotion, useSectionProgress } from "@/lib/motion";

/**
 * Bienvenida: apenas termina la casa de la portada se abre una ventana a Punta del Diablo. Es un solo video, sin sonido, con
 * tomas aéreas reales que se funden una en otra (tools/bienvenida). Los años son los de "Nosotros" (About.tsx).
 *
 * El video se monta y se descarga recién al acercarse. Con movimiento reducido o ahorro de datos queda la imagen fija y arranca
 * solo si la persona lo pide; esa imagen también es lo que se ve sin JavaScript.
 */
export function Bienvenida() {
  const seccion = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [cerca, setCerca] = useState(false);
  const [visible, setVisible] = useState(false);
  /** Lo que quiere la persona; el video además se detiene cuando sale de la pantalla. */
  const [andando, setAndando] = useState(false);
  useSectionProgress(seccion);

  useEffect(() => {
    const el = seccion.current;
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

  return (
    <section
      ref={seccion}
      id="bienvenida"
      data-tema="noche"
      aria-labelledby="bienvenida-title"
      className="bienvenida"
    >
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
          >
            <source src="/videos/bienvenida-alto.mp4" type="video/mp4" media={VERTICAL} />
            <source src="/videos/bienvenida-ancho.mp4" type="video/mp4" />
          </video>
        )}
      </div>

      <div className="lienzo bienvenida-texto">
        <Reveal entrada="interior" className="bienvenida-titulo">
          <Titular
            id="bienvenida-title"
            texto="Bienvenidos a Punta del Diablo"
            lineas={["Bienvenidos a", "Punta del Diablo"]}
            alto={11.5}
          />
        </Reveal>
        <p className="bajada font-medium">Acá vivimos desde 2014 y construimos desde 2015.</p>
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
    </section>
  );
}
