import type { Point } from "@/config/geometry";
import { CUESTA, apoyo, cabe, type MundoPaseo } from "./paseo";
import { CUERPO } from "./solidos";

/**
 * Por dónde ir caminando hasta un lugar: derecho si se puede y, si no, rodeando paredes, muebles y árboles, y subiendo por los
 * escalones. Es lo que hace que tocar el piso de otra habitación alcance para llegar. Funciones puras, sin three.js.
 */
export type Pie = { x: number; z: number; y: number };

/** Separación al revisar un tramo derecho (m). */
const PASO_RECTO = 0.09;
/** Cuántos tramos entran en lo que mide un paso: en esa distancia se mira si el terreno sube demasiado. */
const TRAMOS_POR_PASO = Math.ceil(CUESTA.adelante / PASO_RECTO);
/** Camina derecho de `a` a `b`: devuelve a qué altura llega, o `null` si algo lo frena o si hay un desnivel que no se camina. */
export function derecho(a: Pie, b: Point, mundo: MundoPaseo, holgura = 0.004): number | null {
  const l = Math.hypot(b.x - a.x, b.z - a.z),
    n = Math.max(1, Math.ceil(l / PASO_RECTO));
  // alturas de los últimos tramos: el terreno puede subir de a poco, pero no de golpe
  const antes: number[] = [];
  let y = a.y;
  for (let i = 1; i <= n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n,
      z = a.z + ((b.z - a.z) * i) / n;
    if (!cabe(x, z, y, mundo, holgura)) return null;
    const { y: p, sobre } = apoyo(x, z, y, mundo);
    if (p < y - CUERPO.sube - 0.05 || p < (mundo.vado ?? -Infinity)) return null;
    antes.push(y);
    if (!sobre && p > (antes[antes.length - TRAMOS_POR_PASO] ?? a.y) + CUESTA.alza) return null;
    if (p !== y && !cabe(x, z, p, mundo, holgura)) return null;
    y = p;
  }
  return y;
}

type Nodo = Pie & {
  i: number;
  j: number;
  costo: number;
  nota: number;
  de: Nodo | null;
  listo: boolean;
};
/** Cola de prioridad: siempre sale el de menor nota. */
class Cola {
  private v: Nodo[] = [];
  get largo() {
    return this.v.length;
  }
  poner(n: Nodo) {
    const v = this.v;
    let k = v.push(n) - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (v[p]!.nota <= n.nota) break;
      v[k] = v[p]!;
      k = p;
    }
    v[k] = n;
  }
  sacar(): Nodo {
    const v = this.v,
      primero = v[0]!,
      ultimo = v.pop()!;
    if (!v.length) return primero;
    let k = 0;
    for (;;) {
      let h = 2 * k + 1;
      if (h >= v.length) break;
      if (h + 1 < v.length && v[h + 1]!.nota < v[h]!.nota) h++;
      if (v[h]!.nota >= ultimo.nota) break;
      v[k] = v[h]!;
      k = h;
    }
    v[k] = ultimo;
    return primero;
  }
}

/** Cuánto pesa lo que falta para llegar frente a lo ya andado: más de 1 encuentra antes, con un camino apenas más largo. */
const APURO = 1.3;
/** Límite de lugares que se prueban: alcanza para cruzar una casa entera sin que se note la cuenta. */
const LUGARES = 6000;
/**
 * Puntos por los que pasar para ir de `desde` a `hasta`. `yHasta`: a qué altura está el lugar pedido (para no confundir la planta
 * de arriba con la de abajo). Si no hay cómo llegar, lleva hasta lo más cerca que se pueda; `null` si no vale la pena moverse.
 */
