/**
 * Estado de «Desde fotos». Vive en memoria: ni las fotos ni la malla se guardan en el navegador ni en un servidor del sitio, y se
 * pierden al cerrar la página. Lo que queda es la casa armada, que es un diseño más.
 */
import { create } from "zustand";
import {
  MALLA_MAXIMA,
  fotosParaMalla,
  type AberturaVista,
  type AnalisisCasa,
  type CodigoDeError,
  type DatosCasa,
  type EstadoDeMalla,
  type Vista,
} from "@/config/fotosCasa";
import {
  analizarCasa,
  consultarMalla,
  crearMalla,
  descargarMalla,
  eliminarMalla,
  serviciosDeFotos,
} from "@/lib/casaDesdeFotos.functions";
import { prepararFoto, revisarArchivos, type FotoLista } from "@/lib/fotos";
import type { OpcionesCasa } from "./casaDesdeFotos";

export type FaseAnalisis = "inicio" | "enviando" | "listo" | "error";
export type FaseMalla =
  "inicio" | "enviando" | "en-cola" | "generando" | "bajando" | "lista" | "error";
/** Cómo se mira la malla en el visor: al lado de la casa editable, en su lugar o guardada. */
export type ModoMalla = "junto" | "sola" | "oculta";

type FotosCasa = {
  fotos: FotoLista[];
  preparando: number;
  problemas: string[];
  datos: DatosCasa;
  opciones: OpcionesCasa;
  /** `null` mientras se pregunta al servidor qué está configurado. */
  servicios: { analisis: boolean; malla: boolean } | null;
  fase: FaseAnalisis;
  error: CodigoDeError | null;
  /** Resultado del análisis; `null` con fase "listo" es la aproximación sin fotos. */
  analisis: AnalisisCasa | null;
  /** Fotos con las que se hizo el análisis, para avisar si cambiaron. */
  analizadas: string;
  malla: {
    fase: FaseMalla;
    progreso: number;
    adelante: number;
    error: CodigoDeError | null;
    /** El GLB, tal como llegó. */
    archivo: Blob | null;
    modo: ModoMalla;
    /** Cuartos de vuelta. */
    giro: number;
    escala: number;
    /** Aviso después de cancelar. */
    aviso: string | null;
  };
  iniciar: () => Promise<void>;
  agregar: (archivos: readonly File[]) => Promise<void>;
  quitar: (id: string) => void;
  ponerVista: (id: string, vista: Vista) => void;
  cerrarProblemas: () => void;
  ponerDatos: (d: Partial<DatosCasa>) => void;
  ponerOpciones: (o: Partial<OpcionesCasa>) => void;
  analizar: () => Promise<void>;
  cancelarAnalisis: () => void;
  aproximar: () => void;
  ponerAbertura: (i: number, cambio: Partial<AberturaVista> | null) => void;
  generarMalla: () => Promise<void>;
  cancelarMalla: () => void;
  verMalla: (v: Partial<Pick<FotosCasa["malla"], "modo" | "giro" | "escala">>) => void;
  mallaDanada: () => void;
  quitarMalla: () => void;
};

const MALLA_VACIA: FotosCasa["malla"] = {
  fase: "inicio",
  progreso: 0,
  adelante: 0,
  error: null,
  archivo: null,
  modo: "junto",
  giro: 0,
  escala: 1,
  aviso: null,
};

/** Tamaño de la malla (1 = el ancho de la casa) si está a la vista al lado de la casa; 0 si no. */
export const mallaAlLado = ({ malla }: Pick<FotosCasa, "malla">) =>
  malla.fase === "lista" && malla.modo === "junto" ? malla.escala : 0;

/** Identifica un conjunto de fotos con sus vistas. */
export const firmaDeFotos = (fotos: readonly FotoLista[]) =>
  fotos.map((f) => `${f.id}:${f.vista}`).join("|");

