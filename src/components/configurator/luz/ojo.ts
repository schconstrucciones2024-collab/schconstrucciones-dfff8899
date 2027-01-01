/**
 * El ojo se acostumbra a la luz del lugar donde está: al entrar caminando a la casa, los ambientes se aclaran de a poco y lo que se ve por la
 * ventana queda más claro; al salir, al revés. Lo escribe `LuzDeLaCasa` y lo lee `Atmosphere`, que pone la exposición. Afuera nunca baja de
 * la que corresponde a la hora. En las vistas sin techo entra el sol de lleno y se ve también la casa por fuera: se aclara mucho menos, para no
 * quemar el piso ni los muros.
 */
const TOPE = { caminando: 2.7, adentro: 1.28, deArriba: 1.1 } as const;
/** Desde dónde se mira: en un recorrido o por fuera, adentro con el techo sacado, o la casa cortada. */
export type Mirada = keyof typeof TOPE;
/** Cuánto compensa: 1 sería ver siempre igual de claro, también en un galpón sin ventanas. */
const COMPENSA = 0.42;
/** Lo que tarda en hacer casi todo el cambio (s). */
const TARDA = 0.45;

export const ojo = {
  /** Por cuánto se multiplica la exposición. */
  factor: 1,
  /** `comparada`: cuánta luz hay en el lugar que se mira respecto de la de afuera. Devuelve si todavía se está acostumbrando. */
  mirar(comparada: number, dt: number, desde: Mirada = "caminando"): boolean {
    const meta = Math.min(TOPE[desde], Math.max(1, Math.max(comparada, 1e-3) ** -COMPENSA));
    if (Math.abs(meta / ojo.factor - 1) < 0.004) {
      ojo.factor = meta;
      return false;
    }
    ojo.factor *= (meta / ojo.factor) ** (1 - Math.exp(-dt / TARDA));
    return true;
  },
};
