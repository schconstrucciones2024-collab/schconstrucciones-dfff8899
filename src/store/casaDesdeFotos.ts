/**
 * De lo que se vio en las fotos a un diseño del configurador. Es una función pura: con el mismo análisis y los mismos datos da
 * siempre la misma casa, así que ajustar algo es volver a llamarla.
 *
 * Nada pasa sin control: las medidas se llevan a los límites del diseñador, cada abertura se valida contra su muro y el resultado
 * tiene que poder guardarse y volver a abrirse. Lo que no entra o no existe en el catálogo queda escrito en el informe, junto con
 * qué se vio, qué aportó la persona y qué se supuso.
 */
import {
  bounds,
  distance,
  exteriorSegments,
  inside,
  polygonArea,
  signedArea,
  type Point,
  type Segment,
} from "@/config/geometry";
import { normalizeDeck } from "@/config/deck";
import {
  FACHADAS,
  NOMBRE_TECHO,
  NOMBRE_VISTA,
  esFachada,
  type AberturaVista,
  type AnalisisCasa,
  type Confianza,
  type DatosCasa,
  type Fachada,
  type Vista,
} from "@/config/fotosCasa";
import { OPENINGS_CATALOG, type OpeningType } from "@/config/openingsCatalog";
import { DEFAULT_EXTERIOR_COLOR, normalizeHex } from "@/config/paint";
import { FINISH_NAMES, ROOF_NAMES } from "@/config/pricing";
import { coherentSystem, systemOf } from "@/config/systems";
import { capital, medida } from "@/lib/texto";
import {
  decodeDesign,
  encodeDesign,
  entranceStair,
  placedRooms,
  stairConflict,
  suggestedLayout,
  suggestedOpenings,
  validateOpening,
  type HouseConfig,
  type Opening,
  type WallId,
} from "./useConfigurator";

/**
 * De dónde sale cada dato del modelo. Una medida nunca es "visto": las fotos no la dicen, así que es "estimado" (deducida de lo que se
 * ve) o "aportado" (la dio la persona).
 */
export type Origen = "aportado" | "visto" | "estimado" | "supuesto";
export type Renglon = {
  campo: string;
  valor: string;
  origen: Origen;
  confianza?: Confianza;
  nota?: string;
};
export type InformeCasa = {
  /** `false`: aproximación hecha solo con los datos escritos, sin mirar las fotos. */
  conFotos: boolean;
  resumen: string;
  renglones: Renglon[];
  /** Cambios que hubo que hacer para que la casa entre en el diseñador. */
  ajustes: string[];
  /** Partes que no aparecen en las fotos y quedaron supuestas. */
  supuesto: string[];
  /** Otros elementos vistos que el diseñador no dibuja. */
  sinModelar: string[];
  /** Fotos y medidas que mejorarían el modelo. */
  sugerencias: string[];
};
export type OpcionesCasa = {
  /** Pintar el exterior del color visto (suma el extra Pintura). */
  color: boolean;
  /** Agregar el deck visto (suma el extra Deck). */
  deck: boolean;
};
export type CasaArmada = { config: HouseConfig; informe: InformeCasa };

/** Lo que se usa cuando no hay análisis: todo es supuesto salvo lo que escriba la persona. */
export function analisisSinFotos(datos: DatosCasa): AnalisisCasa {
  const baja = "baja" as const,
    porPlanta = (datos.superficie ?? 48) / (datos.plantas ?? 1),
    fondo = Math.sqrt(porPlanta / 1.3);
  return {
    esCasa: true,
    resumen: "",
    fotos: [],
    huella: {
      forma: "rectangular",
      esquinaVacia: "ninguna",
      vacioAncho: 0,
      vacioFondo: 0,
      confianza: baja,
    },
    ancho: { metros: fondo * 1.3, confianza: baja, base: "" },
    fondo: { metros: fondo, confianza: baja, base: "" },
    plantas: { cantidad: 1, confianza: baja },
    techo: {
      tipo: "dos",
      cumbrera: "paralela",
      ladoAlto: "frente",
      pendiente: 20,
      alero: 0.3,
      confianza: baja,
    },
    exterior: { material: "siding", color: "", confianza: baja },
    base: { tipo: "no-se-ve", altura: 0, confianza: baja },
    aberturas: [],
    interior: { dormitorios: 0, banos: 0, confianza: baja },
    deck: { hay: false, techado: false, profundidad: 0 },
    otros: [],
    noSeVe: [],
    sugerencias: [],
  };
}

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const a5cm = (v: number) => Number((Math.round(v * 20) / 20).toFixed(2));
const LADO_MIN = 3,
  LADO_MAX = 40,
  /** Lado mínimo de cada tramo del contorno en una casa en L (m). */
  TRAMO_MIN = 1.5;

