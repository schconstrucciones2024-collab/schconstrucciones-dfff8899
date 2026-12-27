import { describe, expect, it } from "vitest";
import {
  ANALISIS_JSON_SCHEMA,
  FACHADAS,
  analisisSchema,
  type AnalisisCasa,
  type DatosCasa,
} from "@/config/fotosCasa";
import { bounds, exteriorSegments, polygonArea } from "@/config/geometry";
import { OPENINGS_CATALOG } from "@/config/openingsCatalog";
import {
  analisisSinFotos,
  armarCasa,
  contornoDe,
  fachadaDe,
  tipoDeCatalogo,
} from "./casaDesdeFotos";
import {
  decodeDesign,
  encodeDesign,
  initialConfig,
  useConfigurator,
  validateOpening,
} from "./useConfigurator";

const actual = initialConfig();
/** Análisis de prueba, escrito a mano: no sale de ningún servicio. */
const analisis = (cambios: Partial<AnalisisCasa> = {}): AnalisisCasa => ({
  ...analisisSinFotos({}),
  resumen: "Casa de prueba",
  fotos: [{ numero: 1, vista: "frente", calidad: "buena", nota: "" }],
  ancho: { metros: 9, confianza: "media", base: "puerta de 2,05 m" },
  fondo: { metros: 6, confianza: "baja", base: "" },
  plantas: { cantidad: 1, confianza: "alta" },
  techo: {
    tipo: "dos",
    cumbrera: "perpendicular",
    ladoAlto: "frente",
    pendiente: 32,
    alero: 0.4,
    confianza: "alta",
  },
  exterior: { material: "siding", color: "#8a9a86", confianza: "alta" },
  base: { tipo: "pilotes", altura: 0.6, confianza: "media" },
  aberturas: [
    {
      fachada: "frente",
      planta: 0,
      tipo: "puerta",
      posicion: 0.5,
      ancho: 0.9,
      alto: 2.05,
      confianza: "alta",
    },
    {
      fachada: "frente",
      planta: 0,
      tipo: "ventana",
      posicion: 0.15,
      ancho: 1.5,
      alto: 1.2,
      confianza: "alta",
    },
  ],
  ...cambios,
});
const armar = (a: AnalisisCasa | null, d: DatosCasa = {}) => armarCasa(actual, a, d, ["frente"]);
const renglon = (r: ReturnType<typeof armar>, campo: string) =>
  r.informe.renglones.find((v) => v.campo === campo);
/** Dónde quedó una abertura (x, z). */
const punto = (c: ReturnType<typeof armar>["config"], i: number) => {
  const o = c.openings.find((v) => v.id === `foto-${i}`)!,
    m = exteriorSegments(c.contour).find((v) => v.id === o.wall)!,
    largo = Math.hypot(m.b.x - m.a.x, m.b.z - m.a.z),
    t = (o.offset + largo / 2) / largo;
  return {
    x: m.a.x + (m.b.x - m.a.x) * t,
    z: m.a.z + (m.b.z - m.a.z) * t,
    o,
    fachada: fachadaDe(m, c.contour),
  };
};

describe("contornos", () => {
  it("el borde 2 mira al frente en todas las formas y los cuatro lados tienen muros", () => {
    for (const esquina of [
      "ninguna",
      "frente-izquierda",
      "frente-derecha",
      "fondo-izquierda",
      "fondo-derecha",
    ] as const) {
      const c = contornoDe(10, 8, { esquina, w: 4, d: 3 }),
        muros = exteriorSegments(c);
      expect(fachadaDe(muros[2]!, c), esquina).toBe("frente");
      expect(new Set(muros.map((m) => fachadaDe(m, c)))).toEqual(new Set(FACHADAS));
      expect(polygonArea(c)).toBeCloseTo(esquina === "ninguna" ? 80 : 68);
      expect(bounds(c).width).toBeCloseTo(10);
    }
  });
});

