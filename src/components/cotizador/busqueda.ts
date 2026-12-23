import { AREA_MAX, AREA_MIN, SYSTEMS, type CategoryId, type SystemId } from "@/lib/cotizador";

/** Lo que se eligió en la home, para seguir desde ahí en `/cotizar`. */
export type Busqueda = { sistema?: SystemId; terminacion?: CategoryId; m2?: number };

/** Lee la dirección (`/cotizar?sistema=woodframe&terminacion=moderna&m2=72`). Un valor que no existe se ignora. */
export function leeBusqueda(search: Record<string, unknown>): Busqueda {
  const sistema =
    search.sistema === "woodframe" || search.sistema === "tradicional" ? search.sistema : undefined;
  const terminacion =
    sistema && SYSTEMS[sistema].categories.find((c) => c.id === search.terminacion)?.id;
  const m2 = Number(search.m2);
  return {
    ...(sistema ? { sistema } : {}),
    ...(terminacion ? { terminacion } : {}),
    ...(Number.isInteger(m2) && m2 >= AREA_MIN && m2 <= AREA_MAX ? { m2 } : {}),
  };
}
