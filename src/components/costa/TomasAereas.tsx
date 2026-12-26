import { useEffect, useRef, useState } from "react";
import { TOMAS_AEREAS, VIDEO_AEREO, tomaEn } from "@/config/tomasAereas";
import { reducedMotion } from "@/lib/motion";
import "./tomas.css";

const ahorraDatos = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/**
 * Tomas aéreas reales de Punta del Diablo, debajo de la ilustración de la costa.
 * El video se descarga recién al acercarse. Con movimiento reducido o ahorro de datos
 * queda la imagen fija y arranca solo si la persona lo pide. Esa imagen también es lo que se ve
 * sin JavaScript: ahí el video no se monta.
 */
export function TomasAereas() {
  const escenario = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [cerca, setCerca] = useState(false);
  const [visible, setVisible] = useState(false);
  /** Lo que quiere la persona; el video además se detiene cuando sale de la pantalla. */
  const [andando, setAndando] = useState(false);
  const [actual, setActual] = useState(0);

  useEffect(() => {
    const el = escenario.current;
    if (!el) return;
    setAndando(!reducedMotion() && !ahorraDatos());
    const previa = new IntersectionObserver(([e]) => e.isIntersecting && setCerca(true), {
      rootMargin: "50% 0px",
    });
    const vista = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), {
      threshold: 0.25,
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

  const elegir = (i: number) => {
    const v = video.current;
    if (!v) return;
    const saltar = () => {
      v.currentTime = TOMAS_AEREAS[i].desde;
    };
    saltar();
    // Si el video todavía no cargó, algunos navegadores pierden el salto: se repite al cargar.
    if (v.readyState === 0) v.addEventListener("loadedmetadata", saltar, { once: true });
    setActual(i);
    setAndando(true);
  };

  return (
    <figure data-tema="noche" className="tomas" aria-label="Tomas aéreas de Punta del Diablo">
      <div ref={escenario} className="tomas-escenario">
        <img
          src={VIDEO_AEREO.fija}
          alt=""
          width={1280}
          height={720}
          loading="lazy"
          decoding="async"
        />
        {cerca && (
          <video
            ref={video}
            poster={VIDEO_AEREO.fija}
            muted
            loop
            playsInline
            disablePictureInPicture
            preload={andando ? "auto" : "none"}
            aria-label="Video sin sonido: ensenada, playa, rocas y pueblo vistos desde el aire"
            onTimeUpdate={(e) => setActual(tomaEn(e.currentTarget.currentTime))}
          >
            <source src={VIDEO_AEREO.chico} type="video/mp4" media="(max-width: 48rem)" />
            <source src={VIDEO_AEREO.grande} type="video/mp4" />
          </video>
        )}
        <button
          type="button"
          className="boton boton--linea boton--chico tomas-pausa"
          onClick={() => setAndando((a) => !a)}
        >
          {andando ? "Pausar" : "Reproducir"}
        </button>
      </div>

      <ul className="tomas-lista" aria-label="Elegir una toma">
        {TOMAS_AEREAS.map((toma, i) => (
          <li key={toma.titulo}>
            <button
              type="button"
              className="tomas-opcion"
              aria-current={i === actual ? "true" : undefined}
              onClick={() => elegir(i)}
            >
              <img
                src={toma.miniatura}
                alt=""
                width={480}
                height={270}
                loading="lazy"
                decoding="async"
              />
              <span className="rotulo">{toma.titulo}</span>
            </button>
          </li>
        ))}
      </ul>

      <figcaption className="lienzo rotulo flex justify-between gap-6 py-4 text-tenue">
        <span>Punta del Diablo, Rocha</span>
        <span>Tomas aéreas</span>
      </figcaption>
    </figure>
  );
}
