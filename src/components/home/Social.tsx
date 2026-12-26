import { Reveal } from "@/lib/motion";
import { CONTACT } from "@/data/projects";
import { Barras } from "@/components/sitio/Barras";
import { SOCIALS } from "./socialLinks";

/** WhatsApp ya está en la cabecera, en Contacto y en el botón flotante: acá van las redes. */
const REDES = SOCIALS.filter((social) => social.label !== "WhatsApp");

/** Franja corta: dónde se ve el proceso de las obras. */
export function Social() {
  return (
    <section id="redes" data-tema="claro" aria-labelledby="redes-title">
      <div className="lienzo grid gap-x-16 gap-y-10 py-16 lg:grid-cols-12 lg:py-24">
        <Reveal className="lg:col-span-6">
          <h2 id="redes-title" className="titulo-2">Seguí nuestras obras</h2>
          <p className="bajada mt-5 max-w-[46ch] text-muted-foreground">
            En <a href={CONTACT.instagram} target="_blank" rel="noopener noreferrer" className="enlace font-semibold text-foreground">Instagram</a> están las imágenes del proceso de cada proyecto, con consejos y mucho más. Todo el contenido también está en las demás redes.
          </p>
        </Reveal>
        <Reveal as="ul" delay={120} className="self-end lg:col-span-5 lg:col-start-8">
          {REDES.map(({ Icon, label, handle, href }) => (
            <li key={label} className="border-t border-border last:border-b">
              <a href={href} target="_blank" rel="noopener noreferrer" className="group flex min-h-14 items-center gap-4 py-2 transition-colors hover:text-acento">
                <Icon size={22} className="shrink-0" />
                <span className="font-semibold">{label}</span>
                <span className="rotulo ml-auto text-right text-muted-foreground">{handle}</span>
                <Barras />
              </a>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