/** Contorno rectangular o en L, con el borde 2 mirando al frente (ahí va el acceso, ver `layoutProposals.ts`). */
export function contornoDe(
  ancho: number,
  fondo: number,
  huella?: { esquina: AnalisisCasa["huella"]["esquinaVacia"]; w: number; d: number },
): Point[] {
  const W = ancho,
    D = fondo,
    w = huella?.w ?? 0,
    d = huella?.d ?? 0;
  const formas: Record<string, [number, number][]> = {
    ninguna: [
      [0, 0],
      [W, 0],
      [W, D],
      [0, D],
    ],
    "frente-derecha": [
      [0, 0],
      [W, 0],
      [W, D - d],
      [W - w, D - d],
      [W - w, D],
      [0, D],
    ],
    "frente-izquierda": [
      [0, 0],
      [W, 0],
      [W, D],
      [w, D],
      [w, D - d],
      [0, D - d],
    ],
    "fondo-derecha": [
      [W - w, d],
      [W, d],
      [W, D],
      [0, D],
      [0, 0],
      [W - w, 0],
    ],
    "fondo-izquierda": [
      [w, 0],
      [W, 0],
      [W, D],
      [0, D],
      [0, d],
      [w, d],
    ],
  };
  return (formas[huella?.esquina ?? "ninguna"] ?? formas.ninguna!).map(([x, z]) => ({
    x: Number((x - W / 2).toFixed(4)),
    z: Number((z - D / 2).toFixed(4)),
  }));
}

/** Hacia dónde mira un muro exterior. */
export function fachadaDe(muro: Segment, contorno: Point[]): Fachada {
  const s = signedArea(contorno) > 0 ? 1 : -1,
    x = s * (muro.b.z - muro.a.z),
    z = -s * (muro.b.x - muro.a.x);
  if (Math.abs(z) >= Math.abs(x)) return z > 0 ? "frente" : "fondo";
  return x > 0 ? "derecha" : "izquierda";
}

/** Punto del plano que corresponde a `posicion` (0 a 1, de izquierda a derecha, mirando la fachada desde afuera). */
function puntoEnFachada(
  fachada: Fachada,
  posicion: number,
  contorno: Point[],
): { eje: "x" | "z"; valor: number } {
  const b = bounds(contorno);
  switch (fachada) {
    case "frente":
      return { eje: "x", valor: b.minX + posicion * b.width };
    case "fondo":
      return { eje: "x", valor: b.maxX - posicion * b.width };
    case "derecha":
      return { eje: "z", valor: b.maxZ - posicion * b.depth };
    case "izquierda":
      return { eje: "z", valor: b.minZ + posicion * b.depth };
  }
}

/** El tipo del catálogo que más se parece a la abertura vista. */
export function tipoDeCatalogo(a: Pick<AberturaVista, "tipo" | "ancho" | "alto">): OpeningType {
  if (a.tipo === "puerta") return a.ancho >= 1.7 ? "ventanal" : "entrada";
  if (a.tipo === "ventanal") return "ventanal";
  if (a.tipo === "ventana-apaisada" || (a.alto <= 0.6 && a.ancho >= a.alto * 1.8))
    return "ventanaCocina";
  return a.ancho >= 1.2 ? "ventanaGrande" : "ventana";
}

