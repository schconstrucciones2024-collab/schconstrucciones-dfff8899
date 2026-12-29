import { useMouse } from "./mouseDelPaseo";

const CON_EL_DEDO =
    "Caminá con la palanca o tocando el piso. Arrastrá para mirar alrededor. Tocá una puerta o una ventana para abrirla o cerrarla.",
  CON_EL_MOUSE =
    "Caminá con W A S D o las flechas (Mayús, más rápido) o con un clic en el piso. Con E, o con un clic, abrís y cerrás puertas y ventanas.",
  // (con el mouse suelto, el primer clic en la vista solo lo retoma)
  CON_EL_TECLADO =
    "Caminá con W A S D o las flechas (Mayús, más rápido). Con E abrís y cerrás puertas y ventanas.";

/** Cómo se maneja el paseo, según con qué se maneja y quién tiene el mouse. `corta`: en pantallas chicas ya no hace falta. */
export function AyudaDelPaseo({ tactil, corta }: { tactil: boolean; corta: boolean }) {
  const modo = useMouse((s) => s.modo),
    negado = useMouse((s) => s.negado);
  return (
    <p
      className={`max-w-md bg-background px-3 py-2 text-xs leading-relaxed text-foreground ${corta ? "max-sm:hidden" : ""}`}
    >
      {tactil ? (
        CON_EL_DEDO
      ) : modo === "suelto" ? (
        <>
          El mouse está suelto: podés usar los botones. {CON_EL_TECLADO} Esc termina el recorrido.
        </>
      ) : negado ? (
        <>
          Mové el mouse sobre la vista para mirar, sin apretar nada; cerca de un costado, sigue
          girando. Este navegador no deja esconder el puntero, por eso lo seguís viendo.{" "}
          {CON_EL_MOUSE} Esc termina el recorrido.
        </>
      ) : (
        <>
          Mové el mouse para mirar, sin apretar nada. {CON_EL_MOUSE} Esc termina el recorrido; el
          clic derecho solo suelta el mouse, para usar los botones.
        </>
      )}
    </p>
  );
}

/** El centro de la vista: el punto donde actúa el clic o, si el mouse está suelto, cómo volver a mirar con él. */
export function MiraDelPaseo() {
  const modo = useMouse((s) => s.modo),
    apunta = useMouse((s) => s.apunta);
  if (modo === "libre") return null;
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      {modo === "capturado" ? (
        <span className="paseo-mira" data-apunta={apunta || undefined} aria-hidden="true" />
      ) : (
        <p className="bg-background px-4 py-2 text-center text-sm font-semibold text-foreground">
          Hacé clic en la vista para mirar con el mouse
        </p>
      )}
    </div>
  );
}
