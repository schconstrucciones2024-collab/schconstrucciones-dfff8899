import type { CategoryId } from "@/lib/cotizador";

export type FinishId = Extract<CategoryId, "rustica" | "moderna" | "allwood" | "esencial" | "clasica">;
export type MaterialKind =
  | "chapones" | "drywall" | "machimbre" | "lambriz" | "pisoPino"
  | "sidingRustico" | "sidingModerno" | "sidingAllwood"
  | "arena" | "hormigon" | "maderaPilote" | "pasto" | "chapa" | "mesada"
  // Apartado "Sistemas constructivos" (paredes Wood Frame y tradicional)
  | "maderaEstructural" | "chaponPino" | "chaponEucalipto" | "osb" | "lanaVidrio" | "membrana"
  | "ladrilloComun" | "ladrilloHueco" | "revoque" | "revoqueFino"
  // Pisos de la construcción tradicional
  | "ceramico" | "porcelanato"
  // Baños de woodframe: piso cerámico antideslizante y pared de cerámica
  | "ceramicoAntideslizante" | "ceramicoBano"
  // Techo de todas las casas con cubierta liviana: chapa galvanizada trapezoidal
  | "chapaTrapezoidal";

export const MATERIAL_NAMES: Record<MaterialKind, string> = {
  chapones: "Chapones cepillados de eucalipto/pino",
  drywall: "Drywall (yeso) blanco mate",
  machimbre: "Tablas machimbradas de pino",
  lambriz: "Lambriz de pino",
  pisoPino: "Piso de tablas machimbradas de pino",
  sidingRustico: "Siding natural",
  sidingModerno: "Siding gris claro",
  sidingAllwood: "Siding pino miel",
  hormigon: "Hormigón",
  maderaPilote: "Madera curada (pilote)",
  arena: "Arena costera",
  pasto: "Pasto",
  chapa: "Chapa",
  mesada: "Mesada",
  maderaEstructural: "Madera de estructura (pino)",
  chaponPino: "Chapones de pino cepillado",
  chaponEucalipto: "Chapones de eucalipto cepillado",
  osb: "Placa OSB",
  lanaVidrio: "Lana de vidrio",
  membrana: "Membrana hidrófuga",
  ladrilloComun: "Ladrillo común",
  ladrilloHueco: "Ladrillo hueco (ticholo)",
  revoque: "Revoque grueso",
  revoqueFino: "Revoque fino",
  ceramico: "Piso cerámico estándar",
  porcelanato: "Piso porcelanato",
  ceramicoAntideslizante: "Piso cerámico antideslizante",
  ceramicoBano: "Pared de cerámica",
  chapaTrapezoidal: "Chapa galvanizada trapezoidal",
};

export const FINISH_MATERIALS: Record<FinishId, { wall: MaterialKind; ceiling: MaterialKind; floor: MaterialKind; siding: MaterialKind }> = {
  rustica: { wall: "chapones", ceiling: "chapones", floor: "pisoPino", siding: "sidingModerno" },
  moderna: { wall: "drywall", ceiling: "drywall", floor: "pisoPino", siding: "sidingModerno" },
  allwood: { wall: "machimbre", ceiling: "lambriz", floor: "pisoPino", siding: "sidingModerno" },
  // Tradicional: muros revocados por dentro y por fuera. Esencial lleva cielorraso de yeso; la Clásica no lleva
  // cielorraso: se ve la losa de hormigón por debajo.
  esencial: { wall: "revoque", ceiling: "drywall", floor: "ceramico", siding: "revoque" },
  clasica: { wall: "revoqueFino", ceiling: "hormigon", floor: "porcelanato", siding: "revoqueFino" },
};

/**
 * Baños de woodframe (Rústica, Moderna y Allwood): piso de cerámica antideslizante y paredes de cerámica común.
 * La construcción tradicional no figura acá: sus baños siguen con el piso y el revestimiento de la terminación.
 */
export const BATHROOM_MATERIALS: Partial<Record<FinishId, { floor: MaterialKind; wall: MaterialKind }>> = {
  rustica: { floor: "ceramicoAntideslizante", wall: "ceramicoBano" },
  moderna: { floor: "ceramicoAntideslizante", wall: "ceramicoBano" },
  allwood: { floor: "ceramicoAntideslizante", wall: "ceramicoBano" },
};
/** Altura (m) hasta la que sube la cerámica de pared en los baños: hasta el cielorraso. */
export const BATHROOM_TILE_HEIGHT = 2.65;

