import { useEffect, useState } from "react";
import { whatsappUrl } from "@/lib/contactInquiry";
import { useScrolled } from "@/lib/motion";
import { WhatsAppIcon } from "./socialLinks";

/**
 * Acceso directo a WhatsApp. Aparece al empezar a bajar, para no tapar la portada, y se guarda donde ya hay un contacto a
 * mano (la sección Contacto y el pie). Va pegado al borde, dentro del margen, para no
 * tapar el texto: 56 × 56 px y con el área segura de los celulares con barra de gestos.
 */
export function FloatingWhatsApp() {
  const bajo = useScrolled(480);
  const [cerca, setCerca] = useState(false);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visibles = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) visibles.add(e.target);
          else visibles.delete(e.target);
        setCerca(visibles.size > 0);
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    document.querySelectorAll("#contacto, footer").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const visible = bajo && !cerca;
  return (
    <a
      href={whatsappUrl("Hola SCH, quiero consultar por mi proyecto.")}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Escribir por WhatsApp"
      tabIndex={visible ? undefined : -1}
      aria-hidden={visible ? undefined : true}
      className={`fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-[env(safe-area-inset-right)] z-40 inline-flex size-14 items-center justify-center bg-negro text-laton outline-1 outline-hueso/35 transition-[transform,opacity,background-color,visibility] duration-300 ease-tabla hover:bg-laton hover:text-negro focus-visible:bg-laton focus-visible:text-negro focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none lg:bottom-8 ${visible ? "" : "invisible translate-x-full opacity-0"}`}
    >
      <WhatsAppIcon size={28} />
    </a>
  );
}
