import { Link } from "@tanstack/react-router";
import { useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { MapPin } from "lucide-react";
import { LEGAL_PAGES } from "@/config/legal";
import { PROJECT_TYPES, inquirySchema, inquiryUrl } from "@/lib/contactInquiry";
import { CONTACT } from "@/data/projects";
import { Reveal } from "@/lib/motion";
import { BotonAccion, BotonEnlace } from "@/components/sitio/Boton";
import { Correo } from "@/components/sitio/Correo";
import { conversionEvent } from "./ConversionEvents";
import { SOCIALS, WhatsAppIcon } from "./socialLinks";
import "./contacto.css";

type Campo = "nombre" | "telefono" | "tipo" | "ubicacion" | "descripcion";
type Errores = Partial<Record<Campo, string>>;

/** Cada campo del formulario: la etiqueta arriba, el control y, si hace falta, qué corregir. */
function Fila({ campo, etiqueta, ayuda, error, children }: { campo: string; etiqueta: string; ayuda?: string; error?: string; children: ReactNode }) {
  return (
    <div className="campo" data-error={error ? true : undefined}>
      <label htmlFor={campo}>{etiqueta}{ayuda && <span> {ayuda}</span>}</label>
      {children}
      <p id={`${campo}-error`} className="campo-error">{error}</p>
    </div>
  );
}

export function Contact() {
  const base = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [errores, setErrores] = useState<Errores>({});
  const [enviado, setEnviado] = useState<string | null>(null);

  // El formulario no envía datos a ningún servidor: arma el mensaje y abre WhatsApp para que lo envíe la persona.
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget).entries());
    const result = inquirySchema.safeParse(input);
    if (!result.success) {
      const nuevos: Errores = {};
      for (const issue of result.error.issues) {
        const campo = issue.path[0] as Campo;
        nuevos[campo] ??= campo === "tipo" ? "Elegí el tipo de proyecto." : issue.message;
      }
      setErrores(nuevos);
      setEnviado(null);
      const primero = (["nombre", "telefono", "tipo", "ubicacion", "descripcion"] as const).find((c) => nuevos[c]);
      if (primero) formRef.current?.querySelector<HTMLElement>(`[name="${primero}"]`)?.focus();
      return;
    }
    setErrores({});
    const url = inquiryUrl(result.data);
    const win = window.open(url, "_blank");
    if (win) win.opener = null;
    else window.location.href = url;
    conversionEvent("form_submit", { section: "contacto", item: result.data.tipo });
    setEnviado(url);
  };

  /** Atributos comunes de cada control: el error se borra apenas se corrige. */
  const control = (campo: Campo) => ({
    id: `${base}-${campo}`,
    name: campo,
    "aria-invalid": errores[campo] ? true : undefined,
    "aria-describedby": errores[campo] ? `${base}-${campo}-error` : undefined,
    onChange: () => { if (errores[campo]) setErrores((antes) => ({ ...antes, [campo]: undefined })); },
  }) satisfies ComponentProps<"input"> & { name: Campo };
  const cuantos = Object.values(errores).filter(Boolean).length;

  return (
    <section id="contacto" data-tema="noche" aria-labelledby="contacto-title" className="aire">
      <div className="lienzo grid gap-x-16 gap-y-14 lg:grid-cols-12">
        <Reveal className="flex flex-col lg:col-span-5">
          <h2 id="contacto-title" className="titulo-1">Tu proyecto empieza con una conversación.</h2>
          <address className="mt-10 flex flex-col items-start gap-1 not-italic lg:mt-auto lg:pt-14">
            <BotonEnlace href={CONTACT.whatsapp} hacia={null} aspecto="linea" className="mb-4"><WhatsAppIcon size={22} /> {CONTACT.whatsappLabel}</BotonEnlace>
            <Correo className="enlace inline-flex min-h-11 items-center gap-3" />
            <p className="inline-flex min-h-11 items-center gap-3"><MapPin aria-hidden="true" className="size-5 shrink-0" /> Punta del Diablo, Rocha, Uruguay</p>
            <ul className="-ml-2.5 mt-2 flex gap-1">
              {SOCIALS.slice(0, 3).map(({ Icon, label, href }) => (
                <li key={label}><a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} de SCH Construcciones`} className="inline-flex size-11 items-center justify-center text-muted-foreground transition-colors hover:text-primary"><Icon size={22} /></a></li>
              ))}
            </ul>
          </address>
        </Reveal>

        <Reveal delay={120} className="lg:col-span-7">
          <form ref={formRef} onSubmit={onSubmit} noValidate aria-labelledby="contacto-title" aria-describedby={`${base}-nota`} className="contacto-form">
            <Fila campo={`${base}-nombre`} etiqueta="Nombre" error={errores.nombre}>
              <input {...control("nombre")} type="text" maxLength={100} required autoComplete="name" placeholder="Tu nombre" />
            </Fila>
            <Fila campo={`${base}-telefono`} etiqueta="Teléfono" error={errores.telefono}>
              <input {...control("telefono")} type="tel" maxLength={25} required inputMode="tel" autoComplete="tel" placeholder="Tu teléfono" />
            </Fila>
            <Fila campo={`${base}-tipo`} etiqueta="Tipo de proyecto" error={errores.tipo}>
              <select {...(control("tipo") as unknown as ComponentProps<"select">)} required defaultValue="">
                <option value="" disabled>Seleccioná tu proyecto</option>
                {PROJECT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </Fila>
            <Fila campo={`${base}-ubicacion`} etiqueta="Ubicación de la obra" error={errores.ubicacion}>
              <input {...control("ubicacion")} type="text" maxLength={150} required placeholder="Localidad o zona" />
            </Fila>
            <div className="sm:col-span-2">
              <Fila campo={`${base}-descripcion`} etiqueta="Descripción" ayuda="(opcional)" error={errores.descripcion}>
                <textarea {...(control("descripcion") as unknown as ComponentProps<"textarea">)} rows={4} maxLength={1000} placeholder="Contanos qué querés construir" />
              </Fila>
            </div>
            <div className="flex flex-col items-start gap-6 pt-3 sm:col-span-2 xl:flex-row xl:items-center">
              <BotonAccion type="submit" className="w-full shrink-0 sm:w-auto">Enviar por WhatsApp</BotonAccion>
              <p id={`${base}-nota`} className="rotulo max-w-[52ch] text-muted-foreground">
                Tu consulta es sin costo. Coordinamos cada etapa según tu proyecto. Al enviarla aceptás nuestra{" "}
                <Link to={LEGAL_PAGES.privacidad.path} className="enlace text-foreground">política de privacidad</Link>.
              </p>
            </div>
            <p role="alert" className="font-semibold text-destructive sm:col-span-2 empty:hidden">
              {cuantos > 0 ? (cuantos === 1 ? "Falta corregir un campo para enviar la consulta." : `Falta corregir ${cuantos} campos para enviar la consulta.`) : ""}
            </p>
            <p role="status" className="font-semibold text-primary sm:col-span-2 empty:hidden">
              {enviado && <>Se abrió WhatsApp con tu mensaje. Si no se abrió, <a href={enviado} target="_blank" rel="noopener noreferrer" className="enlace">tocá acá</a> o escribinos al {CONTACT.whatsappLabel}.</>}
            </p>
          </form>
        </Reveal>
      </div>
    </section>
  );
}
