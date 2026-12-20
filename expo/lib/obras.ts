import facts from "./data/obras-facts.json";
import { OBRAS_BASE, type ObraBase } from "./data/obras-base";

type Facts = { subtitle: string; description: string; location?: string; area?: string; data: string[][]; spaces: string[]; note?: string };
export type Obra = ObraBase & Facts;

const FACTS = facts as Record<string, Facts>;

export const OBRAS: Obra[] = OBRAS_BASE.flatMap((base) => {
  const f = FACTS[base.slug];
  return f ? [{ ...base, ...f }] : [];
});

export const findObra = (slug: string | undefined): Obra | undefined => OBRAS.find((o) => o.slug === slug);
