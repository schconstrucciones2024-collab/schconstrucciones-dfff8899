import { OPENINGS_CATALOG, type OpeningType } from "@/config/openingsCatalog";
import type { Mecanismo } from "@/lib/aberturas";

/**
 * Piezas de una abertura (puerta o ventana) armadas como cajas, para el visor 3D. Es geometría pura (sin three) para poder
 * probarla: que nada quede flotando, que las piezas no se crucen y que todo quede dentro del vano o apoyado en el muro.
 *
 * Marco de referencia: x a lo largo del muro, centrado en la abertura; y desde el piso de la planta; z a lo ancho del muro,
 * con 0 en su eje. `exterior` dice hacia qué lado de z queda la calle (1 o -1) o si el muro es un tabique interior (0).
 */

export type Vec3 = [number, number, number];
/**
 * Una caja: tamaño y centro, en metros. `hoja`: a cuál de las hojas acompaña cuando se abre (en las corredizas, 0 es la de afuera y
 * 1 la de adentro; las puertas tienen una sola); `manija`: además gira al apretar el picaporte.
 */
export type PartBox = { size: Vec3; pos: Vec3; hoja?: 0 | 1; manija?: true };

export type OpeningParts = {
  /** Marco fijo de aluminio de las ventanas y del ventanal, y el umbral de las puertas exteriores. */
  frame: PartBox[];
  /** Perfiles de las hojas corredizas. */
  sash: PartBox[];
  /** Un vidrio por hoja. */
  glass: PartBox[];
  /** Contramarcos exteriores y alféizar, pintados. */
  trim: PartBox[];
  /** Revestimiento del vano de las ventanas (jambas, dintel y repisa): lleva el material de la pared interior. */
  lining: PartBox[];
  /** Marco de las puertas que se abren (jambas, dintel y contramarcos interiores): de la misma madera o pintura que la hoja. */
  doorFrame: PartBox[];
  /** Hoja de la puerta. */
  leaf: PartBox[];
  /** Picaportes y tirador. */
  hardware: PartBox[];
  /** Alféizar de hormigón de la construcción tradicional. */
  stone: PartBox[];
};

export type OpeningSetting = {
  /** Espesor del muro (m). */
  thickness: number;
  /** Lado de la calle en z: 1 o -1; 0 en un tabique interior. */
  exterior: 1 | -1 | 0;
  /** Muro de mampostería (construcción tradicional): la carpintería va retranqueada y la ventana lleva alféizar de hormigón. */
  masonry: boolean;
};

/** Medidas de las piezas (m). Son proporciones habituales de carpintería; no describen un producto en particular. */
export const OPENING_PARTS = {
  /** Espesor del revestimiento del vano. */
  lining: 0.018,
  /** Ancho visto y profundidad del marco de aluminio. */
  frameFace: 0.04,
  frameDepth: 0.05,
  /** Cuánto queda el marco por detrás de la cara exterior del muro. */
  frameRecess: 0.03,
  /** Riel inferior del ventanal (a ras del piso). */
  track: 0.03,
  /** Ancho visto y profundidad de los perfiles de las hojas; solape de las dos hojas al centro. */
  sashFace: 0.035,
  sashDepth: 0.022,
  meet: 0.03,
  /** Cuánto entra el perfil de la hoja en el marco fijo (el canal por donde corre): a filo, la unión deja puntos de luz. */
  sashBite: 0.006,
  /** Separación de los dos rieles (centro a centro / 2). */
  rail: 0.012,
  /** Espesor del vidrio y cuánto entra en el perfil. */
  glass: 0.006,
  glassBite: 0.008,
  /** Contramarco exterior: ancho y espesor. */
  trimWidth: 0.07,
  trimThickness: 0.022,
  /** Alféizar: cuánto baja bajo el vano y cuánto sale de la cara del muro; cuánto pasa de los contramarcos a cada lado. */
  sillDrop: 0.03,
  sillReach: 0.055,
  sillEar: 0.005,
  /** Contramarco interior de las puertas: ancho y espesor. */
  casingWidth: 0.06,
  casingThickness: 0.015,
  /** El revestimiento del vano sobresale apenas de la cara interior (cubre el revestimiento interior, que va 2 mm afuera del muro). */
  liningLip: 0.003,
  /** Hoja de puerta: espesor, luz a los costados y arriba, y altura libre bajo la hoja. */
  leaf: 0.04,
  leafGap: 0.003,
  /** Hondura de la junta entre la hoja y el marco: más adentro cierra el tope, y no se ve a través. */
  leafGroove: 0.004,
  leafFloor: 0.015,
  /** Umbral de las puertas exteriores. */
  threshold: 0.012,
  thresholdReach: 0.025,
  /** Retiro de la carpintería en un muro de mampostería y profundidad de su marco. */
  masonryRecess: 0.07,
  masonryFrameDepth: 0.07,
  /** Altura del picaporte. */
  handleY: 1.0,
} as const;

