/** ¿Este navegador puede dibujar en 3D? Se pregunta antes de montar un visor: si no puede, se muestra su alternativa. */
export function hayWebgl(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    // La prueba no se queda con un contexto: los navegadores permiten pocos a la vez.
    (gl as WebGLRenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}