describe("casa armada desde un análisis", () => {
  it("usa medidas, techo, color y aberturas detectadas", () => {
    const { config } = armar(analisis());
    expect(bounds(config.contour)).toMatchObject({ width: 9, depth: 6 });
    expect(config).toMatchObject({
      roofType: "dos",
      roofDirection: "x",
      roofPitch: 32,
      floors: 1,
      pileHeight: 0.6,
    });
    expect(config.paint).toMatchObject({
      enabled: true,
      interior: false,
      exteriorColor: "#8a9a86",
    });
    expect(punto(config, 0)).toMatchObject({ fachada: "frente", o: { type: "entrada" } });
    expect(punto(config, 1).o.type).toBe("ventanaGrande");
  });

  it("izquierda y derecha son las de quien mira cada fachada desde afuera", () => {
    const lado = (fachada: (typeof FACHADAS)[number]) =>
      punto(
        armar(
          analisis({
            aberturas: [
              {
                fachada,
                planta: 0,
                tipo: "ventana",
                posicion: 0.2,
                ancho: 0.8,
                alto: 1,
                confianza: "alta",
              },
            ],
          }),
        ).config,
        0,
      );
    expect(lado("frente").x).toBeLessThan(-1);
    expect(lado("fondo").x).toBeGreaterThan(1);
    // En el lateral derecho, el frente de la casa queda a la izquierda de quien mira; en el izquierdo, a la derecha.
    expect(lado("derecha").z).toBeGreaterThan(0.5);
    expect(lado("izquierda").z).toBeLessThan(-0.5);
    for (const f of FACHADAS) expect(lado(f).fachada).toBe(f);
  });

  it("los datos de la persona mandan y una sola medida corrige la escala de la otra", () => {
    const r = armar(analisis(), { ancho: 12, techo: "una", pendiente: 12 });
    expect(bounds(r.config.contour)).toMatchObject({ width: 12, depth: 8 });
    expect(r.config).toMatchObject({ roofType: "una", roofPitch: 12 });
    expect(renglon(r, "Ancho del frente")).toMatchObject({ origen: "aportado", valor: "12 m" });
    expect(renglon(r, "Fondo")).toMatchObject({
      origen: "supuesto",
      nota: "Calculado a partir de la medida que diste",
    });
    const porSuperficie = armar(analisis(), { superficie: 120, plantas: 2 });
    expect(porSuperficie.config.m2).toBeCloseTo(120, -1);
    expect(renglon(porSuperficie, "Superficie")?.origen).toBe("aportado");
  });

  it("una medida sacada de las fotos es una estimación, y una que no entra en el diseñador lo dice", () => {
    const a = analisis({ ancho: { metros: 9, confianza: "alta", base: "La puerta" } });
    expect(renglon(armar(a), "Ancho del frente")).toMatchObject({
      origen: "estimado",
      confianza: "alta",
      nota: "La puerta",
    });
    expect(renglon(armar(a, { ancho: 60, fondo: 60 }), "Ancho del frente")?.nota).toContain(
      "Escribiste 60 m",
    );
    // Tres datos que se contradicen: manda el ancho y el fondo, y la superficie avisa.
    expect(
      renglon(armar(a, { ancho: 8, fondo: 6, superficie: 200, plantas: 1 }), "Superficie"),
    ).toMatchObject({ valor: "48 m²", nota: expect.stringContaining("Escribiste 200 m²") });
  });

  it("dice qué se supuso y no presenta como visto lo que no aparece", () => {
    const r = armar(analisis());
    expect(renglon(r, "Aberturas del frente")?.origen).toBe("visto");
    expect(renglon(r, "Aberturas del fondo")?.origen).toBe("supuesto");
    expect(new Set(r.informe.renglones.map((x) => x.campo)).size).toBe(r.informe.renglones.length);
    expect(r.informe.supuesto).toEqual(
      expect.arrayContaining([
        "Lateral derecho",
        "Fondo",
        "Lateral izquierdo",
        "Distribución interior",
      ]),
    );
    expect(r.informe.sugerencias.join()).toContain("fondo");
    expect(renglon(r, "Dormitorios")?.origen).toBe("supuesto");
    // lo que da la persona no hace pasar por dado lo que no dio
    const conDato = armar(analisis(), { dormitorios: 2 });
    expect(renglon(conDato, "Dormitorios")?.origen).toBe("aportado");
    expect(renglon(conDato, "Baños")?.origen).toBe("supuesto");
  });

  it("un lado que se vio sin aberturas queda sin aberturas", () => {
    const { config } = armar(
      analisis({
        fotos: ["frente", "fondo"].map((vista, i) => ({
          numero: i + 1,
          vista: vista as "frente",
          calidad: "buena" as const,
          nota: "",
        })),
      }),
    );
    const fondo = exteriorSegments(config.contour)
      .filter((m) => fachadaDe(m, config.contour) === "fondo")
      .map((m) => m.id);
    expect(config.openings.filter((o) => fondo.includes(o.wall))).toEqual([]);
  });

  it("avisa lo que el diseñador no puede dibujar", () => {
    const r = armar(
      analisis({
        techo: { ...analisis().techo, tipo: "cuatro" },
        exterior: { material: "ladrillo", color: "rojo", confianza: "alta" },
      }),
    );
    expect(r.config).toMatchObject({ roofType: "dos", finish: "esencial" });
    expect(r.config.paint.enabled).toBe(false);
    expect(r.informe.ajustes.join()).toContain("cuatro aguas");
  });

  it("la escalera de acceso va a la puerta y la mesada no la tapa", () => {
    const { config } = armar(analisis());
    const puerta = config.openings.find((o) => o.id === "foto-0")!,
      cocina = config.counters.find((v) => v.kind === "cocina")!;
    expect(config.stairs.find((s) => s.exterior)).toMatchObject({
      wall: puerta.wall,
      offset: puerta.offset,
    });
    expect(Math.abs(cocina.x - punto(config, 0).x)).toBeGreaterThan(cocina.length / 2 + 0.5);
  });

  it("sin análisis arma una aproximación y no dice que miró las fotos", () => {
    const r = armar(null, { ancho: 8, fondo: 7, dormitorios: 2 });
    expect(r.informe.conFotos).toBe(false);
    expect(r.informe.renglones.some((v) => v.origen === "visto" || v.confianza)).toBe(false);
    expect(bounds(r.config.contour)).toMatchObject({ width: 8, depth: 7 });
  });

  it("es una edición más del diseñador: se aplica, se edita y se deshace", () => {
    const { config } = armar(analisis()),
      antes = useConfigurator.getState().config;
    useConfigurator.getState().replaceDesign(config);
    expect(useConfigurator.getState().error).toBeNull();
    expect(useConfigurator.getState().config.contour).toEqual(config.contour);
    useConfigurator.getState().update({ roofPitch: 15 });
    expect(useConfigurator.getState().config.roofPitch).toBe(15);
    useConfigurator.getState().undo();
    useConfigurator.getState().undo();
    expect(useConfigurator.getState().config).toEqual(antes);
  });
});