const P = OPENING_PARTS;
/** La pieza que acompaña a una hoja cuando se abre. */
const enHoja = (b: PartBox, hoja: 0 | 1 = 0): PartBox => ({ ...b, hoja });

/** Caja a partir de sus rangos en x, y y z. */
function span(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): PartBox {
  return {
    size: [Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)],
    pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
  };
}

/** Medidas que comparten el dibujo de la abertura y su movimiento. */
function medidas(type: OpeningType, setting: OpeningSetting) {
  const spec = OPENINGS_CATALOG[type],
    W = spec.width,
    sill = Math.max(0, spec.sill),
    top = sill + spec.height,
    floorLevel = sill < 1e-6,
    swing = type === "entrada" || type === "interior",
    h = setting.thickness / 2,
    outside = setting.exterior !== 0,
    // Con un tabique interior se toma un lado cualquiera como "afuera" solo para ordenar los rieles; no hay contramarco exterior.
    e = setting.exterior === 0 ? 1 : setting.exterior,
    masonry = setting.masonry && outside,
    L = masonry ? 0 : P.lining,
    // Profundidad que ocupa la carpintería (marco u hoja de puerta), en coordenadas de la calle.
    depth = masonry ? P.masonryFrameDepth : swing ? P.leaf : P.frameDepth,
    front = masonry ? h - P.masonryRecess : outside ? h - P.frameRecess : depth / 2,
    back = front - depth,
    mid = (front + back) / 2,
    // Luz libre dentro del revestimiento, a lo largo del muro.
    cx0 = -W / 2 + L,
    cx1 = W / 2 - L,
    // Hoja de puerta: de la bisagra a la cerradura.
    marco = masonry ? P.frameFace : L,
    lx0 = -W / 2 + marco + P.leafGap,
    lx1 = W / 2 - marco - P.leafGap,
    // Hojas corredizas: tramo útil entre las jambas del marco y ancho de cada una, con su solape.
    ix0 = cx0 + P.frameFace,
    ix1 = cx1 - P.frameFace,
    sw = (ix1 - ix0 + P.meet) / 2;
  return {
    spec,
    W,
    sill,
    top,
    floorLevel,
    swing,
    h,
    outside,
    e: e as 1 | -1,
    masonry,
    L,
    front,
    back,
    mid,
    cx0,
    cx1,
    lx0,
    lx1,
    ix0,
    ix1,
    sw,
  };
}

/** Lo que queda de luz entre la hoja corrediza abierta y la otra jamba, para que el tirador no se la lleve por delante (m). */
const RESTO_CORREDIZA = 0.02;
/** Cómo se mueve la hoja, en el marco de la abertura (z del muro, no de la calle). */
export function openingMotion(type: OpeningType, setting: OpeningSetting): Mecanismo {
  const m = medidas(type, setting);
  if (m.swing) {
    const caras = [m.e * m.front, m.e * m.back];
    return {
      tipo: "gira",
      x: m.lx0,
      z: { [1]: Math.max(...caras), [-1]: Math.min(...caras) },
      largo: m.lx1 - m.lx0,
      grueso: m.front - m.back,
    };
  }
  return {
    tipo: "corre",
    recorrido: m.ix1 - m.ix0 - m.sw - RESTO_CORREDIZA,
    hojas: [
      [m.ix0, m.ix0 + m.sw],
      [m.ix1 - m.sw, m.ix1],
    ],
    z: m.e * m.mid,
    grueso: P.frameDepth,
  };
}

