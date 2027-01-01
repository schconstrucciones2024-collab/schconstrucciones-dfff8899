import { ShaderChunk } from "three";
import { TONO_GLSL } from "@/lib/tono";

/** La función que three deja libre para una curva propia (`CustomToneMapping`), tal como viene. */
const LIBRE = "vec3 CustomToneMapping( vec3 color ) { return color; }";

/**
 * Pone la curva de tono del visor (`src/lib/tono.ts`) en el lugar de la que three deja libre. Hay que llamarla antes de que se compile el primer
 * material; repetirla no hace nada. Devuelve `false` si three cambió esa parte: en ese caso el visor sigue con la curva ACES de siempre.
 */
export function instalarTono(): boolean {
  const antes = ShaderChunk.tonemapping_pars_fragment;
  if (antes.includes(TONO_GLSL)) return true;
  if (!antes.includes(LIBRE)) return false;
  ShaderChunk.tonemapping_pars_fragment = antes.replace(LIBRE, () => TONO_GLSL);
  return true;
}
