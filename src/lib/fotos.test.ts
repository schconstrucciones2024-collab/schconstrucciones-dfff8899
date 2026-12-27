import { describe, expect, it } from "vitest";
import { LIMITES_FOTOS } from "@/config/fotosCasa";
import { medidasDeEnvio, revisarArchivos } from "./fotos";

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1]);
/** jsdom no trae Blob.arrayBuffer: se arma lo que usa la revisión. */
const archivo = (name: string, bytes: Uint8Array = JPG, size = bytes.length) =>
  ({
    name,
    size,
    lastModified: 1,
    slice: () => ({ arrayBuffer: async () => bytes.slice().buffer }),
  }) as unknown as File;

describe("revisión de archivos", () => {
  it("separa las que sirven y explica las demás", async () => {
    const { buenos, problemas } = await revisarArchivos(
      [
        archivo("frente.jpg"),
        archivo("frente.jpg"),
        archivo("enorme.jpg", JPG, LIMITES_FOTOS.original + 1),
        archivo("IMG_1.HEIC", new Uint8Array(16)),
        archivo("plano.pdf", new TextEncoder().encode("%PDF-1.7 ......")),
      ],
      [],
    );
    expect(buenos.map((f) => f.name)).toEqual(["frente.jpg"]);
    expect(problemas).toHaveLength(4);
    expect(problemas.join(" ")).toMatch(/ya está cargada.*máximo es 20 MB.*HEIC.*plano\.pdf/);
  });
  it("no pasa de la cantidad máxima, contando las cargadas", async () => {
    const cargadas = Array.from({ length: LIMITES_FOTOS.cantidad - 1 }, (_, i) => ({
      huella: `a${i}`,
    }));
    const { buenos, problemas } = await revisarArchivos(
      [1, 2, 3].map((i) => archivo(`${i}.jpg`)),
      cargadas,
    );
    expect(buenos).toHaveLength(1);
    expect(problemas[0]).toContain("2 quedaron");
  });
  it("achica sin deformar y no agranda", () => {
    expect(medidasDeEnvio(4000, 3000)).toEqual({ ancho: 1600, alto: 1200 });
    expect(medidasDeEnvio(800, 600)).toEqual({ ancho: 800, alto: 600 });
  });
});