it("elige el tipo de abertura más parecido", () => {
  expect(tipoDeCatalogo({ tipo: "puerta", ancho: 0.9, alto: 2 })).toBe("entrada");
  expect(tipoDeCatalogo({ tipo: "puerta", ancho: 2, alto: 2 })).toBe("ventanal");
  expect(tipoDeCatalogo({ tipo: "ventana", ancho: 0.7, alto: 1 })).toBe("ventana");
  expect(tipoDeCatalogo({ tipo: "ventana", ancho: 1.4, alto: 0.5 })).toBe("ventanaCocina");
});

it("cualquier análisis válido da un diseño que se guarda y se vuelve a abrir", () => {
  let semilla = Number(process.env.SEMILLA ?? 7);
  const azar = () => (semilla = (semilla * 48271) % 2147483647) / 2147483647,
    uno = <T>(v: readonly T[]) => v[Math.floor(azar() * v.length)]!;
  for (let i = 0; i < 24; i++) {
    const a = analisis({
      huella: {
        forma: uno(["rectangular", "L", "otra"] as const),
        esquinaVacia: uno([
          "ninguna",
          "frente-izquierda",
          "frente-derecha",
          "fondo-izquierda",
          "fondo-derecha",
        ] as const),
        vacioAncho: azar(),
        vacioFondo: azar(),
        confianza: "media",
      },
      ancho: { metros: 1 + azar() * 40, confianza: "media", base: "" },
      fondo: { metros: 1 + azar() * 30, confianza: "media", base: "" },
      plantas: { cantidad: Math.floor(azar() * 4), confianza: "media" },
      techo: {
        tipo: uno(["una", "dos", "cuatro", "plano"] as const),
        cumbrera: uno(["paralela", "perpendicular"] as const),
        ladoAlto: uno(FACHADAS),
        pendiente: azar() * 75,
        alero: azar() * 3,
        confianza: "media",
      },
      exterior: {
        material: uno(["siding", "madera", "revoque", "ladrillo", "hormigon", "otro"] as const),
        color: uno(["#abc", "", "gris"]),
        confianza: "media",
      },
      base: {
        tipo: uno(["pilotes", "platea", "no-se-ve"] as const),
        altura: azar() * 4,
        confianza: "media",
      },
      interior: {
        dormitorios: Math.floor(azar() * 9),
        banos: Math.floor(azar() * 6),
        confianza: "media",
      },
      deck: { hay: azar() > 0.5, techado: azar() > 0.5, profundidad: azar() * 12 },
      aberturas: Array.from({ length: Math.floor(azar() * 14) }, () => ({
        fachada: uno(FACHADAS),
        planta: Math.floor(azar() * 3),
        tipo: uno(["puerta", "ventana", "ventanal", "ventana-apaisada"] as const),
        posicion: azar(),
        ancho: 0.4 + azar() * 4,
        alto: 0.4 + azar() * 2,
        confianza: uno(["alta", "media", "baja"] as const),
      })),
    });
    const { config } = armar(a);
    expect(decodeDesign(encodeDesign(config)), `caso ${i}`).not.toBeNull();
    for (const o of config.openings) expect(validateOpening(config, o)).toBeNull();
    expect(config.openings.every((o) => o.type in OPENINGS_CATALOG)).toBe(true);
    useConfigurator.getState().replaceDesign(config);
    expect(useConfigurator.getState().error, `caso ${i}`).toBeNull();
  }
});

it("el JSON Schema que recibe el modelo pide lo mismo que valida el sitio", () => {
  type Nodo = {
    type?: string;
    properties?: Record<string, Nodo>;
    required?: string[];
    items?: Nodo;
    enum?: string[];
    additionalProperties?: boolean;
  };
  // Un ejemplo hecho a partir del JSON Schema tiene que pasar la validación, y no puede faltar ni sobrar ningún campo.
  const ejemplo = (n: Nodo): unknown => {
    if (n.type === "object") {
      expect(n.additionalProperties).toBe(false);
      expect(n.required).toEqual(Object.keys(n.properties!));
      return Object.fromEntries(Object.entries(n.properties!).map(([k, v]) => [k, ejemplo(v)]));
    }
    if (n.type === "array") return [ejemplo(n.items!)];
    if (n.type === "boolean") return true;
    if (n.type === "string") return n.enum?.[0] ?? "texto";
    return 1;
  };
  const dato = ejemplo(ANALISIS_JSON_SCHEMA as Nodo);
  expect(analisisSchema.parse(dato)).toEqual(dato);
});
