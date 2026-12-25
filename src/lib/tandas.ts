/**
 * Tareas largas (relieves, repartos de plantas, mallas) escritas como generadores: cada `yield` es un lugar donde se puede cortar. En
 * el visor se corren en tandas cortas, para que siga respondiendo (`enTandas`, en `landscape/libre.ts`); en los tests, de una vez.
 */
export type Tarea<T> = Generator<void, T>;

/** Corre la tarea entera sin cortar. */
export function deUna<T>(tarea: Tarea<T>): T {
  for (;;) {
    const r = tarea.next();
    if (r.done) return r.value;
  }
}
