import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Analytics } from "../components/home/Analytics";
import { ImageGuard } from "../components/home/ImageGuard";
import { SiteFooter } from "../components/home/SiteFooter";
import { SiteHeader } from "../components/home/SiteHeader";
import { AnuncioDePagina } from "../components/sitio/AnuncioDePagina";
import { Aviso } from "../components/sitio/Aviso";
import { Barras } from "../components/sitio/Barras";
import { BotonAccion, BotonEnlace } from "../components/sitio/Boton";
import { copyrightNotice } from "../config/legal";
import { MARCA } from "../config/marca";
import { CONTACT } from "../data/projects";

function NotFoundComponent() {
  return (
    <>
      <title>Página no encontrada | SCH Construcciones</title>
      <SiteHeader home={false} />
      <Aviso
        titulo="Acá no hay nada construido"
        lineas={["Acá no hay", "nada construido"]}
        alto={14}
        imagen={{ src: "/images/servicios/woodframe.webp", srcSet: "/images/servicios/woodframe-800.webp 800w, /images/servicios/woodframe.webp 1600w", alt: "Ilustración de una cabaña a medio construir, con el entramado de madera a la vista" }}
      >
        <p className="bajada mt-8">La página que buscás no existe o cambió de lugar.</p>
        <ul className="aviso-lista">
          <li><Link to="/" className="group">Volver al inicio <Barras className="text-acento" /></Link></li>
          <li><Link to="/" hash="proyectos" className="group">Ver las obras <Barras className="text-acento" /></Link></li>
          <li><Link to="/cotizar" className="group">Calcular el precio de mi casa <Barras className="text-acento" /></Link></li>
          <li><Link to="/disenar" className="group">Diseñar mi casa en 3D <Barras className="text-acento" /></Link></li>
        </ul>
      </Aviso>
      <SiteFooter home={false} />
    </>
  );
}

/** Si algo se rompe no se usan la cabecera ni el pie del sitio: el error puede venir de ahí. */
function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <Aviso titulo="Esta página no se pudo cargar" lineas={["Esta página", "no se pudo cargar"]} alto={11}>
      <title>Esta página no se pudo cargar | SCH Construcciones</title>
      <p className="bajada mt-8 max-w-[44ch]">Algo salió mal de nuestro lado. Probá de nuevo o volvé al inicio. Si necesitás algo ahora, escribinos.</p>
      <div className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
        <BotonAccion
          hacia={null}
          onClick={() => {
            router.invalidate();
            reset();
          }}
        >
          Intentar de nuevo
        </BotonAccion>
        <BotonEnlace aspecto="linea" hacia={null} href="/">Volver al inicio</BotonEnlace>
        <BotonEnlace aspecto="linea" hacia={null} href={CONTACT.whatsapp}>Escribir por WhatsApp</BotonEnlace>
      </div>
    </Aviso>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "author", content: "SCH Construcciones" },
      { name: "copyright", content: copyrightNotice() },
      { name: "google-site-verification", content: "x188Ch_oRn0G-UjBioQpY_tgduqliVTpo4EFl15DUxc" },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "es_UY" },
      { property: "og:site_name", content: "SCH Construcciones" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: MARCA.negro },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      // La letra del sitio se pide desde el principio, para que el texto no cambie al cargar.
      { rel: "preload", as: "font", href: "/saira-latin.woff2", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <AnuncioDePagina />
      <Analytics />
      <ImageGuard />
    </QueryClientProvider>
  );
}
