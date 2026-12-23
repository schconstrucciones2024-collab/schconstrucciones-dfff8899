import { PROJECTS, type Project } from './projects';
import { PROJECT_FACTS, type ProjectFacts } from './projectFacts';

/**
 * Orden de las obras: slug de la URL, nombre del portfolio (src/data/projects.ts), proporción de la foto sin texto
 * (public/images/obras/, ver tools/obras/recortes.py) y punto de la casa que se ve cuando la foto se muestra como una tabla
 * angosta (en % del ancho y del alto).
 */
const DETAILS = [
  ['barbacoa', 'Barbacoa · Punta del Diablo', [1600, 1645], [70, 40]],
  ['laslu', 'Laslu', [1600, 1848], [52, 55]],
  ['ampliacion-en-proceso', 'Ampliación en proceso', [1600, 1917], [66, 45]],
  ['mi-sueno', 'Mi Sueño', [1600, 1435], [52, 60]],
  ['lo-de-cata', 'Lo de Cata', [1600, 1848], [40, 58]],
  ['proyecto-2021', 'Cabaña en el bosque', [1600, 1520], [66, 40]],
  ['ampliacion', 'Ampliación', [1600, 1749], [72, 58]],
  ['transformacion-contenedor', 'Transformación de contenedor', [1600, 1560], [20, 75]],
  ['la-diosa', 'La Diosa', [1600, 1749], [22, 58]],
  ['pequenas-diablitas', 'Pequeñas Diablitas', [1600, 1129], [30, 40]],
  ['le-sirenuse', 'Le Sirenuse', [1600, 1530], [52, 70]],
  ['complejo-alvear', 'Complejo Alvear', [1600, 1888], [86, 80]],
] as const;

export type ProjectStory = Project & Omit<ProjectFacts, 'description'> & {
  slug: string;
  description: string;
  /** Foto real de la obra, sin el texto del afiche. La versión de 800 px sale de `responsive()`. */
  photo: string;
  /** Ancho y alto de `photo`. */
  size: readonly [number, number];
  /** Punto que se mantiene a la vista cuando la foto se recorta (en %). */
  focus: readonly [number, number];
};

export const PROJECT_STORIES: ProjectStory[] = DETAILS.flatMap(([slug, name, size, focus]) => {
  const project = PROJECTS.find(p => p.name === name);
  const facts = PROJECT_FACTS[slug];
  if (!project || !facts) return [];
  return [{ ...project, ...facts, slug, photo: `/images/obras/${slug}.webp`, size, focus }];
});
export const storyOf = (slug: string) => PROJECT_STORIES.find(p => p.slug === slug)!;
export const projectPaths = () => PROJECT_STORIES.map(p => ({ path: `/proyectos/${p.slug}` }));
/** La foto de una obra, lista para mostrarla en otra página. */
export function fotoDeObra(slug: string) {
  const obra = storyOf(slug);
  return { src: obra.photo, alt: obra.alt, ancho: obra.size[0], alto: obra.size[1], foco: `${obra.focus[0]}% ${obra.focus[1]}%` };
}