const pausa = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((ok) => {
    const fin = () => {
      clearTimeout(t);
      signal?.removeEventListener("abort", fin);
      ok();
    };
    const t = setTimeout(fin, ms);
    signal?.addEventListener("abort", fin);
  });

/** El servicio no deja cancelar lo que ya empezó: se vuelve a pedir el borrado hasta que termine, mientras la página siga abierta. */
async function borrarCuandoSePueda(ficha: string) {
  for (let i = 0; i < 24; i++) {
    const r = await eliminarMalla({ data: { ficha } }).catch(() => null);
    if (r?.ok && r.borrada) return;
    await pausa(20_000);
  }
}

export const useFotosCasa = create<FotosCasa>((set, get) => {
  let corteAnalisis: AbortController | null = null,
    corteMalla: AbortController | null = null;
  const malla = (cambio: Partial<FotosCasa["malla"]>) =>
    set((s) => ({ malla: { ...s.malla, ...cambio } }));
  const formulario = (fotos: readonly FotoLista[]) => {
    const form = new FormData();
    for (const f of fotos) {
      form.append("foto", f.blob, `${f.vista}.jpg`);
      form.append("vista", f.vista);
    }
    form.append("datos", JSON.stringify(get().datos));
    return form;
  };
  return {
    fotos: [],
    preparando: 0,
    problemas: [],
    datos: {},
    opciones: { color: true, deck: true },
    servicios: null,
    fase: "inicio",
    error: null,
    analisis: null,
    analizadas: "",
    malla: MALLA_VACIA,

    iniciar: async () => {
      if (get().servicios) return;
      // Si no se puede preguntar, se deja probar: el servidor vuelve a comprobarlo en cada pedido.
      const servicios = await serviciosDeFotos().catch(() => ({ analisis: true, malla: false }));
      set({ servicios });
    },
    agregar: async (archivos) => {
      if (get().preparando || !archivos.length) return;
      set({ preparando: archivos.length, problemas: [] });
      const { buenos, problemas } = await revisarArchivos(archivos, get().fotos);
      for (const archivo of buenos) {
        try {
          const foto = await prepararFoto(
            archivo,
            get().fotos.map((f) => f.vista),
          );
          set((s) => ({ fotos: [...s.fotos, foto] }));
        } catch (e) {
          problemas.push(e instanceof Error ? e.message : `No se pudo abrir «${archivo.name}».`);
        }
      }
      set({ preparando: 0, problemas });
    },
    quitar: (id) => {
      const foto = get().fotos.find((f) => f.id === id);
      if (foto) URL.revokeObjectURL(foto.url);
      set((s) => ({ fotos: s.fotos.filter((f) => f.id !== id), problemas: [] }));
    },
    ponerVista: (id, vista) =>
      set((s) => ({ fotos: s.fotos.map((f) => (f.id === id ? { ...f, vista } : f)) })),
    cerrarProblemas: () => set({ problemas: [] }),
    ponerDatos: (d) => set((s) => ({ datos: { ...s.datos, ...d } })),
    ponerOpciones: (o) => set((s) => ({ opciones: { ...s.opciones, ...o } })),

    analizar: async () => {
      const { fotos, fase } = get();
      if (!fotos.length || fase === "enviando") return;
      const corte = new AbortController();
      corteAnalisis = corte;
      set({ fase: "enviando", error: null });
      try {
        const r = await analizarCasa({ data: formulario(fotos), signal: corte.signal });
        if (corte.signal.aborted) return;
        if (r.ok) set({ fase: "listo", analisis: r.analisis, analizadas: firmaDeFotos(fotos) });
        else set({ fase: "error", error: r.error });
      } catch {
        if (!corte.signal.aborted) set({ fase: "error", error: "conexion" });
      }
    },
    cancelarAnalisis: () => {
      corteAnalisis?.abort();
      // Si había un resultado anterior, se vuelve a él.
      set((s) => ({ fase: s.analisis ? "listo" : "inicio", error: null }));
    },
    aproximar: () => set({ fase: "listo", analisis: null, analizadas: "", error: null }),
    ponerAbertura: (i, cambio) =>
      set((s) =>
        s.analisis
          ? {
              analisis: {
                ...s.analisis,
                aberturas: cambio
                  ? s.analisis.aberturas.map((a, j) => (j === i ? { ...a, ...cambio } : a))
                  : s.analisis.aberturas.filter((_, j) => j !== i),
              },
            }
          : {},
      ),

    generarMalla: async () => {
      const { fotos } = get(),
        elegidas = fotosParaMalla(fotos.map((f) => f.vista)).map((i) => fotos[i]!);
      if (!elegidas.length || corteMalla) return;
      const corte = new AbortController();
      corteMalla = corte;
      let ficha: string | null = null;
      const fallar = (error: CodigoDeError) => {
        if (corte.signal.aborted) return;
        corteMalla = null;
        malla({ fase: "error", error });
      };
      malla({ ...MALLA_VACIA, fase: "enviando" });
      try {
        // El pedido no se corta aunque se cancele: hace falta la ficha para borrarlo del servicio.
        const pedido = await crearMalla({ data: formulario(elegidas) });
        if (!pedido.ok) return fallar(pedido.error);
        ficha = pedido.ficha;
        if (corte.signal.aborted) return void borrarCuandoSePueda(ficha);
        malla({ fase: "en-cola" });
        let fallas = 0,
          estado: EstadoDeMalla | null = null;
        while (estado?.fase !== "lista") {
          await pausa((estado?.esperar ?? 4) * 1000, corte.signal);
          if (corte.signal.aborted) return void borrarCuandoSePueda(ficha);
          const r = await consultarMalla({ data: { ficha } }).catch(() => null);
          if (corte.signal.aborted) return void borrarCuandoSePueda(ficha);
          if (r?.ok) {
            fallas = 0;
            estado = r.estado;
            if (estado.fase !== "lista")
              malla({ fase: estado.fase, progreso: estado.progreso, adelante: estado.adelante });
          } else if (r && r.error !== "tiempo" && r.error !== "ocupado") return fallar(r.error);
          // Un corte breve no tira abajo un trabajo que sigue en el servicio.
          else if (++fallas >= 6) return fallar("conexion");
        }
        malla({ fase: "bajando", progreso: 100 });
        const res = await descargarMalla({ data: { ficha } });
        if (corte.signal.aborted) return void borrarCuandoSePueda(ficha);
        if (!res.ok) {
          const cuerpo = (await res.json().catch(() => null)) as { error?: CodigoDeError } | null;
          return fallar(cuerpo?.error ?? "servicio");
        }
        const archivo = await res.blob(),
          firma = new TextDecoder().decode(await archivo.slice(0, 4).arrayBuffer());
        if (corte.signal.aborted) return void borrarCuandoSePueda(ficha);
        if (firma !== "glTF" || archivo.size > MALLA_MAXIMA) return fallar("archivo");
        corteMalla = null;
        malla({ fase: "lista", archivo });
        // Ya está en este equipo: no hace falta que siga en el servicio.
        void borrarCuandoSePueda(ficha);
      } catch {
        fallar("conexion");
      }
    },
    cancelarMalla: () => {
      if (!corteMalla) return;
      const empezada = get().malla.fase !== "enviando" && get().malla.fase !== "en-cola";
      corteMalla.abort();
      corteMalla = null;
      set({
        malla: {
          ...MALLA_VACIA,
          aviso: empezada
            ? "Cancelado. El servicio no permite frenar un modelo que ya empezó, así que ese intento se cobra igual; lo borramos apenas termine si dejás esta página abierta."
            : "Cancelado. Pedimos que se borre del servicio.",
        },
      });
    },
    verMalla: (v) => malla(v),
    mallaDanada: () => malla({ fase: "error", error: "archivo", archivo: null }),
    quitarMalla: () => set({ malla: MALLA_VACIA }),
  };
});