/** Coloca una abertura lo más cerca posible de donde se vio; `null` si no hay lugar a menos de 1 m. */
function colocar(c: HouseConfig, a: AberturaVista, tipo: OpeningType, id: string): Opening | null {
  const { eje, valor } = puntoEnFachada(a.fachada, a.posicion, c.contour);
  const muros = exteriorSegments(c.contour)
    .filter((m) => fachadaDe(m, c.contour) === a.fachada)
    .map((muro) => {
      const largo = distance(muro.a, muro.b),
        t = (valor - muro.a[eje]) / (muro.b[eje] - muro.a[eje]);
      return { muro, largo, offset: t * largo - largo / 2 };
    })
    .sort((p, q) => Math.abs(p.offset) - p.largo / 2 - (Math.abs(q.offset) - q.largo / 2));
  for (const { muro, largo, offset } of muros) {
    const tope = largo / 2 - 0.25 - OPENINGS_CATALOG[tipo].width / 2;
    if (tope < 0) continue;
    const ideal = limitar(offset, -tope, tope);
    if (Math.abs(ideal - offset) > 1) continue;
    for (let paso = 0; paso <= 10; paso++)
      for (const signo of paso ? [1, -1] : [1]) {
        const o: Opening = {
          id,
          type: tipo,
          wall: muro.id as WallId,
          floor: a.planta,
          offset: Number(limitar(ideal + signo * paso * 0.1, -tope, tope).toFixed(2)),
          manual: true,
        };
        if (!validateOpening(c, o)) return o;
      }
  }
  return null;
}

/** Corre la mesada de cocina a un tramo del frente que no tenga una puerta; si no hay, la quita. */
function acomodarCocina(c: HouseConfig): { config: HouseConfig; quitada: boolean } {
  const cocina = c.counters.find((v) => v.kind === "cocina" && v.floor === 0);
  if (!cocina) return { config: c, quitada: false };
  const frentes = exteriorSegments(c.contour).filter((m) => fachadaDe(m, c.contour) === "frente");
  const puertas = c.openings
    .filter((o) => o.floor === 0 && OPENINGS_CATALOG[o.type].door)
    .flatMap((o) => {
      const m = frentes.find((f) => f.id === o.wall);
      if (!m) return [];
      const largo = distance(m.a, m.b),
        k = (o.offset + largo / 2) / largo;
      return [
        { muro: m.id, x: m.a.x + (m.b.x - m.a.x) * k, medio: OPENINGS_CATALOG[o.type].width / 2 },
      ];
    });
  const lugares: { x: number; z: number; length: number; lejos: number }[] = [];
  for (const length of [cocina.length, 1.6, 1.2].filter((l) => l <= cocina.length))
    if (!lugares.length)
      for (const m of frentes) {
        const desde = Math.min(m.a.x, m.b.x) + 0.3 + length / 2,
          hasta = Math.max(m.a.x, m.b.x) - 0.3 - length / 2;
        for (let x = desde; x <= hasta + 1e-6; x += 0.1) {
          const z = m.a.z - 0.55,
            libre =
              !puertas.some(
                (p) => p.muro === m.id && Math.abs(p.x - x) < p.medio + length / 2 + 0.1,
              ) &&
              [-1, 1].every((s) =>
                inside({ x: x + (s * length) / 2, z: z - 0.3 }, c.contour, false),
              ) &&
              !(c.walls[0] ?? []).some(
                (w) =>
                  Math.min(w.a.x, w.b.x) < x + length / 2 &&
                  Math.max(w.a.x, w.b.x) > x - length / 2 &&
                  Math.min(w.a.z, w.b.z) < z + 0.35 &&
                  Math.max(w.a.z, w.b.z) > z - 0.35,
              );
          if (libre)
            lugares.push({ x: Number(x.toFixed(2)), z, length, lejos: Math.abs(x - cocina.x) });
        }
      }
  const interiores = c.stairs.filter((s) => !s.exterior);
  for (const { x, z, length } of lugares.sort((p, q) => p.lejos - q.lejos)) {
    const config = {
      ...c,
      counters: c.counters.map((v) => (v === cocina ? { ...v, x, z, length } : v)),
    };
    if (!interiores.some((s) => stairConflict(config, s))) return { config, quitada: false };
  }
  return { config: { ...c, counters: c.counters.filter((v) => v !== cocina) }, quitada: true };
}

