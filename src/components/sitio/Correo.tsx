import { Mail } from "lucide-react";
import { CONTACT } from "@/data/projects";

/** El correo de SCH. Si no entra en un renglón se corta antes de la arroba, no en medio del nombre. */
export function Correo({
  className = "",
  icono = "size-5",
}: {
  className?: string;
  icono?: string;
}) {
  const [usuario, dominio] = CONTACT.email.split("@");
  return (
    <a href={`mailto:${CONTACT.email}`} className={className}>
      <Mail aria-hidden="true" className={`shrink-0 ${icono}`} />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {usuario}
        <wbr />@{dominio}
      </span>
    </a>
  );
}
