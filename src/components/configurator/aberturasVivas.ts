import { create } from "zustand";
import {
  cerrada,
  dejaLugar,
  empujar,
  enCurso,
  hojas,
  mover,
  pedir,
  type Abertura,
  type Movimiento,
} from "@/lib/aberturas";
import type { Solido } from "@/lib/solidos";

/**
 * Puertas y ventanas en uso durante el paseo. Cambian en cada cuadro, así que no pasan por React: el dibujo de cada abertura y
 * los choques leen de acá dónde está cada hoja. El store lleva solo lo que cambia de a ratos: cuáles se están usando (se dibujan
 * con las hojas sueltas) y cuál se tiene adelante.
 */
type EnUso = {
  movidas: Readonly<Record<string, true>>;
  adelante: { id: string; nombre: string; abierta: boolean } | null;
};
export const useAberturas = create<EnUso>()(() => ({ movidas: {}, adelante: null }));

type Cuerpo = { x: number; z: number; y: number };
const estado = new Map<string, Movimiento>();
let lista: readonly Abertura[] = [],
  porId = new Map<string, Abertura>(),
  // Dónde está parado quien camina: una hoja no lo atraviesa.
  cuerpo: Cuerpo | null = null,
  // Hojas de toda la casa donde están ahora; se rehacen solo las que se movieron.
  dondeEstan = new Map<string, { a: number; solidos: Solido[] }>(),
  juntas: Solido[] | null = null;

const marcarUso = (id: string, si: boolean) => {
  const { movidas } = useAberturas.getState();
  if (!!movidas[id] === si) return;
  const { [id]: _, ...resto } = movidas;
  useAberturas.setState({ movidas: si ? { ...resto, [id]: true } : resto });
};

/** Las aberturas de la casa que se recorre. Las que ya estaban abiertas siguen como estaban. */
export function ponerAberturas(nuevas: readonly Abertura[]): void {
  lista = nuevas;
  porId = new Map(nuevas.map((a) => [a.id, a]));
  dondeEstan = new Map();
  juntas = null;
  for (const id of [...estado.keys()])
    if (!porId.has(id)) {
      estado.delete(id);
      marcarUso(id, false);
    }
}
export const aberturas = () => lista;
export const aberturaPorId = (id: string) => porId.get(id) ?? null;
/** Cuánto está abierta (0 a 1). */
export const apertura = (id: string) => estado.get(id)?.a ?? 0;
/** Lo que hace falta para dibujarla: dónde está su hoja y cómo se mueve. `null` si nadie la tocó. */
export function enUso(id: string): { ab: Abertura; m: Movimiento } | null {
  const ab = porId.get(id),
    m = estado.get(id);
  return ab && m ? { ab, m } : null;
}
export const estaAbierta = (id: string) => estado.get(id)?.abrir ?? false;

export function abrirOCerrar(id: string, abrir: boolean, deGolpe = false): void {
  const ab = porId.get(id);
  if (!ab) return;
  let m = estado.get(id);
  if (!m) {
    if (!abrir) return;
    estado.set(id, (m = cerrada()));
  }
  marcarUso(id, true);
  pedir(m, ab, abrir);
  if (deGolpe) {
    m.a = abrir ? 1 : 0;
    m.dura = m.t = m.manija = 0;
    juntas = null;
  }
  const { adelante } = useAberturas.getState();
  if (adelante?.id === id) useAberturas.setState({ adelante: { ...adelante, abierta: abrir } });
}
/** Al terminar el paseo la casa vuelve a quedar como en el diseño. */
export function cerrarTodo(deGolpe = false): void {
  cuerpo = null;
  useAberturas.setState({ adelante: null });
  for (const [id, m] of estado) if (m.abrir || m.a > 0) abrirOCerrar(id, false, deGolpe);
}

/** Dónde quedó quien camina en este cuadro. */
export const ponerCuerpo = (p: Cuerpo) => {
  cuerpo = p;
};
/** El cuerpo que avanza hacia (x, z) corre las hojas destrabadas que tiene delante. */
export function empujarHojas(x: number, z: number, y: number): boolean {
  let movio = false;
  for (const [id, m] of estado) {
    const ab = porId.get(id);
    if (!ab || !empujar(m, ab, x, z, y)) continue;
    movio = true;
    juntas = null;
  }
  return movio;
}

/** Avanza todas las que se están moviendo. Devuelve si hace falta otro cuadro. */
export function avanzarAberturas(dt: number): boolean {
  let sigue = false;
  for (const [id, m] of estado) {
    const ab = porId.get(id);
    if (!ab) continue;
    if (enCurso(m)) {
      const c = cuerpo,
        // Si ya estaba tocando a la persona (apareció encima), igual se puede mover: si no, quedaría trabada para siempre.
        toca = c !== null && !dejaLugar(ab, m.a, c.x, c.z, c.y);
      if (mover(m, ab, dt, (a) => c === null || toca || dejaLugar(ab, a, c.x, c.z, c.y)))
        sigue = true;
      juntas = null;
    } else if (m.a < 1e-4) {
      estado.delete(id);
      marcarUso(id, false);
      juntas = null;
    }
  }
  return sigue;
}

/** Todas las hojas de la casa como cuerpos, en el lugar en que están ahora. */
export function hojasAhora(): readonly Solido[] {
  if (juntas) return juntas;
  juntas = lista.flatMap((ab) => {
    const a = apertura(ab.id);
    let v = dondeEstan.get(ab.id);
    if (!v || v.a !== a) dondeEstan.set(ab.id, (v = { a, solidos: hojas(ab, a) }));
    return v.solidos;
  });
  return juntas;
}
