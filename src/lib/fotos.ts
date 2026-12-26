import { LIMITES_FOTOS, tipoPorBytes, vistaSugerida, type Vista } from "@/config/fotosCasa";

/** Una foto lista para enviar: achicada, girada como se ve y sin los datos de la cámara (fecha, lugar, equipo). */
export type FotoLista = {
  id: string;
  nombre: string;
  /** Nombre y peso del original, para no cargar dos veces la misma. */
  huella: string;
  vista: Vista;
  blob: Blob;
  url: string;
};

const MB = 1024 * 1024;
const peso = (b: number) => `${Math.max(1, Math.round(b / MB))} MB`;

/** Qué archivos se aceptan y por qué no los demás. No abre las imágenes: eso lo hace `prepararFoto`. */
export async function revisarArchivos(
  archivos: readonly File[],
  yaCargadas: readonly Pick<FotoLista, "huella">[],
): Promise<{ buenos: File[]; problemas: string[] }> {
  const buenos: File[] = [],
    problemas: string[] = [],
    vistas = new Set(yaCargadas.map((f) => f.huella));
  let sobran = 0;
  for (const archivo of archivos) {
    if (vistas.has(huellaDe(archivo))) {
      problemas.push(`«${archivo.name}» ya está cargada.`);
      continue;
    }
    if (archivo.size > LIMITES_FOTOS.original) {
      problemas.push(
        `«${archivo.name}» pesa ${peso(archivo.size)}. El máximo es ${peso(LIMITES_FOTOS.original)}.`,
      );
      continue;
    }
    const cabeza = new Uint8Array(
      await archivo
        .slice(0, 16)
        .arrayBuffer()
        .catch(() => new ArrayBuffer(0)),
    );
    if (!tipoPorBytes(cabeza)) {
      problemas.push(
        /\.hei[cf]$/i.test(archivo.name)
          ? `«${archivo.name}» es una foto HEIC de iPhone. Guardala como JPG y volvé a subirla.`
          : `«${archivo.name}» no es una imagen JPG, PNG o WebP.`,
      );
      continue;
    }
    if (yaCargadas.length + buenos.length >= LIMITES_FOTOS.cantidad) {
      sobran++;
      continue;
    }
    vistas.add(huellaDe(archivo));
    buenos.push(archivo);
  }
  if (sobran)
    problemas.push(
      `Entran hasta ${LIMITES_FOTOS.cantidad} fotos: ${sobran === 1 ? "una quedó" : `${sobran} quedaron`} afuera.`,
    );
  return { buenos, problemas };
}

const huellaDe = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;

/** Medidas de la foto enviada: el lado mayor no pasa de `ladoEnviado`. */
export function medidasDeEnvio(ancho: number, alto: number) {
  const k = Math.min(1, LIMITES_FOTOS.ladoEnviado / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * k)), alto: Math.max(1, Math.round(alto * k)) };
}

/** Abre la foto y la vuelve a guardar en JPG. Tira un error con el texto para mostrar si no sirve. */
export async function prepararFoto(archivo: File, usadas: readonly Vista[]): Promise<FotoLista> {
  let imagen: ImageBitmap;
  try {
    imagen = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`«${archivo.name}» está dañada o no se pudo abrir.`);
  }
  try {
    if (Math.min(imagen.width, imagen.height) < LIMITES_FOTOS.ladoMinimo)
      throw new Error(
        `«${archivo.name}» es muy chica (${imagen.width} × ${imagen.height}). Hacen falta al menos ${LIMITES_FOTOS.ladoMinimo} píxeles por lado.`,
      );
    const { ancho, alto } = medidasDeEnvio(imagen.width, imagen.height),
      lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext("2d");
    if (!ctx) throw new Error("Este navegador no pudo preparar la foto.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(imagen, 0, 0, ancho, alto);
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", 0.86));
    lienzo.width = lienzo.height = 0;
    if (!blob) throw new Error(`No se pudo preparar «${archivo.name}».`);
    return {
      id: crypto.randomUUID(),
      nombre: archivo.name,
      huella: huellaDe(archivo),
      vista: vistaSugerida(usadas),
      blob,
      url: URL.createObjectURL(blob),
    };
  } finally {
    imagen.close();
  }
}
