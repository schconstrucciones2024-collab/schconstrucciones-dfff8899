import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DURA, TOMAS } from "@/config/bienvenida";
import { ESCENARIOS, fotoDeEntorno } from "@/config/escenarios";
import { privacySections } from "@/config/legal";
import portada from "@/config/portada.json";
import { responsive } from "@/lib/img";
import { PROJECT_STORIES } from "./projectStories";
import { PLAZOS, SERVICE_LINKS, SHARE_IMAGES, SHARE_IMAGE_SIZE, SITE_URL, publicPageHead, serviceHead } from "./servicios";

const root = (file: string) => `${process.cwd()}/${file}`;
const read = (file: string) => readFileSync(root(file), "utf8");
const meta = (head: { meta: { property?: string | undefined; name?: string | undefined; content?: string | undefined }[] }, key: string) => head.meta.find((m) => m.property === key || m.name === key)?.content;

/** Ancho y alto de un JPEG, leídos del primer marcador SOF. */
function jpegSize(file: string) {
  const b = readFileSync(root(file));
  expect(b[0]).toBe(0xff);
  expect(b[1]).toBe(0xd8);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error("JPEG sin SOF");
}

describe("video de la bienvenida", () => {
  it("tiene las dos versiones y sus imágenes fijas, y no pesa de más", () => {
    const codigo = read("src/components/home/Bienvenida.tsx");
    const archivos = [...codigo.matchAll(/"(\/videos\/[^"]+)"/g)].map((m) => m[1]!);
    expect(archivos.sort()).toEqual(["/videos/bienvenida-alto.mp4", "/videos/bienvenida-alto.webp", "/videos/bienvenida-ancho.mp4", "/videos/bienvenida-ancho.webp"]);
    const pesa = (archivo: string) => statSync(root(`public${archivo}`)).size;
    expect(pesa("/videos/bienvenida-ancho.mp4")).toBeLessThan(4_000_000);
    expect(pesa("/videos/bienvenida-alto.mp4")).toBeLessThan(2_000_000);
    for (const fija of archivos.filter((f) => f.endsWith(".webp"))) expect(pesa(fija), fija).toBeLessThan(250_000);
  });

  it("las tomas que se marcan van en orden y entran en lo que dura cada versión", () => {
    const desde = TOMAS.map((t) => t.desde);
    expect(desde).toEqual([...desde].sort((a, b) => a - b));
    expect(desde[0]).toBe(0);
    expect(desde.at(-1)).toBeLessThan(DURA);
    for (const version of ["ancho", "alto"]) {
      // La caja `mvhd` del MP4 dice cuántas partes tiene un segundo y cuántas dura.
      const b = readFileSync(root(`public/videos/bienvenida-${version}.mp4`));
      const i = b.indexOf("mvhd");
      expect(b[i + 4], "versión de la caja").toBe(0);
      expect(b.readUInt32BE(i + 20) / b.readUInt32BE(i + 16), version).toBeCloseTo(DURA, 1);
    }
  });
});

describe("imagen al compartir las páginas de servicio", () => {
  it("woodframe y tradicional tienen una imagen de 1200 × 630 que pesa poco", () => {
    expect(Object.keys(SHARE_IMAGES).sort()).toEqual(["/construccion-tradicional", "/woodframe"]);
    for (const { file, alt } of Object.values(SHARE_IMAGES)) {
      expect(file.startsWith("/images/compartir-")).toBe(true);
      expect(jpegSize(`public${file}`)).toEqual(SHARE_IMAGE_SIZE);
      expect(statSync(root(`public${file}`)).size).toBeLessThan(200_000);
      expect(alt.length).toBeGreaterThan(20);
    }
  });

  it("el encabezado lleva og:image y twitter:image con la dirección completa", () => {
    for (const [path, { file, alt }] of Object.entries(SHARE_IMAGES)) {
      const head = serviceHead(path, "Título", "Descripción", []);
      expect(meta(head, "og:image")).toBe(`${SITE_URL}${file}`);
      expect(meta(head, "twitter:image")).toBe(`${SITE_URL}${file}`);
      expect(meta(head, "og:image:width")).toBe("1200");
      expect(meta(head, "og:image:height")).toBe("630");
      expect(meta(head, "og:image:alt")).toBe(alt);
      expect(head.meta.filter((m) => m.property === "og:image")).toHaveLength(1);
    }
  });

  it("mobiliario y las demás páginas no llevan imagen todavía", () => {
    for (const path of ["/mobiliario", "/privacidad", "/aviso-legal"]) {
      const head = publicPageHead(path, "Título", "Descripción");
      expect(meta(head, "og:image")).toBe(undefined);
      expect(meta(head, "twitter:image")).toBe(undefined);
    }
  });

  it("las rutas de woodframe y tradicional usan serviceHead (que agrega la imagen)", () => {
    expect(read("src/routes/woodframe.tsx")).toContain('serviceHead("/woodframe"');
    expect(read("src/routes/construccion-tradicional.tsx")).toContain('serviceHead("/construccion-tradicional"');
  });
});

