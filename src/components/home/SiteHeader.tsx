import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, X } from "lucide-react";
import logoSch from "@/assets/logo-sch-medallon.png.asset.json";
import { Barras } from "@/components/sitio/Barras";
import { Correo } from "@/components/sitio/Correo";
import { CONTACT } from "@/data/projects";
import { SERVICE_LINKS } from "@/data/servicios";
import { MAIN_NAV, TOOL_NAV } from "@/data/navLinks";
import { AnchorLink, ToolAnchor, useActiveNav, useCabecera, type Tema } from "./nav";
import { WhatsAppIcon } from "./socialLinks";
import "./cabecera.css";

/** Menú "Servicios": ancla de la home, las páginas de servicio y las herramientas. Se abre con clic, foco o mouse. */
function ServicesMenu({ home, current }: { home: boolean; current: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const cerrar = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Si el foco estaba en un enlace del panel, vuelve al botón que lo abrió: si no, se pierde al ocultarse.
      if (ref.current?.contains(document.activeElement)) boton.current?.focus();
      setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div
      ref={ref}
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={cerrar}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}
    >
      <button ref={boton} type="button" aria-expanded={open} aria-controls="menu-servicios" onClick={() => setOpen((value) => !value)} className="nav-enlace" {...(current ? { "aria-current": "location" as const } : {})}>
        Servicios <ChevronDown aria-hidden="true" className={`size-4 transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
      </button>
      <div id="menu-servicios" className="nav-panel" data-abierto={open || undefined}>
        <div className="grid w-[40rem] grid-cols-2 gap-x-8 bg-card p-6 text-card-foreground shadow-[0_30px_60px_-30px_var(--negro)]">
          <ul>
            <li><AnchorLink id="servicios" home={home} onClick={cerrar} className="nav-item"><b>Todos los servicios</b><span>Obra nueva, ampliaciones y reformas</span></AnchorLink></li>
            {SERVICE_LINKS.map((link) => (
              <li key={link.to}><Link to={link.to} onClick={cerrar} className="nav-item"><b>{link.label}</b><span>{link.detail}</span></Link></li>
            ))}
          </ul>
          <ul className="border-l border-border pl-8">
            {TOOL_NAV.map((tool) => (
              <li key={tool.id}><ToolAnchor tool={tool} home={home} onClick={cerrar} className="nav-item"><b>{tool.label}</b><span>{tool.detail}</span></ToolAnchor></li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function MobileMenu({ open, onClose, home }: { open: boolean; onClose: () => void; home: boolean }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { onClose(); return; }
      if (event.key !== "Tab") return;
      const focusables = panelRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])");
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    // El panel pasa de oculto a visible con una transición: se enfoca recién cuando ya es visible.
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 60);
    return () => { window.clearTimeout(focusTimer); document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", onKey); };
  }, [open, onClose]);

  return (
    <div ref={panelRef} id="menu-movil" role="dialog" aria-modal="true" aria-label="Menú principal" aria-hidden={!open} data-tema="noche" data-abierto={open || undefined} className="menu-movil xl:hidden">
      <div className="flex h-[var(--cabecera)] shrink-0 items-center justify-between">
        <img src={logoSch.url} alt="" width={96} height={96} className="size-12 object-contain" />
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Cerrar menú" className="-mr-2 inline-flex size-11 items-center justify-center"><X aria-hidden="true" className="size-7" /></button>
      </div>
      <nav aria-label="Navegación móvil" className="mt-3 grid gap-x-12 sm:grid-cols-2">
        <ul className="menu-grande">
          {MAIN_NAV.map(({ label, id }) => (
            <li key={id}><AnchorLink id={id} home={home} onClick={onClose}>{label}</AnchorLink></li>
          ))}
        </ul>
        <ul className="mt-7 sm:mt-2">
          {SERVICE_LINKS.map((link) => <li key={link.to}><Link to={link.to} onClick={onClose} className="nav-item"><b>{link.label}</b><span>{link.detail}</span></Link></li>)}
          {TOOL_NAV.map((tool) => <li key={tool.id}><ToolAnchor tool={tool} home={home} onClick={onClose} className="nav-item"><b>{tool.label}</b><span>{tool.detail}</span></ToolAnchor></li>)}
        </ul>
      </nav>
      <div className="mt-auto flex flex-col gap-3 pt-8 sm:flex-row">
        <AnchorLink id="contacto" home={home} onClick={onClose} className="boton boton--solido">Pedir presupuesto gratis <Barras /></AnchorLink>
        <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className="boton boton--linea">{CONTACT.whatsappLabel} <WhatsAppIcon size={20} /></a>
        <Correo className="enlace inline-flex min-h-11 items-center gap-2 text-base" icono="size-4" />
      </div>
    </div>
  );
}

/**
 * Encabezado del sitio, siempre negro. `home={false}` lo adapta a las demás páginas (los anclajes vuelven a la home). `sobre` es la
 * superficie de la escena que tiene debajo al abrir la página (la portada), para que el HTML del servidor ya salga transparente.
 */
export function SiteHeader({ home = true, sobre }: { home?: boolean; sobre?: Tema }) {
  const active = useActiveNav(home);
  const { escena, lista } = useCabecera(sobre ?? null);
  const [menuOpen, setMenuOpen] = useState(false);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => { setMenuOpen(false); burgerRef.current?.focus({ preventScroll: true }); }, []);
  const logo = <img src={logoSch.url} alt="" width={96} height={96} className="size-12 object-contain" />;

  return (
    <>
      <a href="#contenido" className="sr-only z-[70] bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Saltar al contenido</a>
      <header data-tema={escena ?? "noche"} data-sobre={escena ? (lista ? "ahora" : "inicial") : undefined} className="cabecera">
        <nav className="lienzo flex h-[var(--cabecera)] items-center justify-between gap-6" aria-label="Navegación principal">
          {home
            ? <a href="#inicio" className="flex shrink-0 items-center" aria-label="SCH Construcciones, inicio">{logo}</a>
            : <Link to="/" className="flex shrink-0 items-center" aria-label="SCH Construcciones, inicio">{logo}</Link>}
          <div className="hidden items-center gap-[clamp(1.1rem,1.8vw,2.1rem)] xl:flex">
            {MAIN_NAV.map(({ label, id }) => id === "servicios"
              ? <ServicesMenu key={id} home={home} current={active === id} />
              : <AnchorLink key={id} id={id} home={home} current={active === id} className="nav-enlace">{label}</AnchorLink>)}
          </div>
          <div className="flex items-center gap-1 sm:gap-3">
            <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" aria-label="Escribir por WhatsApp" className="hidden size-11 items-center justify-center transition-colors hover:text-acento sm:inline-flex"><WhatsAppIcon size={22} /></a>
            <AnchorLink id="contacto" home={home} className="boton boton--solido boton--chico">Presupuesto gratis</AnchorLink>
            <button ref={burgerRef} type="button" onClick={() => setMenuOpen(true)} aria-expanded={menuOpen} aria-controls="menu-movil" aria-label="Abrir menú" className="-mr-2 inline-flex size-11 items-center justify-center xl:hidden">
              <svg aria-hidden="true" viewBox="0 0 26 18" className="h-[18px] w-[26px]" fill="currentColor"><rect width="26" height="3.5" /><rect x="0" y="7.25" width="19" height="3.5" /><rect x="0" y="14.5" width="12" height="3.5" /></svg>
            </button>
          </div>
        </nav>
      </header>
      <MobileMenu open={menuOpen} onClose={closeMenu} home={home} />
    </>
  );
}
