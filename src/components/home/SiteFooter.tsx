import { Link } from "@tanstack/react-router";
import { MapPin } from "lucide-react";
import logoCompleto from "@/assets/logo-sch-construcciones.png.asset.json";
import { whatsappUrl } from "@/lib/contactInquiry";
import { CONTACT } from "@/data/projects";
import { LEGAL_PAGES, copyrightNotice } from "@/config/legal";
import { MAIN_NAV, TOOL_NAV } from "@/data/navLinks";
import { SERVICE_LINKS } from "@/data/servicios";
import { Barras } from "@/components/sitio/Barras";
import { BotonEnlace } from "@/components/sitio/Boton";
import { Correo } from "@/components/sitio/Correo";
import { Titular } from "@/components/sitio/Titular";
import { Reveal } from "@/lib/motion";
import { AnchorLink, ToolAnchor } from "./nav";
import { SOCIALS, WhatsAppIcon } from "./socialLinks";

const enlace = "inline-flex min-h-11 items-center gap-3 text-balance py-2.5 leading-snug text-muted-foreground transition-colors hover:text-primary";

/** Pie: el lema de SCH a todo el ancho, el último paso hacia el contacto y todos los caminos del sitio. */
export function SiteFooter({ home = true }: { home?: boolean }) {
  return (
    <footer data-tema="mar">
      <div className="lienzo pt-20 lg:pt-28">
        <Reveal entrada="interior">
          <Titular
            as="p"
            texto="Construir confianza. Edificar futuro."
            lineas={["Construir confianza.", { texto: "Edificar futuro.", className: "text-primary" }]}
            alto={8.6}
            celular={{ lineas: ["Construir", "confianza.", { texto: "Edificar", className: "text-primary" }, { texto: "futuro.", className: "text-primary" }], alto: 13 }}
            junta={0.2}
          />
        </Reveal>
        <div className="mt-14 flex flex-col gap-6 border-b border-border pb-14 sm:flex-row sm:items-center sm:justify-between lg:mt-20 lg:pb-20">
          <p className="titulo-3">Tu proyecto puede ser el próximo.</p>
          <BotonEnlace href={whatsappUrl("Hola SCH, quiero hablar de mi proyecto.")} className="shrink-0">Hablemos de tu proyecto</BotonEnlace>
        </div>
      </div>

      <div className="lienzo grid gap-12 py-14 md:grid-cols-2 md:grid-rows-[auto_1fr] lg:grid-cols-12 lg:grid-rows-1 lg:gap-10 lg:py-20">
        <div className="lg:col-span-3">
          <img src={logoCompleto.url} alt="SCH Construcciones" width={96} height={98} loading="lazy" decoding="async" className="size-28 object-contain" />
          <p className="mt-6 flex items-start gap-3 text-muted-foreground"><MapPin aria-hidden="true" className="mt-1 size-5 shrink-0" /> Punta del Diablo, Rocha, Uruguay</p>
          <ul className="-ml-2.5 mt-4 flex flex-wrap gap-1">
            {SOCIALS.filter((social) => social.label !== "WhatsApp").map(({ Icon, label, href }) => (
              <li key={label}>
                <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} de SCH Construcciones`} className="inline-flex size-11 items-center justify-center text-muted-foreground transition-colors hover:text-primary"><Icon size={22} /></a>
              </li>
            ))}
          </ul>
        </div>

        <nav aria-label="Pie de página" className="grid grid-cols-2 gap-8 md:row-span-2 lg:col-span-5 lg:row-span-1">
          <div>
            <h2 className="titulo-4">Navegación</h2>
            <ul className="mt-3">
              {MAIN_NAV.map(({ label, id }) => <li key={id}><AnchorLink id={id} home={home} className={enlace}>{label}</AnchorLink></li>)}
            </ul>
          </div>
          <div>
            <h2 className="titulo-4">Servicios</h2>
            <ul className="mt-3">
              {SERVICE_LINKS.map((link) => <li key={link.to}><Link to={link.to} className={enlace}>{link.label}</Link></li>)}
              {TOOL_NAV.map((tool) => <li key={tool.id}><ToolAnchor tool={tool} home={home} className={enlace}>{tool.label}</ToolAnchor></li>)}
            </ul>
          </div>
        </nav>

        <div className="lg:col-span-4 lg:pl-6">
          <h2 className="titulo-4">Contacto</h2>
          <ul className="mt-3">
            <li><a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className={enlace}><WhatsAppIcon size={20} className="shrink-0" /> {CONTACT.whatsappLabel}</a></li>
            <li><Correo className={enlace} /></li>
          </ul>
        </div>
      </div>

      <div className="lienzo rotulo flex flex-col gap-x-8 border-t border-border py-5 text-muted-foreground lg:flex-row lg:items-center lg:justify-between">
        <span className="py-2">{copyrightNotice()}</span>
        <nav aria-label="Información legal" className="flex flex-wrap items-center gap-x-7">
          <Link to={LEGAL_PAGES.avisoLegal.path} className="enlace inline-flex min-h-11 items-center">Aviso legal y derechos de autor</Link>
          <Link to={LEGAL_PAGES.privacidad.path} className="enlace inline-flex min-h-11 items-center">Política de privacidad</Link>
          <a href="#contenido" className="enlace group inline-flex min-h-11 items-center gap-2.5">Volver arriba <Barras hacia="arriba" /></a>
        </nav>
      </div>
    </footer>
  );
}
