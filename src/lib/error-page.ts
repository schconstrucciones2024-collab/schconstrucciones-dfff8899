/**
 * Página que devuelve el servidor cuando no puede armar ninguna otra. Es HTML suelto, con los colores y las barras del sitio
 * escritos a mano: si algo falla acá, no puede depender del resto del código. Que los colores sean los de la marca lo cuida
 * `src/config/marca.test.ts`.
 */
export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Esta página no se pudo cargar | SCH Construcciones</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <style>
      @font-face { font-family: Saira; font-weight: 100 900; font-stretch: 50% 125%; font-display: swap; src: url("/saira-latin.woff2") format("woff2"); }
      * { box-sizing: border-box; margin: 0; }
      body { display: grid; align-content: center; min-height: 100vh; padding: clamp(1.25rem, 6vw, 6rem); background: #0f0e0c; color: #f1eee8; font: 1.0625rem/1.6 Saira, Arial, sans-serif; }
      svg { width: 3.4rem; fill: #dcb264; }
      h1 { margin-top: 1.75rem; max-width: 14ch; font-size: clamp(2.35rem, 1.2rem + 4.9vw, 6rem); font-weight: 600; line-height: 1; letter-spacing: -0.02em; }
      p { margin-top: 1.5rem; max-width: 44ch; font-size: 1.2rem; line-height: 1.5; }
      .acciones { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 2rem; }
      a, button { display: inline-flex; align-items: center; min-height: 3.5rem; padding: 0.7rem 1.5rem; border: 1px solid #f1eee880; background: none; color: inherit; font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
      button { border-color: #dcb264; background: #dcb264; color: #0f0e0c; }
      :focus-visible { outline: 2px solid #dcb264; outline-offset: 3px; }
    </style>
  </head>
  <body>
    <main>
      <svg viewBox="0 0 18 16" aria-hidden="true"><rect width="18" height="3.5" /><rect x="3.5" y="6" width="11" height="3.5" /><rect x="7" y="12" width="4" height="3.5" /></svg>
      <h1>Esta página no se pudo cargar</h1>
      <p>Algo salió mal de nuestro lado. Probá de nuevo o volvé al inicio. Si necesitás algo ahora, escribinos por WhatsApp.</p>
      <div class="acciones">
        <button type="button" onclick="location.reload()">Intentar de nuevo</button>
        <a href="/">Volver al inicio</a>
        <a href="https://wa.me/59895564068">Escribir por WhatsApp</a>
      </div>
    </main>
  </body>
</html>`;
}