describe("tipografías en el propio sitio", () => {
  const css = read("src/styles.css");
  const rootRoute = read("src/routes/__root.tsx");

  it("Saira se declara con @font-face, con sus dos ejes, y el archivo existe (WOFF2)", () => {
    const bloque = /@font-face\s*{[^}]*font-family:\s*"Saira"[^}]*}/.exec(css)?.[0] ?? "";
    expect(bloque).toContain('url("/saira-latin.woff2") format("woff2")');
    expect(bloque).toContain("font-weight: 100 900");
    expect(bloque).toContain("font-stretch: 50% 125%");
    expect(bloque).toContain("font-display: swap");
    const bytes = readFileSync(root("public/saira-latin.woff2"));
    expect(bytes.subarray(0, 4).toString("latin1")).toBe("wOF2");
    expect(bytes.length).toBeLessThan(120_000);
  });

  it("la licencia que se publica es la de la fuente que se usa", () => {
    const licencia = read("public/fuentes-licencia.txt");
    expect(licencia).toContain("The Saira Project Authors");
    expect(licencia).toContain("SIL Open Font License");
  });

  it("la raíz precarga la tipografía y no pide nada a Google Fonts", () => {
    expect(rootRoute).toContain('href: "/saira-latin.woff2"');
    expect(rootRoute).not.toMatch(/googleapis|gstatic/);
    expect(css).not.toMatch(/googleapis|gstatic/);
  });

  it("la política de privacidad no dice que se usa Google Fonts", () => {
    const texto = privacySections({ address: "x", email: "x", whatsappLabel: "x" }).flatMap((b) => [...(b.paragraphs ?? []), ...(b.items ?? [])]).join("\n");
    expect(texto).not.toContain("Google Fonts");
    expect(texto).toContain("Lovable");
  });
});

describe("las imágenes que se nombran existen", () => {
  const falta = (url: string) => !existsSync(root(`public${url}`));
  const conMitad = (url: string) => [url, ...(responsive(url).srcSet ?? "").split(", ").filter(Boolean).map((x) => x.split(" ")[0]!)];

  it("la foto de cada obra, en sus dos tamaños", () => {
    expect(PROJECT_STORIES).toHaveLength(12);
    expect(PROJECT_STORIES.flatMap((o) => conMitad(o.photo)).filter(falta)).toEqual([]);
  });

  it("la ilustración de cada servicio, en sus dos tamaños", () => {
    const urls = SERVICE_LINKS.flatMap((s) => conMitad(s.image));
    expect(urls).toHaveLength(SERVICE_LINKS.length * 3);
    expect(urls.filter(falta)).toEqual([]);
  });

  it("cada entorno del diseñador, para el selector y para cuando no hay 3D", () => {
    const urls = ESCENARIOS.flatMap((e) => ([288, 720, 1440] as const).map((ancho) => fotoDeEntorno(e.id, ancho)));
    expect([...urls, fotoDeEntorno("liso", 288)].filter(falta)).toEqual([]);
  });

  it("todos los cuadros de la portada y sus capas, parada y acostada", () => {
    for (const formato of ["ancho", "alto"] as const) {
      const { [formato]: cuadros } = portada.cuadros;
      const { [formato]: respaldo } = portada.respaldo;
      for (const lista of [cuadros, respaldo]) {
        expect([...lista].sort((a, b) => a - b)).toEqual(lista);
        expect(lista.at(-1)).toBe(1000);
      }
      const urls = [
        ...cuadros.map((p) => `/portada/${formato}-${p}.avif`),
        // Los mismos momentos en WebP, para los navegadores que no abren AVIF.
        ...respaldo.map((p) => `/portada/${formato}-${p}.webp`),
        // Las capas: detrás de las letras el cielo y el monte, y adelante la casa, de día y de noche.
        ...["cielo-0", "casa-0", "casa-1000"].map((c) => `/portada/${formato}-${c}.webp`),
      ];
      expect(urls.filter(falta)).toEqual([]);
      expect(respaldo.every((p) => cuadros.includes(p))).toBe(true);
      // Ni un cuadro de más: lo que no está en la lista no se usa.
      const sobran = readdirSync(root("public/portada")).filter(
        (f) => f.startsWith(`${formato}-`) && !urls.includes(`/portada/${f}`),
      );
      expect(sobran).toEqual([]);
      // La secuencia entera pesa como un par de fotos grandes: se baja cuando la página ya cargó.
      const peso = cuadros.reduce(
        (suma, p) => suma + statSync(root(`public/portada/${formato}-${p}.avif`)).size,
        0,
      );
      expect(peso).toBeLessThan(4_500_000);
      // Lo que se ve primero no puede pesar más que una foto.
      expect(statSync(root(`public/portada/${formato}-casa-0.webp`)).size + statSync(root(`public/portada/${formato}-cielo-0.webp`)).size).toBeLessThan(260_000);
    }
  });
});

describe("plazos orientativos", () => {
  it("entran en la regla de 0 a 16 meses y crecen con la superficie", () => {
    for (const filas of Object.values(PLAZOS)) {
      for (const f of filas) {
        expect(f.desde).toBeGreaterThan(0);
        expect(f.hasta).toBeGreaterThan(f.desde);
        expect(f.hasta).toBeLessThanOrEqual(16);
      }
      expect(filas.map((f) => f.hasta)).toEqual([...filas.map((f) => f.hasta)].sort((a, b) => a - b));
    }
  });
});