/**
 * Textos de la hoja de materiales cuando difieren del nombre genérico del material
 * (Esencial dice "revoque común" y la Clásica no lleva cielorraso, sino losa a la vista).
 */
export const FINISH_SHEET_TEXT: Partial<
  Record<FinishId, { ceilingLabel?: string; names?: Partial<Record<"wall" | "ceiling" | "floor" | "siding", string>> }>
> = {
  esencial: { names: { wall: "Revoque común", siding: "Revoque común", ceiling: "Cielorraso de yeso" } },
  clasica: { ceilingLabel: "Techo", names: { ceiling: "Losa de hormigón a la vista" } },
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Boards = { base: [number, number, number]; boards: number; gap: number; grain: number; vary: number; vertical?: boolean; tone?: "wood" | "mineral"; seed: number };
export const MATERIAL_BOARDS: Partial<Record<MaterialKind, Boards>> = {
  // Rústica: fenólico de eucalipto cepillado en placas de 1,22 × 2,44 m (dos placas por muestra de 2,44 m, ver MATERIAL_TILE_M)
  chapones: { base: [178, 126, 102], boards: 2, gap: 1, grain: 0.45, vary: 10, vertical: true, seed: 3 },
  machimbre: { base: [214, 180, 136], boards: 13, gap: 2, grain: 0.35, vary: 16, vertical: true, seed: 5 },
  lambriz: { base: [221, 189, 146], boards: 14, gap: 2, grain: 0.3, vary: 12, seed: 7 },
  pisoPino: { base: [189, 152, 112], boards: 11, gap: 2, grain: 0.45, vary: 20, seed: 9 },
  sidingRustico: { base: [128, 92, 62], boards: 7, gap: 4, grain: 0.4, vary: 14, seed: 11 },
  sidingModerno: { base: [206, 209, 212], boards: 7, gap: 4, grain: 0.16, vary: 5, tone: "mineral", seed: 13 },
  sidingAllwood: { base: [196, 146, 84], boards: 7, gap: 4, grain: 0.4, vary: 14, seed: 15 },
  maderaPilote: { base: [112, 100, 70], boards: 2, gap: 1, grain: 0.6, vary: 10, vertical: true, seed: 17 },
};

/** Draws a seamless-ish 512px swatch representing 1 m × 1 m. Browser only. */
export function drawMaterial(kind: MaterialKind, size = 512): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("No se pudo crear la muestra de material.");
  const r = rng(kind.length * 97 + 1);
  const b = MATERIAL_BOARDS[kind];
  if (b) {
    const rr = rng(b.seed);
    const bw = size / b.boards;
    const mineral = b.tone === "mineral";
    for (let i = 0; i < b.boards; i++) {
      const v = (rr() - 0.5) * b.vary;
      ctx.fillStyle = mineral
        ? `rgb(${b.base[0] + v},${b.base[1] + v},${b.base[2] + v})`
        : `rgb(${b.base[0] + v},${b.base[1] + v * 0.85},${b.base[2] + v * 0.7})`;
      if (b.vertical) ctx.fillRect(i * bw, 0, bw, size); else ctx.fillRect(0, i * bw, size, bw);
      if (mineral) {
        // relieve de tablas superpuestas: brillo en el borde superior, sombra junto a la junta
        const lap = b.vertical
          ? ctx.createLinearGradient(i * bw, 0, (i + 1) * bw, 0)
          : ctx.createLinearGradient(0, i * bw, 0, (i + 1) * bw);
        lap.addColorStop(0, "rgba(255,255,255,0.18)");
        lap.addColorStop(0.4, "rgba(255,255,255,0.02)");
        lap.addColorStop(1, "rgba(0,0,0,0.14)");
        ctx.fillStyle = lap;
        if (b.vertical) ctx.fillRect(i * bw, 0, bw, size); else ctx.fillRect(0, i * bw, size, bw);
      }
      // grain
      ctx.strokeStyle = mineral
        ? `rgba(120,126,132,${0.05 + b.grain * 0.16})`
        : `rgba(60,35,15,${0.08 + b.grain * 0.18})`;
      for (let g = 0; g < 9; g++) {
        const off = rr() * bw, amp = 1 + rr() * 3, freq = 0.01 + rr() * 0.03, ph = rr() * 6;
        ctx.lineWidth = 0.6 + rr() * 1.2;
        ctx.beginPath();
        for (let t = 0; t <= size; t += 8) {
          const w = off + Math.sin(t * freq + ph) * amp;
          if (b.vertical) ctx.lineTo(i * bw + w, t); else ctx.lineTo(t, i * bw + w);
        }
        ctx.stroke();
      }
      // knots
      if (b.grain > 0.3 && rr() > 0.55) {
        const kx = rr() * size, ky = i * bw + bw / 2;
        ctx.fillStyle = "rgba(80,45,20,0.45)";
        ctx.beginPath();
        if (b.vertical) ctx.ellipse(ky, kx, bw * 0.12, bw * 0.2, 0, 0, Math.PI * 2);
        else ctx.ellipse(kx, ky, bw * 0.2, bw * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = mineral ? "rgba(96,101,107,0.6)" : "rgba(25,15,8,0.7)";
      if (b.vertical) ctx.fillRect(i * bw, 0, b.gap, size); else ctx.fillRect(0, i * bw, size, b.gap);
    }
    if (mineral) {
      // acabado pintado mate: moteado finísimo sobre toda la superficie
      for (let d = 0; d < 2600; d++) {
        const n = (rr() - 0.5) * 40;
        ctx.fillStyle = `rgba(${180 + n},${184 + n},${188 + n},0.06)`;
        ctx.fillRect(rr() * size, rr() * size, 1 + rr() * 2, 1 + rr() * 2);
      }
    }
    if (kind === "maderaPilote") { ctx.fillStyle = "rgba(70,90,40,0.18)"; ctx.fillRect(0, 0, size, size); }
    return c;
  }
  // Baldosas en cuadrícula (muestra de respaldo hasta que llegan los mapas reales): `n` baldosas por lado con junta clara.
  const tiles = (n: number, base: [number, number, number], vary: number, grout: string, groutPx: number, veins: boolean) => {
    const rr = rng(kind === "porcelanato" ? 31 : 29), tile = size / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = (rr() - 0.5) * vary;
      ctx.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v})`;
      ctx.fillRect(i * tile, j * tile, tile, tile);
      for (let d = 0; d < 320; d++) {
        const k = (rr() - 0.5) * 26;
        ctx.fillStyle = `rgba(${base[0] + k},${base[1] + k},${base[2] + k},0.5)`;
        ctx.fillRect(i * tile + rr() * tile, j * tile + rr() * tile, 1 + rr() * 2, 1 + rr() * 2);
      }
      if (veins) {
        ctx.strokeStyle = "rgba(150,146,140,0.32)";
        for (let g = 0; g < 3; g++) {
          ctx.lineWidth = 0.6 + rr();
          ctx.beginPath();
          let x = i * tile + rr() * tile, y = j * tile;
          ctx.moveTo(x, y);
          for (let s = 0; s < 8; s++) { x += (rr() - 0.5) * tile * 0.25; y += tile / 8; ctx.lineTo(x, y); }
          ctx.stroke();
        }
      }
      ctx.fillStyle = grout;
      ctx.fillRect(i * tile, j * tile, tile, groutPx);
      ctx.fillRect(i * tile, j * tile, groutPx, tile);
    }
  };
  const noise = (base: [number, number, number], amount: number, dots: number) => {
    ctx.fillStyle = `rgb(${base.join(",")})`;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < dots; i++) {
      const v = (r() - 0.5) * amount;
      ctx.fillStyle = `rgba(${base[0] + v},${base[1] + v},${base[2] + v},0.6)`;
      ctx.fillRect(r() * size, r() * size, 1 + r() * 3, 1 + r() * 3);
    }
  };
  switch (kind) {
    case "arena": noise([202, 191, 165], 26, 18000); break;
    case "drywall": noise([236, 233, 226], 10, 4000); break;
    case "mesada": noise([210, 206, 198], 30, 3000); break;
    case "hormigon":
      noise([150, 150, 146], 40, 9000);
      for (let i = 0; i < 160; i++) { ctx.fillStyle = "rgba(70,70,70,0.5)"; ctx.beginPath(); ctx.arc(r() * size, r() * size, r() * 2.5, 0, Math.PI * 2); ctx.fill(); }
      break;
    case "pasto":
      noise([88, 112, 58], 40, 6000);
      for (let i = 0; i < 2500; i++) {
        const x = r() * size, y = r() * size, g = 90 + r() * 70;
        ctx.strokeStyle = `rgba(${g * 0.6},${g},${g * 0.45},0.7)`;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 4, y - 4 - r() * 6); ctx.stroke();
      }
      break;
    case "chapa": {
      const ribs = 12, w = size / ribs;
      for (let i = 0; i < ribs; i++) {
        const g = ctx.createLinearGradient(i * w, 0, (i + 1) * w, 0);
        g.addColorStop(0, "#3a3d40"); g.addColorStop(0.5, "#6a6e72"); g.addColorStop(1, "#3a3d40");
        ctx.fillStyle = g; ctx.fillRect(i * w, 0, w, size);
      }
      break;
    }
    case "chapaTrapezoidal": {
      // Muestra de 0,80 m con 8 nervios trapezoidales (paso de 10 cm): valle plano, dos flancos y cresta más clara.
      const ribs = 8, w = size / ribs;
      ctx.fillStyle = "#aab0b4"; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < ribs; i++) {
        const x = i * w;
        ctx.fillStyle = "#8f969b"; ctx.fillRect(x + w * 0.22, 0, w * 0.19, size);
        ctx.fillStyle = "#c4c9cc"; ctx.fillRect(x + w * 0.41, 0, w * 0.19, size);
        ctx.fillStyle = "#8f969b"; ctx.fillRect(x + w * 0.60, 0, w * 0.19, size);
      }
      break;
    }
    case "ceramicoAntideslizante": tiles(2, [150, 148, 142], 10, "rgb(104,102,98)", Math.max(3, size / 130), false); break;
    case "ceramicoBano": {
      // Cerámica blanca esmaltada de 60 × 30 cm, colocada en horizontal (dos hiladas por muestra), junta clara fina.
      const rr = rng(37), rowH = size / 2, gp = Math.max(2, size / 200);
      for (let j = 0; j < 2; j++) {
        const v = (rr() - 0.5) * 7;
        ctx.fillStyle = `rgb(${238 + v},${239 + v},${236 + v})`;
        ctx.fillRect(0, j * rowH, size, rowH);
        const g = ctx.createLinearGradient(0, j * rowH, 0, (j + 1) * rowH);
        g.addColorStop(0, "rgba(255,255,255,0.35)"); g.addColorStop(0.5, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,0.05)");
        ctx.fillStyle = g; ctx.fillRect(0, j * rowH, size, rowH);
        ctx.fillStyle = "rgb(196,196,190)";
        ctx.fillRect(0, j * rowH, size, gp);
      }
      ctx.fillStyle = "rgb(196,196,190)"; ctx.fillRect(0, 0, gp, size);
      break;
    }
    case "ceramico": tiles(2, [196, 184, 168], 14, "rgb(128,120,110)", Math.max(3, size / 120), false); break;
    case "porcelanato":
      tiles(2, [212, 209, 203], 8, "rgb(172,169,163)", Math.max(2, size / 220), true);
      break;
    default: noise([128, 128, 128], 20, 1000);
  }
  return c;
}

/**
 * Lado, en metros, de la muestra que se repite en cada material (los no listados usan 1 m).
 * Cerámico: baldosas de 45 cm (2 × 2 por muestra); porcelanato: baldosas de 60 cm (2 × 2 por muestra).
 */
export const MATERIAL_TILE_M: Partial<Record<MaterialSet, number>> = {
  arena: 2, pasto: 2, ceramico: 0.9, porcelanato: 1.2,
  // antideslizante: baldosas de 30 cm (2 × 2); cerámica de pared: baldosas de 60 × 30 cm (dos hiladas por muestra)
  ceramicoAntideslizante: 0.6, ceramicoBano: 0.6,
  // chapa trapezoidal: muestra de 0,80 m con 8 nervios (paso de 10 cm)
  chapaTrapezoidal: 0.8,
  // fenólico de eucalipto (Rústica): dos placas de 1,22 × 2,44 m, verticales (ver tools/texturas/fenolico.py)
  chapones: 2.44,
  // revoques, hormigón y membrana: la foto entera, para que en una pared larga no se note la repetición
  revoque: 1.6,
  revoqueFino: 2,
  hormigon: 2,
  membrana: 3,
  hormigonLiso: 1.5,
  chapaGalvanizada: 2,
  tablaPino: 2,
  // atlas de piezas sueltas: el UV ya viene en fracción de la imagen (ver parrilleroGeometria.ts)
  ladrilloVisto: 1,
  refractario: 1,
  lena: 1,
  // pilotes redondos: una muestra por vuelta (ver maderaMeshes.ts)
  rollizo: 1,
};

/**
 * Materiales de tablas cuya muestra no es cuadrada: el ancho a la vista de cada tabla y el largo de la muestra (m). De lado a lado entran las
 * tablas de `MATERIAL_BOARDS`. En la imagen las tablas van sin junta: la dibuja el visor, con su relieve (ver `JUNTAS` en pbr.ts).
 */
export const MATERIAL_TABLAS: Partial<Record<MaterialSet, { ancho: number; largo: number }>> = {
  machimbre: { ancho: 0.1, largo: 1.89 },
  lambriz: { ancho: 1 / 14, largo: 1.89 },
  pisoPino: { ancho: 0.125, largo: 2.08 },
  sidingModerno: { ancho: 1 / 7, largo: 1.89 },
};

/** Ancho y alto, en metros, de la muestra de un material. */
export function materialTile(kind: MaterialSet): [number, number] {
  const t = MATERIAL_TABLAS[kind],
    b = MATERIAL_BOARDS[kind as MaterialKind];
  if (t && b) {
    const ancho = t.ancho * b.boards;
    return b.vertical ? [ancho, t.largo] : [t.largo, ancho];
  }
  const lado = MATERIAL_TILE_M[kind] ?? 1;
  return [lado, lado];
}

/** Tablas de `tablaPino`: cuántas trae la muestra (una por fila) y el ancho real de cada una (m). */
export const TABLA_PINO = { filas: 8, ancho: 0.154 } as const;

/**
 * Juegos de mapas del visor que no son una terminación del catálogo (no se eligen ni se listan en la ficha de materiales):
 * los ladrillos y el refractario del parrillero, el hormigón alisado de su losa, la chapa galvanizada lisa de los techos (sus
 * nervios son geometría, ver roofMeshes.ts), los pilotes redondos, las tablas de pino de decks y vigas (ver maderaMeshes.ts) y la
 * leña ilustrativa del parrillero (ver parrilleroUtileria.ts).
 */
export type ExtraSet =
  | "ladrilloVisto"
  | "refractario"
  | "hormigonLiso"
  | "chapaGalvanizada"
  | "rollizo"
  | "tablaPino"
  | "lena";
export type MaterialSet = MaterialKind | ExtraSet;

export type MaterialMapId = "albedo" | "normal" | "orm";

/**
 * Mapas PBR horneados en `public/textures/<material>/`: color (sRGB), normal (OpenGL) y ORM
 * (R = oclusión, G = rugosidad, B = metal, sin usar). `low` pide la versión de 512 px para celulares.
 */
export function materialTextureUrl(kind: MaterialSet, map: MaterialMapId, low = false): string {
  // La chapa galvanizada trapezoidal comparte la carpeta de la chapa (`chapa/`), con el prefijo `trap-` en cada archivo.
  const folder = kind === "chapaTrapezoidal" ? "chapa" : kind,
    prefix = kind === "chapaTrapezoidal" ? "trap-" : "";
  return `/textures/${folder}/${prefix}${map}${low ? "-512" : ""}.webp`;
}

/** Imagen del material para la ficha: 1 m de pared o de piso. En las tablas, con las juntas que los mapas del visor no traen. */
export const materialSwatchUrl = (kind: MaterialKind): string =>
  MATERIAL_TABLAS[kind] ? `/textures/${kind}/ficha.webp` : materialTextureUrl(kind, "albedo", true);