/**
 * La distribución sugerida depende solo de la planta y del programa. Buscar lugar para la escalera es lo más lento de armar una casa,
 * así que se recuerda la última: mover una ventana o cambiar el techo no la vuelve a calcular.
 */
let ultima: {
  clave: string;
  plano: Pick<HouseConfig, "walls" | "counters" | "fixtures" | "stairs" | "openings">;
} | null = null;
function distribuir(c: HouseConfig): HouseConfig {
  const clave = JSON.stringify([c.contour, c.floors, c.bedrooms, c.bathrooms]);
  if (ultima?.clave !== clave) {
    const { walls, counters, fixtures, stairs, openings } = suggestedLayout(c);
    ultima = { clave, plano: { walls, counters, fixtures, stairs, openings } };
  }
  return { ...c, ...ultima.plano };
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const metros = (v: number) => `${medida(v)} m`;

/**
 * Arma la casa. `actual` aporta lo que no depende de las fotos (zona de logística, posición en el lote); `vistas` son las etiquetas
 * de las fotos que subió la persona.
 */
export function armarCasa(
  actual: HouseConfig,
  analisis: AnalisisCasa | null,
  datos: DatosCasa,
  vistas: readonly Vista[],
  opciones: OpcionesCasa = { color: true, deck: true },
): CasaArmada {
  const conFotos = analisis !== null,
    a = analisis ?? analisisSinFotos(datos),
    renglones: Renglon[] = [],
    ajustes: string[] = [],
    supuesto: string[] = [];
  const anotar = (
    campo: string,
    valor: string,
    aportado: boolean,
    confianza: Confianza,
    nota?: string,
    deFotos: Origen = "visto",
  ) =>
    renglones.push({
      campo,
      valor,
      // Lo que el modelo dedujo con poca seguridad no se presenta como visto.
      origen: aportado ? "aportado" : conFotos && confianza !== "baja" ? deFotos : "supuesto",
      ...(aportado || !conFotos ? {} : { confianza }),
      ...(nota ? { nota } : {}),
    });
  /** Una medida: si la dio la persona pero no entró tal cual en el diseñador, lo dice. */
  const anotarMedida = (
    campo: string,
    valor: number,
    unidad: string,
    dada: number | undefined,
    confianza: Confianza,
    nota?: string,
  ) =>
    anotar(
      campo,
      `${medida(valor)} ${unidad}`,
      dada !== undefined,
      confianza,
      dada === undefined
        ? nota
        : Math.abs(valor - dada) > Math.max(0.06, dada * 0.02)
          ? `Escribiste ${medida(dada)} ${unidad}: no coincide con las otras medidas o con los límites del diseñador`
          : undefined,
      "estimado",
    );

  /* ---------- Plantas y medidas ---------- */
  let plantas = limitar(Math.round(datos.plantas ?? a.plantas.cantidad), 1, 3);
  if (!datos.plantas && a.plantas.cantidad > 3)
    ajustes.push("El diseñador llega a 3 plantas: las demás no se modelan.");
  let ancho = datos.ancho ?? a.ancho.metros,
    fondo = datos.fondo ?? a.fondo.metros;
  // Una sola medida conocida corrige la escala de la otra.
  if (datos.ancho && !datos.fondo) fondo = a.fondo.metros * (datos.ancho / a.ancho.metros);
  if (datos.fondo && !datos.ancho) ancho = a.ancho.metros * (datos.fondo / a.fondo.metros);
  const enL = a.huella.forma === "L" && a.huella.esquinaVacia !== "ninguna",
    vacio = enL
      ? {
          w: limitar(a.huella.vacioAncho || 0.5, 0.2, 0.75),
          d: limitar(a.huella.vacioFondo || 0.5, 0.2, 0.75),
        }
      : { w: 0, d: 0 },
    lleno = 1 - vacio.w * vacio.d;
  if (datos.superficie) {
    const porPlanta = datos.superficie / plantas / lleno;
    if (datos.ancho && !datos.fondo) fondo = porPlanta / datos.ancho;
    else if (datos.fondo && !datos.ancho) ancho = porPlanta / datos.fondo;
    else if (!datos.ancho) {
      const k = Math.sqrt(porPlanta / (ancho * fondo));
      ancho *= k;
      fondo *= k;
    }
  }
  const pedido = { ancho, fondo };
  ancho = limitar(ancho, LADO_MIN, LADO_MAX);
  fondo = limitar(fondo, LADO_MIN, LADO_MAX);
  if (plantas > 1 && ancho * fondo * lleno < 20) {
    if (datos.ancho && datos.fondo) {
      plantas = 1;
      ajustes.push(
        "Con esas medidas cada planta tendría menos de 20 m², el mínimo del diseñador para dos plantas: quedó en una.",
      );
    }
  }
  // El vacío de una L deja al menos 1,5 m a cada lado; si no entra, la casa queda rectangular.
  const contornar = (escala: number) => {
    const W = a5cm(ancho * escala),
      D = a5cm(fondo * escala),
      w = a5cm(limitar(vacio.w * W, TRAMO_MIN, W - TRAMO_MIN)),
      d = a5cm(limitar(vacio.d * D, TRAMO_MIN, D - TRAMO_MIN)),
      huella =
        enL && W * D - w * d >= (plantas > 1 ? 20 : 10)
          ? { esquina: a.huella.esquinaVacia, w, d }
          : undefined;
    return { W, D, huella, contour: contornoDe(W, D, huella) };
  };
  let escala = 1,
    forma = contornar(escala);
  const superficie = () => polygonArea(forma.contour);
  while (superficie() < (plantas > 1 ? 20 : 10)) forma = contornar((escala *= 1.01));
  while (superficie() * plantas > 500) forma = contornar((escala *= 0.99));
  const { huella, contour } = forma;
  ancho = forma.W;
  fondo = forma.D;
  if (Math.abs(ancho - pedido.ancho) > 0.06 || Math.abs(fondo - pedido.fondo) > 0.06)
    ajustes.push(
      `Las medidas se llevaron a ${metros(ancho)} × ${metros(fondo)} para entrar en los límites del diseñador.`,
    );
  if (a.huella.forma === "otra")
    ajustes.push(
      "La planta tiene una forma que no se puede reconocer con seguridad: quedó rectangular. Podés corregirla con «Contorno».",
    );

  const notaMedida = (m: AnalisisCasa["ancho"]) =>
    datos.ancho || datos.fondo || datos.superficie
      ? "Calculado a partir de la medida que diste"
      : m.base || undefined;
  anotarMedida("Ancho del frente", ancho, "m", datos.ancho, a.ancho.confianza, notaMedida(a.ancho));
  anotarMedida("Fondo", fondo, "m", datos.fondo, a.fondo.confianza, notaMedida(a.fondo));
  const m2 = Number((polygonArea(contour) * plantas).toFixed(6));
  anotarMedida(
    "Superficie",
    m2,
    "m²",
    datos.superficie,
    a.fondo.confianza,
    datos.ancho || datos.fondo ? "Calculado a partir de la medida que diste" : undefined,
  );
  if (datos.puerta && conFotos)
    anotar(
      "Alto de la puerta",
      metros(datos.puerta),
      true,
      "alta",
      "Sirve para calcular la escala. La puerta se dibuja con la medida del catálogo",
    );
  anotar("Forma", huella ? "En L" : "Rectangular", false, a.huella.confianza);
  anotar("Plantas", String(plantas), datos.plantas !== undefined, a.plantas.confianza);

  /* ---------- Techo, terminación y base ---------- */
  const techo = datos.techo ?? a.techo.tipo,
    mamposteria = conFotos && ["revoque", "ladrillo", "hormigon"].includes(a.exterior.material),
    roofType = techo === "cuatro" ? "dos" : techo;
  if (techo === "cuatro")
    ajustes.push("El diseñador no tiene techo de cuatro aguas: se aproxima con dos.");
  const finish = !conFotos
    ? actual.finish
    : mamposteria
      ? roofType === "plano"
        ? ("clasica" as const)
        : ("esencial" as const)
      : systemOf(actual.finish) === "woodframe"
        ? actual.finish
        : ("rustica" as const);
  const pendiente = Math.round(limitar(datos.pendiente ?? a.techo.pendiente, 5, 40));
  if (roofType !== "plano" && !datos.pendiente && a.techo.pendiente > 40)
    ajustes.push("La pendiente del techo parece mayor a 40°, el máximo del diseñador.");
  // En una caída, el diseñador levanta el techo hacia el frente o hacia la derecha.
  const lado = a.techo.ladoAlto;
  const roofDirection: "x" | "z" =
    roofType === "una"
      ? lado === "derecha" || lado === "izquierda"
        ? "x"
        : "z"
      : a.techo.cumbrera === "perpendicular"
        ? "x"
        : "z";
  if (conFotos && roofType === "una" && (lado === "fondo" || lado === "izquierda"))
    ajustes.push(
      `La caída del techo sube hacia ${lado === "fondo" ? "el fondo" : "la izquierda"} y el diseñador solo la dibuja hacia el lado opuesto.`,
    );
  const pilotes = a.base.tipo === "pilotes",
    base0 = coherentSystem({
      ...actual,
      finish,
      roofType,
      foundation: pilotes
        ? ("hormigon" as const)
        : a.base.tipo === "platea"
          ? ("platea" as const)
          : actual.foundation,
    });
  const pileHeight =
    a.base.tipo === "no-se-ve" ? actual.pileHeight : a5cm(limitar(a.base.altura || 0.25, 0.25, 2));
  if (a.base.tipo === "platea" && base0.foundation !== "platea")
    ajustes.push(
      "La casa parece apoyada en una platea; en Woodframe el diseñador usa pilotes y quedaron lo más bajos posible.",
    );

  anotar(
    "Techo",
    `${NOMBRE_TECHO[techo]}${techo === "cuatro" ? ` (se dibuja como ${ROOF_NAMES.dos.toLowerCase()})` : ""}`,
    datos.techo !== undefined,
    a.techo.confianza,
  );
  if (roofType !== "plano")
    anotar(
      "Pendiente",
      `${pendiente}°`,
      datos.pendiente !== undefined,
      a.techo.confianza === "alta" ? "media" : a.techo.confianza,
      undefined,
      "estimado",
    );
  const nombreMaterial: Record<AnalisisCasa["exterior"]["material"], string> = {
    siding: "Siding",
    madera: "Madera",
    revoque: "Revoque",
    ladrillo: "Ladrillo visto",
    hormigon: "Hormigón",
    otro: "Sin identificar",
  };
  anotar(
    "Exterior",
    conFotos ? nombreMaterial[a.exterior.material] : "Terminación actual",
    false,
    a.exterior.confianza,
    `Se dibuja con la terminación ${capital(FINISH_NAMES[base0.finish])}`,
  );
  anotar(
    "Base",
    base0.foundation === "platea" ? "Platea" : `Pilotes de ${metros(pileHeight)}`,
    false,
    a.base.tipo === "no-se-ve" ? "baja" : a.base.confianza,
    undefined,
    base0.foundation === "platea" ? "visto" : "estimado",
  );

  /* ---------- Extras vistos ---------- */
  const color = normalizeHex(a.exterior.color);
  const paint =
    conFotos && opciones.color && color
      ? { ...actual.paint, enabled: true, exterior: true, interior: false, exteriorColor: color }
      : { ...actual.paint, enabled: false, exteriorColor: color ?? DEFAULT_EXTERIOR_COLOR };
  const deck = normalizeDeck({
    ...actual.deck,
    enabled: conFotos && opciones.deck && a.deck.hay,
    roofed: a.deck.techado,
    fullFront: true,
    ...(a.deck.profundidad > 0 ? { depth: a.deck.profundidad } : {}),
  });

  /* ---------- Interior ---------- */
  const dormitorios = limitar(
      datos.dormitorios ??
        (a.interior.dormitorios || Math.max(1, Math.round((ancho * fondo * lleno * plantas) / 40))),
      1,
      6,
    ),
    banos = limitar(datos.banos ?? (a.interior.banos || 1), 1, 4);
  const partida: HouseConfig = {
    ...base0,
    contour,
    floors: plantas,
    m2,
    shape: fondo > ancho ? "alargada" : "compacta",
    footprint: huella ? "L" : "rectangular",
    roofPitch: pendiente,
    roofDirection,
    overhang: a5cm(limitar(a.techo.alero, 0, 0.8)),
    pileHeight,
    bedrooms: dormitorios,
    bathrooms: banos,
    paint,
    deck,
    // El parrillero apoya en el deck y en el frente anteriores: se vuelve a elegir sobre la casa nueva.
    parrillero: { ...actual.parrillero, enabled: false },
    walls: [],
    counters: [],
    fixtures: [],
    stairs: [],
    openings: [],
    roomLabels: {},
  };
  const conPlano = distribuir(partida),
    entraron = placedRooms(conPlano);
  let config: HouseConfig = {
    ...conPlano,
    openings: conPlano.openings.filter((o) => !o.wall.startsWith("edge-")),
    stairs: conPlano.stairs.filter((s) => !s.exterior),
  };
  anotar(
    "Dormitorios",
    String(entraron.bedrooms),
    datos.dormitorios !== undefined,
    a.interior.dormitorios ? a.interior.confianza : "baja",
    "La distribución es una propuesta: las paredes interiores no se copian de las fotos",
  );
  anotar(
    "Baños",
    String(entraron.bathrooms),
    datos.banos !== undefined,
    a.interior.banos ? a.interior.confianza : "baja",
  );
  if (entraron.bedrooms < dormitorios || entraron.bathrooms < banos)
    ajustes.push("No entraron todos los dormitorios o baños pedidos en esa superficie.");
  if (plantas > 1 && config.stairs.length < plantas - 1)
    ajustes.push(
      "No hubo lugar para la escalera interior: agregala a mano después de mover paredes.",
    );

  /* ---------- Aberturas ---------- */
  const vistasDeVerdad = new Set<Vista>([
    ...a.fotos.filter((f) => f.calidad !== "mala").map((f) => f.vista),
    ...a.aberturas.map((o) => o.fachada),
  ]);
  const colocadas: Record<Fachada, number> = { frente: 0, derecha: 0, fondo: 0, izquierda: 0 };
  let sinLugar = 0;
  const orden = [...a.aberturas].sort(
    // Las puertas primero: si dos aberturas se pisan, la que se corre es la ventana.
    (p, q) =>
      Number(q.tipo === "puerta") - Number(p.tipo === "puerta") ||
      Number(q.tipo === "ventanal") - Number(p.tipo === "ventanal"),
  );
  for (const [i, vista] of orden.entries()) {
    if (vista.planta >= plantas) {
      sinLugar++;
      continue;
    }
    const tipo = tipoDeCatalogo(vista),
      segundo: OpeningType = tipo === "ventanal" ? "entrada" : "ventana",
      o = colocar(config, vista, tipo, `foto-${i}`) ?? colocar(config, vista, segundo, `foto-${i}`);
    if (!o) {
      sinLugar++;
      continue;
    }
    config = { ...config, openings: [...config.openings, o] };
    colocadas[vista.fachada]++;
  }
  if (sinLugar)
    ajustes.push(
      `${plural(sinLugar, "abertura vista no entró", "aberturas vistas no entraron")} en su muro. Revisalas en el paso «Aberturas».`,
    );
  if (a.aberturas.length)
    ajustes.push(
      "Las aberturas usan las medidas del catálogo del diseñador más parecidas a las que se ven.",
    );
  // En las fachadas que no se vieron van las aberturas sugeridas, dichas como supuestas.
  const ocultas = FACHADAS.filter((f) => !vistasDeVerdad.has(f));
  for (const o of suggestedOpenings(config)) {
    const muro = exteriorSegments(contour).find((m) => m.id === o.wall);
    if (!muro || !ocultas.includes(fachadaDe(muro, contour)) || validateOpening(config, o))
      continue;
    config = { ...config, openings: [...config.openings, o] };
  }
  if (conFotos)
    for (const f of FACHADAS)
      anotar(
        `Aberturas del ${NOMBRE_VISTA[f].toLowerCase()}`,
        ocultas.includes(f) ? "No se ve en las fotos" : String(colocadas[f]),
        false,
        ocultas.includes(f)
          ? "baja"
          : ((["baja", "media", "alta"] as const).find((n) =>
              a.aberturas.some((o) => o.fachada === f && o.confianza === n),
            ) ?? "media"),
        ocultas.includes(f) ? "Las aberturas de este lado son una suposición" : undefined,
      );

  /* ---------- Acceso y cocina ---------- */
  const puertas = config.openings.filter(
      (o) => o.floor === 0 && o.wall.startsWith("edge-") && OPENINGS_CATALOG[o.type].door,
    ),
    acceso = puertas.find((o) => o.type === "entrada") ?? puertas[0];
  if (acceso)
    config = {
      ...config,
      stairs: [
        {
          ...entranceStair(),
          wall: acceso.wall,
          offset: acceso.offset,
          width: acceso.type === "ventanal" ? 2.4 : 1.5,
        },
        ...config.stairs,
      ],
    };
  else ajustes.push("No se ve la puerta de entrada: agregala en el paso «Aberturas».");
  const cocina = acomodarCocina(config);
  config = cocina.config;
  if (cocina.quitada)
    ajustes.push("La mesada de cocina no entró contra el frente: ubicala vos donde corresponda.");

  // Lo que se arma acá se tiene que poder guardar, compartir y volver a abrir.
  const revisada = decodeDesign(encodeDesign(config));
  if (!revisada) {
    const simple = decodeDesign(
      encodeDesign({ ...config, stairs: config.stairs.filter((s) => s.exterior) }),
    );
    if (!simple) throw new Error("La casa detectada no se puede representar en el diseñador.");
    config = simple;
    ajustes.push("La escalera interior no quedó en un lugar válido y se quitó.");
  } else config = revisada;

  /* ---------- Qué falta y qué mejoraría el modelo ---------- */
  if (conFotos) {
    for (const f of ocultas) supuesto.push(NOMBRE_VISTA[f]);
    if (!vistasDeVerdad.has("interior")) supuesto.push("Distribución interior");
    supuesto.push(...a.noSeVe);
  }
  const sugerencias = [
    ...FACHADAS.filter((f) => !vistas.includes(f)).map(
      (f) => `Una foto completa: ${NOMBRE_VISTA[f].toLowerCase()}`,
    ),
    ...(datos.ancho ? [] : ["El ancho del frente, medido por fuera"]),
    ...(datos.fondo ? [] : ["El fondo de la casa, medido por fuera"]),
    ...a.fotos
      .filter((f) => f.calidad === "mala")
      .map((f) => `Repetir la foto ${f.numero}${f.nota ? `: ${f.nota}` : ""}`),
    ...a.sugerencias,
  ];
  return {
    config,
    informe: {
      conFotos,
      resumen: a.resumen,
      renglones,
      ajustes: [...new Set(ajustes)],
      supuesto: [...new Set(supuesto)],
      sinModelar: a.otros,
      sugerencias: [...new Set(sugerencias)].slice(0, 8),
    },
  };
}

/** Cambia la vista de las fotos por la que reconoció el análisis, solo para mostrarla. */
export const vistaReconocida = (analisis: AnalisisCasa | null, indice: number): Vista | null => {
  const v = analisis?.fotos.find((f) => f.numero === indice + 1)?.vista;
  return v && (esFachada(v) || v === "interior") ? v : null;
};