/** Ventanas, ventanal y puertas: todas las piezas en el marco de la abertura. */
export function openingParts(type: OpeningType, setting: OpeningSetting): OpeningParts {
  const {
    W,
    sill,
    top,
    floorLevel,
    swing,
    h,
    outside,
    e,
    masonry,
    L,
    front,
    back,
    mid,
    cx0,
    cx1,
    lx0,
    lx1,
    ix0,
    ix1,
    sw,
  } = medidas(type, setting);
  // z en "coordenadas de la calle" (positivo = hacia afuera) a z del muro.
  const box = (x0: number, x1: number, y0: number, y1: number, a: number, b: number) =>
    span(x0, x1, y0, y1, e * a, e * b);
  const parts: OpeningParts = {
    frame: [],
    sash: [],
    glass: [],
    trim: [],
    lining: [],
    doorFrame: [],
    leaf: [],
    hardware: [],
    stone: [],
  };
  // Las puertas que se abren llevan marco de madera (o pintado, como la hoja); el vano de las ventanas, el material de la pared.
  const jambs = swing ? parts.doorFrame : parts.lining;

  // Revestimiento del vano: jambas y dintel en todo el espesor; abajo, en las ventanas, la repisa interior.
  const bottom = floorLevel ? sill : sill + L,
    inner = -h - (outside ? P.liningLip : 0);
  if (L > 0) {
    jambs.push(
      box(-W / 2, -W / 2 + L, bottom, top - L, inner, h),
      box(W / 2 - L, W / 2, bottom, top - L, inner, h),
      box(-W / 2, W / 2, top - L, top, inner, h),
    );
    // La repisa llega hasta el marco; del marco hacia afuera sigue el alféizar.
    if (!floorLevel)
      parts.lining.push(box(-W / 2, W / 2, sill, sill + L, inner, outside ? front : h));
  }

  // Alto libre dentro del revestimiento.
  const cy0 = bottom,
    cy1 = top - L;

  if (!swing) {
    // Marco fijo: dintel, jambas y, abajo, el travesaño (o el riel a ras del piso del ventanal).
    const F = P.frameFace,
      low = floorLevel ? P.track : F;
    parts.frame.push(
      box(cx0, cx1, cy1 - F, cy1, back, front),
      box(cx0, cx1, cy0, cy0 + low, back, front),
      box(cx0, cx0 + F, cy0 + low, cy1 - F, back, front),
      box(cx1 - F, cx1, cy0 + low, cy1 - F, back, front),
    );
    // Dos hojas corredizas en rieles distintos, que se solapan al centro.
    const iy0 = cy0 + low,
      iy1 = cy1 - F,
      S = P.sashFace;
    const sashes = [
      { x0: ix0, x1: ix0 + sw, z: mid + P.rail },
      { x0: ix1 - sw, x1: ix1, z: mid - P.rail },
    ];
    for (const s of sashes) {
      const tag = (b: PartBox) => enHoja(b, s === sashes[1] ? 1 : 0);
      const z0 = s.z - P.sashDepth / 2,
        z1 = s.z + P.sashDepth / 2,
        // Contra el marco entra en el canal; el montante del centro no toca el marco.
        xa = s.x0 === ix0 ? s.x0 - P.sashBite : s.x0,
        xb = s.x1 === ix1 ? s.x1 + P.sashBite : s.x1,
        ya = iy0 - P.sashBite,
        yb = iy1 + P.sashBite;
      parts.sash.push(
        tag(box(xa, s.x0 + S, ya, yb, z0, z1)),
        tag(box(s.x1 - S, xb, ya, yb, z0, z1)),
        tag(box(s.x0 + S, s.x1 - S, ya, iy0 + S, z0, z1)),
        tag(box(s.x0 + S, s.x1 - S, iy1 - S, yb, z0, z1)),
      );
      parts.glass.push(
        tag(
          box(
            s.x0 + S - P.glassBite,
            s.x1 - S + P.glassBite,
            iy0 + S - P.glassBite,
            iy1 - S + P.glassBite,
            s.z - P.glass / 2,
            s.z + P.glass / 2,
          ),
        ),
      );
    }
    // Ventanal: tirador vertical en el montante central de la hoja de adentro, del lado de adentro.
    if (floorLevel) {
      const inside = sashes[1]!,
        x = inside.x0 + S / 2,
        face = inside.z - P.sashDepth / 2;
      parts.hardware.push(
        enHoja(box(x - 0.007, x + 0.007, P.handleY - 0.11, P.handleY + 0.11, face - 0.02, face), 1),
      );
    }
  } else {
    // Puerta: hoja maciza con luz a los costados y arriba; picaportes a los dos lados, del lado de la cerradura (+x).
    const g = P.leafGap,
      ly1 = (masonry ? top - P.frameFace : cy1) - g;
    parts.leaf.push(enHoja(box(lx0, lx1, P.leafFloor, ly1, back, front)));
    if (!masonry) {
      const j0 = back + P.leafGroove,
        j1 = front - P.leafGroove;
      parts.doorFrame.push(
        box(cx0, lx0, P.leafFloor, ly1, j0, j1),
        box(lx1, cx1, P.leafFloor, ly1, j0, j1),
        box(cx0, cx1, ly1, cy1, j0, j1),
      );
    }
    const hx = lx1 - 0.065,
      y = P.handleY;
    for (const [face, dir] of [
      [front, 1],
      [back, -1],
    ] as const) {
      parts.hardware.push(
        // roseta, cuello y manija (apunta hacia las bisagras)
        enHoja(box(hx - 0.0225, hx + 0.0225, y - 0.0225, y + 0.0225, face, face + dir * 0.01)),
        enHoja(
          box(hx - 0.009, hx + 0.009, y - 0.009, y + 0.009, face + dir * 0.01, face + dir * 0.05),
        ),
        {
          ...enHoja(
            box(hx - 0.12, hx + 0.009, y - 0.009, y + 0.009, face + dir * 0.05, face + dir * 0.068),
          ),
          manija: true,
        },
      );
    }
    if (masonry) {
      // Marco de madera retranqueado, como antes: dintel y jambas en la profundidad de la hoja.
      const F = P.frameFace;
      parts.frame.push(
        box(-W / 2, W / 2, top - F, top, back, front),
        box(-W / 2, -W / 2 + F, 0, top - F, back, front),
        box(W / 2 - F, W / 2, 0, top - F, back, front),
      );
    }
  }

  // Umbral de las puertas que dan afuera (puerta de entrada).
  if (outside && swing && !masonry)
    parts.frame.push(box(cx0, cx1, 0, P.threshold, -h, h + P.thresholdReach));

  if (outside && !masonry) {
    // Contramarco exterior pintado (dintel y jambas) y, en las ventanas, el alféizar que sale de la cara del muro.
    const T = P.trimWidth,
      t1 = h + P.trimThickness,
      jambFrom = floorLevel ? 0 : sill + L;
    parts.trim.push(
      box(-W / 2 - T, W / 2 + T, top, top + T, h, t1),
      box(-W / 2 - T, -W / 2, jambFrom, top, h, t1),
      box(W / 2, W / 2 + T, jambFrom, top, h, t1),
    );
    if (!floorLevel)
      parts.trim.push(
        box(
          -W / 2 - T - P.sillEar,
          W / 2 + T + P.sillEar,
          sill - P.sillDrop,
          sill + L,
          front,
          h + P.sillReach,
        ),
      );
  }

  // Contramarco interior de las puertas que se abren (del lado de adentro; en un tabique, de los dos lados).
  if (swing && !masonry) {
    const C = P.casingWidth,
      sides = outside ? [-1] : [-1, 1];
    for (const s of sides) {
      const a = s * (h + (outside ? P.liningLip : 0)),
        b = s * (h + (outside ? P.liningLip : 0) + P.casingThickness);
      parts.doorFrame.push(
        box(-W / 2 - C, W / 2 + C, top, top + C, a, b),
        box(-W / 2 - C, -W / 2, 0, top, a, b),
        box(W / 2, W / 2 + C, 0, top, a, b),
      );
    }
  }

  // Construcción tradicional: alféizar de hormigón del marco hacia afuera, apoyado en el borde del vano (queda 8 mm más alto).
  if (masonry && !floorLevel)
    parts.stone.push(box(-W / 2 - 0.08, W / 2 + 0.08, sill - 0.05, sill + 0.008, front, h + 0.03));

  return parts;
}

/** Eje del picaporte, a lo largo del muro y en altura (el de las cajas `manija`). */
export const ejeDelPicaporte = (type: OpeningType, setting: OpeningSetting) => ({
  x: medidas(type, setting).lx1 - 0.065,
  y: P.handleY,
});

/** Todas las cajas de una abertura, en una sola lista (para la vista previa al colocarla). */
export function allParts(parts: OpeningParts): PartBox[] {
  return Object.values(parts).flat();
}
