import { Link } from "@tanstack/react-router";
import { storyOf } from "@/data/projectStories";

/** Pie de la foto de una obra: qué es, de quién y el enlace a su página. */
export function PieDeObra({ slug }: { slug: string }) {
  const obra = storyOf(slug);
  const datos = obra.preSCH
    ? "Obra de la Familia Sánchez anterior a SCH Construcciones"
    : `Obra real de SCH${/^\d/.test(obra.year) ? `, ${obra.year}` : ""}`;
  return (
    <>
      <Link
        to="/proyectos/$slug"
        params={{ slug }}
        className="enlace font-semibold text-foreground"
      >
        {obra.name}
      </Link>
      . {datos}.
    </>
  );
}
