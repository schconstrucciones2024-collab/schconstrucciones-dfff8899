import { Link } from "@tanstack/react-router";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { Barras } from "@/components/sitio/Barras";
import { LEGAL_PAGES, LEGAL_UPDATED, type LegalBlock } from "@/config/legal";
import "./legal.css";

const ancla = (titulo: string) => titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Página de texto legal (privacidad, aviso legal): el índice queda a un lado y el texto, a un ancho cómodo para leer. */
export function LegalPage({ ruta, title, intro, sections }: { ruta: string; title: string; intro: string; sections: LegalBlock[] }) {
  const otra = Object.values(LEGAL_PAGES).find((p) => p.path !== ruta)!;
  return (
    <>
      <SiteHeader home={false} tema="papel" />
      <main id="contenido" data-tema="papel" className="legal">
        <article className="lienzo">
          <Link to="/" className="group inline-flex min-h-11 items-center gap-3 font-semibold"><Barras hacia="izquierda" className="text-primary" /> <span className="enlace">Volver al inicio</span></Link>
          <header className="mt-6 grid items-end gap-x-16 gap-y-6 lg:grid-cols-12">
            <h1 className="titulo-1 lg:col-span-7">{title}</h1>
            <p className="bajada lg:col-span-5">{intro}</p>
          </header>
          <div className="mt-[clamp(2.5rem,5vw,5rem)] grid gap-x-16 gap-y-10 lg:grid-cols-12">
            <nav aria-label="En esta página" className="legal-indice lg:col-span-4">
              <ol>{sections.map((s) => <li key={s.title}><a href={`#${ancla(s.title)}`}>{s.title}</a></li>)}</ol>
              <p className="rotulo mt-6 text-muted-foreground">Última actualización: {LEGAL_UPDATED}</p>
              <Link to={otra.path} className="enlace mt-2 inline-flex min-h-11 items-center font-semibold">{otra.title}</Link>
            </nav>
            <div className="lg:col-span-8">
              {sections.map((section) => (
                <section key={section.title} id={ancla(section.title)} className="legal-bloque">
                  <h2 className="titulo-3">{section.title}</h2>
                  {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {section.items && <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>}
                </section>
              ))}
            </div>
          </div>
        </article>
      </main>
      <SiteFooter home={false} />
    </>
  );
}