export function camino(
  desde: Pie,
  hasta: Point,
  yHasta: number,
  mundo: MundoPaseo,
  lugares = LUGARES,
): Point[] | null {
  const recto = Math.hypot(hasta.x - desde.x, hasta.z - desde.z);
  if (recto < 0.08) return null;
  const y = derecho(desde, hasta, mundo);
  if (y !== null && Math.abs(y - yHasta) < 0.6) return [hasta];
  // Cerca de la casa hace falta una grilla fina, para pasar por las puertas; en campo abierto se avanza de a tres lugares.
  const paso = 0.15,
    vistos = new Map<string, Nodo>(),
    cola = new Cola(),
    falta = (p: Pie) => Math.hypot(p.x - hasta.x, p.z - hasta.z) + Math.abs(p.y - yHasta) * 1.6,
    clave = (i: number, j: number, h: number) => `${i}:${j}:${Math.round(h / 0.4)}`,
    primero: Nodo = { ...desde, i: 0, j: 0, costo: 0, nota: falta(desde), de: null, listo: false };
  // Se entra a cada lugar desde varios lados: con saber una vez si se puede estar ahí, alcanza.
  const sabidos = new Map<string, number | null>(),
    pisar = (i: number, j: number, h: number): number | null => {
      const k = `${i}:${j}:${Math.round(h * 20)}`,
        ya = sabidos.get(k);
      if (ya !== undefined) return ya;
      const x = desde.x + i * paso,
        z = desde.z + j * paso;
      let a: number | null = null;
      if (cabe(x, z, h, mundo, 0.004)) {
        const p = apoyo(x, z, h, mundo).y;
        if (
          p >= h - CUERPO.sube - 0.05 &&
          p >= (mundo.vado ?? -Infinity) &&
          (p === h || cabe(x, z, p, mundo, 0.004))
        )
          a = p;
      }
      sabidos.set(k, a);
      return a;
    };
  vistos.set(clave(0, 0, desde.y), primero);
  cola.poner(primero);
  let mejor = primero,
    probados = 0;
  while (cola.largo && probados < lugares) {
    const n = cola.sacar();
    if (n.listo) continue;
    n.listo = true;
    probados++;
    if (falta(n) < falta(mejor)) mejor = n;
    if (falta(n) < paso * 0.75) break;
    const salto = n.i % 3 === 0 && n.j % 3 === 0 && !mundo.solidos(n.x, n.z).length ? 3 : 1;
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      const di = a * salto,
        dj = b * salto,
        i = n.i + di,
        j = n.j + dj,
        llega = pisar(i, j, n.y);
      if (llega === null) continue;
      // lo que tiene cuerpo ya se subió de a un escalón; el terreno, con la pendiente que se camina
      const tramo = Math.hypot(di, dj) * paso;
      if (
        llega - n.y > Math.max(CUERPO.sube, (tramo / CUESTA.adelante) * CUESTA.alza) + 1e-3 &&
        llega <= mundo.suelo(desde.x + i * paso, desde.z + j * paso) + 1e-6
      )
        continue;
      const k = clave(i, j, llega),
        costo = n.costo + tramo + Math.abs(llega - n.y) * 0.8,
        ya = vistos.get(k);
      if (ya && ya.costo <= costo + 1e-9) continue;
      const nuevo: Nodo = {
        x: desde.x + i * paso,
        z: desde.z + j * paso,
        y: llega,
        i,
        j,
        costo,
        nota: 0,
        de: n,
        listo: false,
      };
      nuevo.nota = costo + falta(nuevo) * APURO;
      vistos.set(k, nuevo);
      cola.poner(nuevo);
    }
  }
  const puntos: Pie[] = [];
  for (let n: Nodo | null = mejor; n; n = n.de) puntos.unshift({ x: n.x, z: n.z, y: n.y });
  if (puntos.length < 2 || falta(primero) - falta(mejor) < 0.15) return null;
  const ultimo = puntos[puntos.length - 1]!;
  if (derecho(ultimo, hasta, mundo) !== null && Math.abs(ultimo.y - yHasta) < 0.6)
    puntos.push({ ...hasta, y: yHasta });
  return estirar(puntos, mundo);
}

/** Saca los puntos que sobran: de cada uno se va derecho hasta el más lejano que se alcance. */
function estirar(puntos: Pie[], mundo: MundoPaseo): Point[] {
  const out: Point[] = [];
  let k = 0;
  while (k < puntos.length - 1) {
    const a = puntos[k]!;
    let s = k + 1;
    for (let t = Math.min(puntos.length - 1, k + 60); t > k + 1; t--) {
      const b = puntos[t]!,
        y = derecho(a, b, mundo, 0);
      if (y !== null && Math.abs(y - b.y) < 0.12) {
        s = t;
        break;
      }
    }
    out.push({ x: puntos[s]!.x, z: puntos[s]!.z });
    k = s;
  }
  return out;
}
