import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { renderErrorPage } from "@/lib/error-page";
import { MARCA, conAlfa } from "./marca";

const SRC = join(process.cwd(), "src");
const css = readFileSync(join(SRC, "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

type Color = { rgb: [number, number, number]; alfa: number };
type Tokens = Map<string, string>;

/* ---------- Leer los tokens de styles.css ---------- */

/** Las reglas que redefinen tokens (`:root` y `[data-tema]`), en el orden en que están escritas. */
const REGLAS = [...css.matchAll(/((?::root|\[data-tema)[^{}]*)\{([^{}]*)\}/g)].map(
  ([, selector = "", cuerpo = ""]) => ({
    selectores: selector.split(",").map((s) => s.trim()),
    tokens: [...cuerpo.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(
      ([, nombre = "", valor = ""]) => [nombre, valor.trim()] as const,
    ),
  }),
);

/** Los tokens tal como quedan en una superficie: los de la página y, encima, los de su `data-tema`. */
function superficie(tema: string): Tokens {
  const tokens: Tokens = new Map();
  for (const alcance of [":root", "tema"]) {
    for (const { selectores, tokens: propios } of REGLAS) {
      const vale =
        alcance === ":root"
          ? selectores.includes(":root")
          : selectores.includes(`[data-tema="${tema}"]`) || selectores.includes("[data-tema]");
      if (vale) for (const [nombre, valor] of propios) tokens.set(nombre, valor);
    }
  }
  return tokens;
}

function deOklch(L: number, C: number, H: number): [number, number, number] {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const canal = (v: number) => {
    const c = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.min(1, Math.max(0, c)) * 255;
  };
  return [
    canal(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    canal(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    canal(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** El color de un token, siguiendo los `var()` y las mezclas con transparencia. */
function color(tokens: Tokens, valor: string): Color {
  const referencia = /^var\((--[\w-]+)\)$/.exec(valor);
  if (referencia) return color(tokens, tokens.get(referencia[1]!)!);
  const oklch = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(valor);
  if (oklch) return { rgb: deOklch(+oklch[1]!, +oklch[2]!, +oklch[3]!), alfa: 1 };
  const mezcla = /^color-mix\(in oklab, (var\(--[\w-]+\)) ([\d.]+)%, transparent\)$/.exec(valor);
  if (mezcla) return { rgb: color(tokens, mezcla[1]!).rgb, alfa: +mezcla[2]! / 100 };
  throw new Error(`No sé leer el color «${valor}»`);
}

const luz = ([r, g, b]: Color["rgb"]) => {
  const lineal = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lineal(r) + 0.7152 * lineal(g) + 0.0722 * lineal(b);
};

/** Contraste WCAG entre un color (que puede ser transparente) y el fondo sobre el que se pinta. */
function contraste(tokens: Tokens, encima: string, debajo: string): number {
  const fondo = color(tokens, `var(${debajo})`);
  const tinta = color(tokens, `var(${encima})`);
  const pintado = tinta.rgb.map(
    (v, i) => v * tinta.alfa + fondo.rgb[i]! * (1 - tinta.alfa),
  ) as Color["rgb"];
  const [a, b] = [luz(pintado), luz(fondo.rgb)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const hex = ({ rgb }: Color) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/* ---------- Los tests ---------- */

const TEMAS = ["noche", "carbon", "claro", "papel"];
const FONDOS = ["--background", "--card", "--secondary"];

describe("colores de la marca", () => {
  it("los de marca.ts son los mismos de styles.css", () => {
    const tokens = superficie("noche");
    const enCss = Object.fromEntries(
      Object.keys(MARCA).map((nombre) => {
        const token = `--${nombre.replace(/(\d)/, "-$1").replace("Hondo", "-hondo")}`;
        return [nombre, hex(color(tokens, `var(${token})`))];
      }),
    );
    expect(enCss).toEqual(MARCA);
  });

  it("la página de error del servidor usa solo colores de la marca", () => {
    const usados = renderErrorPage().match(/#[0-9a-f]{6}/gi) ?? [];
    expect(usados.length).toBeGreaterThan(3);
    for (const c of usados) expect(Object.values(MARCA)).toContain(c.toLowerCase());
  });

  it("conAlfa escribe el color con transparencia", () => {
    expect(conAlfa("negro", 0.5)).toBe("rgb(15 14 12 / 0.5)");
  });

  it("las superficies que usa el sitio son las que define styles.css", () => {
    const enCss = REGLAS.flatMap(({ selectores }) =>
      selectores.map((s) => /^\[data-tema="(\w+)"\]$/.exec(s)?.[1]),
    ).filter(Boolean);
    expect([...new Set(enCss)].sort()).toEqual([...TEMAS].sort());
    const enUso = archivos([".tsx"]).flatMap(({ texto }) =>
      [...texto.matchAll(/data-tema="(\w+)"|\btema="(\w+)"/g)].map((m) => m[1] ?? m[2]),
    );
    expect(enUso.length).toBeGreaterThan(20);
    for (const tema of enUso) expect(TEMAS).toContain(tema);
  });
});

describe.each(TEMAS)("superficie %s", (tema) => {
  const t = superficie(tema);

  it("se lee todo el texto sobre sus tres fondos", () => {
    for (const fondo of FONDOS) {
      expect(contraste(t, "--foreground", fondo), `texto en ${fondo}`).toBeGreaterThan(9);
      expect(contraste(t, "--muted-foreground", fondo), `apoyo en ${fondo}`).toBeGreaterThan(6);
      for (const estado of ["--acento", "--exito", "--alerta", "--destructive"])
        expect(contraste(t, estado, fondo), `${estado} en ${fondo}`).toBeGreaterThanOrEqual(4.5);
    }
    // El texto tenue va sobre el fondo o una tarjeta: es el más apagado que se puede leer bien.
    for (const fondo of ["--background", "--card"])
      expect(contraste(t, "--tenue", fondo), `tenue en ${fondo}`).toBeGreaterThanOrEqual(4.5);
  });

  it("cada nivel de texto pesa menos que el anterior", () => {
    const [texto, apoyo, tenue] = ["--foreground", "--muted-foreground", "--tenue"].map((n) =>
      contraste(t, n, "--background"),
    );
    expect(texto).toBeGreaterThan(apoyo! * 1.4);
    expect(apoyo).toBeGreaterThan(tenue! * 1.3);
  });

  it("los botones y lo elegido se leen, y no se confunden entre sí al pasar", () => {
    for (const [tinta, fondo] of [
      ["--primary-foreground", "--primary"],
      ["--pasa-texto", "--pasa"],
      ["--elegido-texto", "--elegido"],
      ["--destructive-foreground", "--destructive"],
      ["--primary-marca", "--primary"],
    ] as const)
      expect(contraste(t, tinta, fondo), `${tinta} en ${fondo}`).toBeGreaterThanOrEqual(4.5);
    for (const fondo of FONDOS) {
      expect(contraste(t, "--primary", fondo), `acción en ${fondo}`).toBeGreaterThanOrEqual(3);
      expect(contraste(t, "--elegido", fondo), `elegido en ${fondo}`).toBeGreaterThanOrEqual(3);
    }
    expect(contraste(t, "--pasa", "--primary")).toBeGreaterThan(1.5);
  });

  it("se ven el foco, los bordes de los campos y las marcas", () => {
    for (const fondo of ["--background", "--card"]) {
      expect(contraste(t, "--ring", fondo), `foco en ${fondo}`).toBeGreaterThanOrEqual(3);
      expect(contraste(t, "--input", fondo), `campo en ${fondo}`).toBeGreaterThanOrEqual(3);
      expect(contraste(t, "--acento-marca", fondo), `marca en ${fondo}`).toBeGreaterThanOrEqual(3);
    }
  });
});

/* ---------- Colores sueltos ---------- */

function archivos(extensiones: string[]): { nombre: string; texto: string }[] {
  return readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && extensiones.some((x) => e.name.endsWith(x)))
    .filter((e) => !/\.test\.tsx?$/.test(e.name))
    .map((e) => {
      const ruta = join(e.parentPath, e.name);
      return {
        nombre: relative(SRC, ruta).split(sep).join("/"),
        texto: readFileSync(ruta, "utf8"),
      };
    });
}

/** Lo que tiene color propio porque imita algo real: materiales, cielo, paisaje, luces y pinturas. No es la marca. */
const CON_COLOR_PROPIO = [
  /^config\/(marca|materials|paint|deck|escenarios|wallSystems)\.ts$/,
  /^lib\/skyModel\.ts$/,
  // Se arma sola si falla todo lo demás: sus colores están escritos a mano y los cuida el test de arriba.
  /^lib\/error-page\.ts$/,
  /^components\/configurator\/landscape\//,
  /^components\/configurator\/(Entorno|Muebles|House|OpeningModel|BasePilotes|TraditionalEnvelope|Parrillero\w+)\.tsx$/,
  /^components\/configurator\/(parrilleroMateriales|brasas|cieloUniforms|trimLooks|vidrio)\.ts$/,
  // El modelo de paredes y su estudio: las luces de las lámparas y el piso de hormigón.
  /^components\/sistemas\/(WallViewer|Estudio)\.tsx$/,
  /^components\/cotizador\/PaintExtra\.tsx$/,
  /^components\/ui\/chart\.tsx$/,
];

/** Sueltos a propósito: el papel blanco del plano que se imprime. */
const PERMITIDOS = ["components/configurator/planSvg.ts: #ffffff"];

describe("colores sueltos", () => {
  it("fuera de los tokens no hay colores escritos a mano", () => {
    const sueltos: string[] = [];
    for (const { nombre, texto } of archivos([".ts", ".tsx", ".css"])) {
      if (nombre === "styles.css" || CON_COLOR_PROPIO.some((x) => x.test(nombre))) continue;
      const sinNotas = texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      for (const [c] of sinNotas.matchAll(
        /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b(?!-)|\b(?:rgba?|hsla?|oklch|oklab)\(\s*[\d.]/gi,
      ))
        sueltos.push(`${nombre}: ${c}`);
    }
    expect(sueltos).toEqual(PERMITIDOS);
  });

  it("los componentes no usan la paleta genérica de Tailwind", () => {
    const paleta =
      /\b(?:bg|text|border|outline|ring|fill|stroke|from|via|to|accent|decoration|shadow)-(?:black|white|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/g;
    const usos = archivos([".tsx", ".ts"]).flatMap(({ nombre, texto }) =>
      [...texto.matchAll(paleta)].map(([c]) => `${nombre}: ${c}`),
    );
    expect(usos).toEqual([]);
  });
});
