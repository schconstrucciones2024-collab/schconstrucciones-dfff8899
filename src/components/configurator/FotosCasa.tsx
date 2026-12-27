import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  AlertTriangle,
  Box,
  Camera,
  Check,
  CircleHelp,
  Eye,
  ImagePlus,
  Ruler,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { Barras } from "@/components/sitio/Barras";
import { Button } from "@/components/ui/button";
import {
  ERRORES,
  FACHADAS,
  LIMITES_FOTOS,
  NOMBRE_TECHO,
  NOMBRE_VISTA,
  TIPOS_DE_FOTO,
  TIPOS_DE_TECHO,
  VISTAS,
  fotosParaMalla,
  type AberturaVista,
  type CodigoDeError,
  type DatosCasa,
  type Vista,
} from "@/config/fotosCasa";
import { LEGAL_PAGES } from "@/config/legal";
import { OPENINGS_CATALOG } from "@/config/openingsCatalog";
import { medida } from "@/lib/texto";
import {
  armarCasa,
  tipoDeCatalogo,
  vistaReconocida,
  type CasaArmada,
  type Origen,
} from "@/store/casaDesdeFotos";
import { useConfigurator } from "@/store/useConfigurator";
import { useEntorno } from "@/store/useEntorno";
import { firmaDeFotos, useFotosCasa } from "@/store/useFotosCasa";
import { PlanPreview } from "./PlanPreview";
import "./fotosCasa.css";

const CONSEJOS = [
  "La casa completa, de esquina a esquina y con el techo.",
  "Una foto por lado: frente, laterales y fondo. Sirve sumar una de cada esquina.",
  "De día, con luz pareja y sin sol de frente.",
  "Sin autos, ropa tendida ni plantas que tapen puertas y ventanas.",
  "A la altura de los ojos y sin gran angular, que deforma las medidas.",
];

const chico = "min-h-11 px-3 text-xs";

/** Al quitar algo de una lista, el foco pasa a lo que quedó en su lugar (o a `sino`): con teclado no se pierde el lugar. */
function enfocarSiguiente(
  lista: RefObject<HTMLElement | null>,
  i: number,
  sino?: RefObject<HTMLElement | null>,
) {
  requestAnimationFrame(() => {
    const botones = lista.current?.querySelectorAll<HTMLButtonElement>("[data-quitar]") ?? [];
    (botones[Math.min(i, botones.length - 1)] ?? sino?.current)?.focus();
  });
}

function Problema({
  codigo,
  onReintentar,
  children,
}: {
  codigo: CodigoDeError;
  onReintentar: () => void;
  children?: ReactNode;
}) {
  const { texto, reintentar } = ERRORES[codigo];
  return (
    <div role="alert" className="fotos-aviso fotos-aviso--error">
      <AlertTriangle aria-hidden="true" />
      <div>
        <p>{texto}</p>
        <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
          {reintentar && (
            <Button type="button" variant="outline" className={chico} onClick={onReintentar}>
              <RotateCcw aria-hidden="true" />
              Reintentar
            </Button>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── 1. Fotos ─────────────────────────── */

function Fotos() {
  const {
    fotos,
    preparando,
    problemas,
    fase,
    analisis,
    agregar,
    quitar,
    ponerVista,
    cerrarProblemas,
  } = useFotosCasa();
  const [encima, setEncima] = useState(false),
    entrada = useRef<HTMLInputElement>(null),
    lista = useRef<HTMLUListElement>(null),
    ayuda = useId(),
    ocupado = fase === "enviando",
    lleno = fotos.length >= LIMITES_FOTOS.cantidad,
    faltan = FACHADAS.filter((v) => !fotos.some((f) => f.vista === v));
  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setEncima(false);
    if (!ocupado) void agregar([...e.dataTransfer.files]);
  };
  // Una foto soltada fuera del recuadro no tiene que abrirse en el navegador: se perdería lo cargado.
  useEffect(() => {
    const frenar = (e: globalThis.DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    window.addEventListener("dragover", frenar);
    window.addEventListener("drop", frenar);
    return () => {
      window.removeEventListener("dragover", frenar);
      window.removeEventListener("drop", frenar);
    };
  }, []);
  return (
    <section aria-labelledby="fotos-1">
      <h3 id="fotos-1" className="titulo-3">
        Fotos de la casa
      </h3>
      <label
        className="fotos-soltar"
        data-encima={encima || undefined}
        data-apagado={ocupado || lleno || preparando > 0 || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={soltar}
      >
        <ImagePlus aria-hidden="true" />
        <span>
          <b>{lleno ? "Ya cargaste todas las que entran" : "Elegí las fotos o arrastralas acá"}</b>
          <span id={ayuda}>
            JPG, PNG o WebP, hasta {LIMITES_FOTOS.original / 1024 / 1024} MB cada una y{" "}
            {LIMITES_FOTOS.cantidad} en total.
          </span>
        </span>
        <input
          ref={entrada}
          type="file"
          multiple
          accept={TIPOS_DE_FOTO.join(",")}
          aria-label="Elegir fotos de la casa"
          aria-describedby={ayuda}
          disabled={ocupado || lleno || preparando > 0}
          onChange={(e) => {
            void agregar([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </label>
      <p role="status" className="sr-only">
        {preparando
          ? "Preparando fotos"
          : `${fotos.length} de ${LIMITES_FOTOS.cantidad} fotos cargadas`}
      </p>
      {preparando > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">Preparando las fotos…</p>
      )}
      {problemas.length > 0 && (
        <div role="alert" className="fotos-aviso fotos-aviso--error">
          <AlertTriangle aria-hidden="true" />
          <ul className="flex-1">
            {problemas.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <button
            type="button"
            aria-label="Cerrar aviso"
            className="fotos-cerrar"
            onClick={cerrarProblemas}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      )}
      {fotos.length > 0 && (
        <ul ref={lista} className="fotos-lista">
          {fotos.map((f, i) => {
            const vista = vistaReconocida(analisis, i);
            return (
              <li key={f.id}>
                <figure>
                  <img src={f.url} alt={`Foto ${i + 1}: ${f.nombre}`} />
                  <button
                    type="button"
                    data-quitar
                    aria-label={`Quitar la foto ${i + 1}, ${f.nombre}`}
                    title="Quitar"
                    disabled={ocupado}
                    onClick={() => {
                      quitar(f.id);
                      enfocarSiguiente(lista, i, entrada);
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                </figure>
                <label>
                  <span className="sr-only">Qué muestra la foto {i + 1}</span>
                  <select
                    className="config-input"
                    value={f.vista}
                    disabled={ocupado}
                    onChange={(e) => ponerVista(f.id, e.target.value as Vista)}
                  >
                    {VISTAS.map((v) => (
                      <option key={v} value={v}>
                        {NOMBRE_VISTA[v]}
                      </option>
                    ))}
                  </select>
                </label>
                {vista && vista !== f.vista && (
                  <p className="mt-1 text-xs text-alerta">
                    Parece: {NOMBRE_VISTA[vista].toLowerCase()}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-sm leading-6 text-muted-foreground">
        {fotos.length === 0
          ? "Con una foto del frente alcanza para empezar. Cada lado que sumes deja menos para suponer."
          : faltan.length
            ? `Falta ver: ${faltan.map((v) => NOMBRE_VISTA[v].toLowerCase()).join(", ")}. Lo que no se vea queda supuesto.`
            : "Están los cuatro lados. Izquierda y derecha son las de quien mira la casa de frente."}
      </p>
      <details className="fotos-mas" open={fotos.length === 0 || undefined}>
        <summary>
          <Camera aria-hidden="true" />
          Cómo sacar buenas fotos
        </summary>
        <ul className="fotos-consejos">
          {CONSEJOS.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/* ─────────────────────────── 2. Datos ─────────────────────────── */

type Numerico = "ancho" | "fondo" | "superficie" | "puerta" | "pendiente";
/** Campo de número que acepta coma. Se aplica al salir del campo o con Enter; fuera de rango lo dice y no se usa. */
function Campo({
  nombre,
  etiqueta,
  unidad,
  min,
  max,
  ejemplo,
}: {
  nombre: Numerico;
  etiqueta: string;
  unidad: string;
  min: number;
  max: number;
  ejemplo?: string;
}) {
  const valor = useFotosCasa((s) => s.datos[nombre]),
    ponerDatos = useFotosCasa((s) => s.ponerDatos),
    [texto, setTexto] = useState(valor === undefined ? "" : medida(valor)),
    [mal, setMal] = useState(false),
    id = useId();
  useEffect(() => {
    if (valor !== undefined) setTexto(medida(valor));
  }, [valor]);
  const aplicar = () => {
    const limpio = texto.trim().replace(",", "."),
      n = Number(limpio),
      sirve = limpio === "" || (Number.isFinite(n) && n >= min && n <= max);
    setMal(!sirve);
    const nuevo = sirve && limpio !== "" ? n : undefined;
    if (nuevo !== valor) ponerDatos({ [nombre]: nuevo });
  };
  return (
    <div>
      <label htmlFor={id}>{etiqueta}</label>
      <div className="fotos-campo">
        <input
          id={id}
          className="config-input"
          inputMode="decimal"
          autoComplete="off"
          placeholder={ejemplo}
          value={texto}
          aria-invalid={mal || undefined}
          aria-describedby={`${id}-u${mal ? ` ${id}-e` : ""}`}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={aplicar}
          onKeyDown={(e) => {
            if (e.key === "Enter") aplicar();
          }}
        />
        <span id={`${id}-u`}>{unidad}</span>
      </div>
      {mal && (
        <p id={`${id}-e`} className="mt-1 text-xs text-destructive">
          Entre {medida(min)} y {medida(max)} {unidad}.
        </p>
      )}
    </div>
  );
}
function Opcion<K extends "plantas" | "techo" | "dormitorios" | "banos">({
  nombre,
  etiqueta,
  opciones,
}: {
  nombre: K;
  etiqueta: string;
  opciones: { valor: NonNullable<DatosCasa[K]>; texto: string }[];
}) {
  const valor = useFotosCasa((s) => s.datos[nombre]),
    ponerDatos = useFotosCasa((s) => s.ponerDatos),
    id = useId();
  return (
    <div>
      <label htmlFor={id}>{etiqueta}</label>
      <select
        id={id}
        className="config-input"
        value={valor ?? ""}
        onChange={(e) =>
          ponerDatos({ [nombre]: opciones.find((o) => String(o.valor) === e.target.value)?.valor })
        }
      >
        <option value="">No sé</option>
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    </div>
  );
}
const hasta = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ valor: i + 1, texto: String(i + 1) }));

function Datos() {
  const notas = useFotosCasa((s) => s.datos.notas),
    ponerDatos = useFotosCasa((s) => s.ponerDatos),
    id = useId();
  return (
    <section aria-labelledby="fotos-2">
      <h3 id="fotos-2" className="titulo-3">
        Lo que ya sabés
      </h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Es opcional, pero una sola medida real corrige la escala de toda la casa. Las fotos no dicen
        cuánto mide.
      </p>
      <div className="fotos-datos">
        <Campo
          nombre="ancho"
          etiqueta="Ancho del frente"
          unidad="m"
          min={2}
          max={60}
          ejemplo="8,5"
        />
        <Campo nombre="fondo" etiqueta="Fondo" unidad="m" min={2} max={60} ejemplo="6" />
        <Opcion nombre="plantas" etiqueta="Plantas" opciones={hasta(3)} />
        <Opcion
          nombre="techo"
          etiqueta="Techo"
          opciones={TIPOS_DE_TECHO.map((t) => ({ valor: t, texto: NOMBRE_TECHO[t] }))}
        />
      </div>
      <details className="fotos-mas">
        <summary>
          <Ruler aria-hidden="true" />
          Más datos
        </summary>
        <div className="fotos-datos">
          <Campo nombre="superficie" etiqueta="Superficie total" unidad="m²" min={10} max={500} />
          <Campo
            nombre="puerta"
            etiqueta="Alto de la puerta de entrada"
            unidad="m"
            min={1.6}
            max={3.5}
            ejemplo="2,05"
          />
          <Campo nombre="pendiente" etiqueta="Pendiente del techo" unidad="°" min={5} max={40} />
          <Opcion nombre="dormitorios" etiqueta="Dormitorios" opciones={hasta(6)} />
          <Opcion nombre="banos" etiqueta="Baños" opciones={hasta(4)} />
        </div>
        <label htmlFor={id} className="mt-4 block text-sm">
          Otros datos útiles
        </label>
        <textarea
          id={id}
          className="config-input mt-2"
          rows={3}
          maxLength={500}
          defaultValue={notas}
          placeholder="Por ejemplo: el garaje de la derecha no va"
          onBlur={(e) => ponerDatos({ notas: e.target.value.trim() || undefined })}
        />
      </details>
    </section>
  );
}

/* ─────────────────────────── 3. Generar ─────────────────────────── */

/** Tiempo que lleva el pedido, para que se note que sigue. */
function Reloj() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="cifras" aria-hidden="true">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </span>
  );
}

function Generar() {
  const s = useFotosCasa(),
    sinIa = s.servicios?.analisis === false,
    cambiaron = s.fase === "listo" && s.analisis !== null && s.analizadas !== firmaDeFotos(s.fotos);
  if (s.fase === "enviando")
    return (
      <div className="fotos-marcha">
        <p role="status">
          <b>Analizando las fotos</b>
          <Reloj />
        </p>
        <div className="fotos-barra" aria-hidden="true" />
        <p className="text-sm leading-6 text-muted-foreground">
          La IA mide proporciones y busca techo, puertas y ventanas. Puede tardar uno o dos minutos.
        </p>
        <Button type="button" variant="outline" className="min-h-11" onClick={s.cancelarAnalisis}>
          Cancelar
        </Button>
      </div>
    );
  return (
    <div className="fotos-marcha">
      {sinIa ? (
        <div className="fotos-aviso">
          <CircleHelp aria-hidden="true" />
          <p>
            {ERRORES["sin-configurar"].texto} Podés armar una aproximación con los datos que
            escribas.
          </p>
        </div>
      ) : (
        <>
          {s.error && <Problema codigo={s.error} onReintentar={() => void s.analizar()} />}
          <Button
            type="button"
            variant={s.analisis && !cambiaron ? "outline" : "default"}
            className="min-h-13 w-full text-base"
            disabled={!s.fotos.length || s.preparando > 0}
            onClick={() => void s.analizar()}
          >
            {s.analisis ? "Volver a analizar las fotos" : "Crear la casa desde las fotos"}
            <Barras />
          </Button>
          {cambiaron && (
            <p className="text-sm text-alerta">
              Cambiaste las fotos: volvé a analizarlas para actualizar la casa.
            </p>
          )}
          <p className="text-xs leading-5 text-muted-foreground">
            Al tocar el botón, las fotos y los datos se envían a un servicio de inteligencia
            artificial (OpenAI, a través de Lovable). Antes se achican y se les quitan los datos de
            la cámara, como el lugar. Este sitio no las guarda.{" "}
            <a href={LEGAL_PAGES.privacidad.path} target="_blank" rel="noopener" className="enlace">
              Privacidad
            </a>
          </p>
        </>
      )}
      <Button
        type="button"
        variant={sinIa ? "default" : "ghost"}
        className="min-h-11 w-full"
        onClick={s.aproximar}
      >
        Armar una aproximación solo con mis datos
      </Button>
    </div>
  );
}

/* ─────────────────────────── Resultado ─────────────────────────── */

const ORIGEN: Record<Origen, { texto: string; Icono: typeof Eye }> = {
  aportado: { texto: "Lo diste vos", Icono: Check },
  visto: { texto: "En las fotos", Icono: Eye },
  estimado: { texto: "Estimado", Icono: Ruler },
  supuesto: { texto: "Supuesto", Icono: CircleHelp },
};
const TIPO_VISTO: Record<AberturaVista["tipo"], string> = {
  puerta: "Puerta",
  ventana: "Ventana",
  ventanal: "Ventanal",
  "ventana-apaisada": "Ventana apaisada",
};

function Aberturas() {
  const analisis = useFotosCasa((s) => s.analisis),
    ponerAbertura = useFotosCasa((s) => s.ponerAbertura),
    lista = useRef<HTMLUListElement>(null);
  if (!analisis?.aberturas.length) return null;
  return (
    <details className="fotos-mas">
      <summary>Corregir puertas y ventanas detectadas ({analisis.aberturas.length})</summary>
      <ul ref={lista} className="fotos-aberturas">
        {analisis.aberturas.map((a, i) => {
          const nombre = `${TIPO_VISTO[a.tipo]} ${i + 1}`;
          return (
            <li key={i}>
              <p>
                <b>{nombre}</b>
                <span>
                  {NOMBRE_VISTA[a.fachada]}
                  {a.planta ? `, ${a.planta}ª planta` : ""} · se dibuja:{" "}
                  {OPENINGS_CATALOG[tipoDeCatalogo(a)].name.toLowerCase()}
                </span>
              </p>
              <select
                className="config-input"
                aria-label={`Tipo de ${nombre}`}
                value={a.tipo}
                onChange={(e) => {
                  const tipo = e.target.value as AberturaVista["tipo"];
                  // Al cambiar el tipo, la medida vista deja de valer: se usa la habitual de ese tipo.
                  const [ancho, alto] = {
                    puerta: [0.9, 2.05],
                    ventana: [1.2, 1.1],
                    ventanal: [2.4, 2.1],
                    "ventana-apaisada": [1.2, 0.4],
                  }[tipo] as [number, number];
                  ponerAbertura(i, { tipo, ancho, alto });
                }}
              >
                {Object.entries(TIPO_VISTO).map(([id, texto]) => (
                  <option key={id} value={id}>
                    {texto}
                  </option>
                ))}
              </select>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(a.posicion * 100)}
                aria-label={`Posición de ${nombre}, de izquierda a derecha`}
                aria-valuetext={`${Math.round(a.posicion * 100)} % desde la izquierda`}
                onChange={(e) => ponerAbertura(i, { posicion: Number(e.target.value) / 100 })}
              />
              <span aria-hidden="true">
                <small>Izquierda</small>
                <small>Derecha</small>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-11 w-11"
                data-quitar
                aria-label={`Quitar ${nombre}`}
                onClick={() => {
                  ponerAbertura(i, null);
                  enfocarSiguiente(lista, i);
                }}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function Lista({ titulo, items }: { titulo: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h4 className="titulo-4">{titulo}</h4>
      <ul className="fotos-puntos">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

function Resultado({
  casa,
  armando,
  onAbrir,
}: {
  casa: CasaArmada;
  armando: boolean;
  onAbrir: () => void;
}) {
  const { analisis, opciones, ponerOpciones } = useFotosCasa(),
    { config, informe } = casa,
    [planta, setPlanta] = useState(0),
    piso = Math.min(planta, config.floors - 1);
  return (
    <div className="fotos-resultado" aria-busy={armando}>
      <div>
        <h3 className="titulo-3">
          {informe.conFotos ? "La casa que armamos" : "Aproximación con tus datos"}
        </h3>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {informe.conFotos
            ? `${informe.resumen} Es una aproximación para seguir diseñando, no un relevamiento: las fotos no dicen las medidas exactas ni lo que queda oculto.`
            : "No se miraron las fotos. Lo que no escribiste es una casa base del diseñador, no la de tus imágenes."}
        </p>
      </div>
      <div>
        {config.floors > 1 && (
          <div role="group" aria-label="Planta que se muestra" className="mb-2 flex gap-1">
            {Array.from({ length: config.floors }, (_, i) => (
              <Button
                key={i}
                type="button"
                variant={i === piso ? "elegido" : "secondary"}
                className={chico}
                aria-pressed={i === piso}
                onClick={() => setPlanta(i)}
              >
                {i === 0 ? "Planta baja" : `${i}ª planta`}
              </Button>
            ))}
          </div>
        )}
        <div className="relative">
          <PlanPreview config={config} floor={piso} className="h-72 w-full bg-secondary" />
          <p className="fotos-frente">Frente</p>
        </div>
      </div>
      <Button
        type="button"
        className="min-h-13 w-full text-base"
        disabled={armando}
        onClick={onAbrir}
      >
        {armando ? "Actualizando la casa…" : "Ver y editar en 3D"}
        <Barras />
      </Button>
      <p className="-mt-3 text-xs leading-5 text-muted-foreground">
        Reemplaza el diseño que tenés abierto. Con «Deshacer» volvés al anterior.
      </p>
      <table className="fotos-tabla">
        <caption className="sr-only">Datos de la casa y de dónde sale cada uno</caption>
        <thead>
          <tr>
            <th scope="col">Dato</th>
            <th scope="col">En el modelo</th>
            <th scope="col">De dónde sale</th>
          </tr>
        </thead>
        <tbody>
          {informe.renglones.map((r) => {
            const { texto, Icono } = ORIGEN[r.origen];
            return (
              <tr key={r.campo} data-origen={r.origen}>
                <th scope="row">{r.campo}</th>
                <td>
                  {r.valor}
                  {r.nota && <small>{r.nota}</small>}
                </td>
                <td>
                  <span>
                    <Icono aria-hidden="true" />
                    {texto}
                  </span>
                  {r.confianza && r.origen !== "supuesto" && <small>Seguridad {r.confianza}</small>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {analisis && (
        <fieldset className="fotos-extras">
          <legend className="titulo-4">Extras que se ven</legend>
          <label>
            <input
              type="checkbox"
              checked={opciones.color}
              onChange={(e) => ponerOpciones({ color: e.target.checked })}
            />
            Pintar el exterior del color de las fotos (suma el extra Pintura)
          </label>
          {analisis.deck.hay && (
            <label>
              <input
                type="checkbox"
                checked={opciones.deck}
                onChange={(e) => ponerOpciones({ deck: e.target.checked })}
              />
              Agregar el deck{analisis.deck.techado ? " con techo" : ""} (suma el extra Deck)
            </label>
          )}
        </fieldset>
      )}
      <Aberturas />
      <Lista titulo="Para tener en cuenta" items={informe.ajustes} />
      <Lista titulo="No se ve en las fotos" items={informe.supuesto} />
      <Lista titulo="Se ve, pero no se dibuja" items={informe.sinModelar} />
      <Lista titulo="Mejoraría el modelo" items={informe.sugerencias} />
    </div>
  );
}

/* ─────────────────────────── Malla 3D ─────────────────────────── */

const FASE_MALLA: Partial<Record<string, string>> = {
  enviando: "Enviando las fotos",
  "en-cola": "En espera",
  generando: "Generando la malla",
  bajando: "Bajando el modelo",
};

function Malla({ onVer }: { onVer: () => void }) {
  const { fotos, malla, servicios, generarMalla, cancelarMalla } = useFotosCasa(),
    elegidas = fotosParaMalla(fotos.map((f) => f.vista)),
    marcha = FASE_MALLA[malla.fase];
  if (!servicios) return null;
  return (
    <section aria-labelledby="fotos-malla" className="fotos-malla">
      <h3 id="fotos-malla" className="titulo-4">
        <Box aria-hidden="true" />
        Malla 3D de referencia
      </h3>
      <p className="text-sm leading-6 text-muted-foreground">
        Otra IA convierte hasta cuatro fachadas en un volumen con la textura de tus fotos. Se parece
        más a la foto, pero es una sola pieza: se mira al lado de la casa editable, no se modifican
        sus paredes ni sus aberturas.
      </p>
      {!servicios.malla ? (
        <p className="text-sm leading-6 text-tenue">
          Por ahora esta parte no está activada en el sitio.
        </p>
      ) : marcha ? (
        <>
          <p role="status" className="flex justify-between text-sm font-semibold">
            <span>
              {marcha}
              {malla.fase === "en-cola" && malla.adelante > 0 ? `, ${malla.adelante} adelante` : ""}
            </span>
            {malla.fase === "generando" && <span className="cifras">{malla.progreso} %</span>}
          </p>
          <progress
            className="fotos-progreso"
            max={100}
            aria-label="Avance de la malla"
            {...(malla.fase === "generando" ? { value: malla.progreso } : {})}
          />
          <p className="text-xs leading-5 text-muted-foreground">
            Suele tardar varios minutos. Podés seguir diseñando: te espera acá mientras no cierres
            la página.
          </p>
          <Button type="button" variant="outline" className="min-h-11" onClick={cancelarMalla}>
            Cancelar
          </Button>
        </>
      ) : malla.fase === "lista" ? (
        <Button type="button" className="min-h-11" onClick={onVer}>
          Ver la malla en 3D
          <Barras />
        </Button>
      ) : (
        <>
          {malla.error && (
            <Problema codigo={malla.error} onReintentar={() => void generarMalla()} />
          )}
          {malla.aviso && (
            <p role="status" className="text-sm leading-6">
              {malla.aviso}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={!elegidas.length}
            onClick={() => void generarMalla()}
          >
            Generar la malla
            {elegidas.length
              ? ` con ${elegidas.length} ${elegidas.length === 1 ? "foto" : "fotos"}`
              : ""}
          </Button>
          <p className="text-xs leading-5 text-muted-foreground">
            {elegidas.length
              ? "Se envía una foto por fachada a Meshy (meshy.ai). El modelo se baja a este equipo y después se pide borrarlo del servicio."
              : "Hace falta al menos una foto marcada como «Frente»."}
          </p>
        </>
      )}
    </section>
  );
}

/* ─────────────────────────── Pantalla ─────────────────────────── */

/**
 * «Desde fotos»: se suben vistas de una casa, la IA las lee y sale un diseño editable del configurador. El informe dice qué se vio,
 * qué aportó la persona y qué se supuso. Aparte, y si está configurada, se puede pedir una malla 3D para comparar.
 */
export default function FotosCasa({ onShow3D }: { onShow3D: (mensaje: string) => void }) {
  const { fotos, datos, opciones, analisis, fase, iniciar } = useFotosCasa(),
    [casa, setCasa] = useState<CasaArmada | null>(null),
    [armando, setArmando] = useState(false),
    [falla, setFalla] = useState<string | null>(null),
    resultado = useRef<HTMLDivElement>(null),
    vistas = useMemo(() => fotos.map((f) => f.vista), [fotos]);
  useEffect(() => void iniciar(), [iniciar]);
  // Armar la casa puede llevar un instante en plantas grandes: se deja dibujar el aviso y se juntan los cambios seguidos.
  useEffect(() => {
    if (fase !== "listo") return;
    setArmando(true);
    const t = setTimeout(() => {
      try {
        setCasa(armarCasa(useConfigurator.getState().config, analisis, datos, vistas, opciones));
        setFalla(null);
      } catch (e) {
        setCasa(null);
        setFalla(e instanceof Error ? e.message : "No se pudo armar la casa.");
      }
      setArmando(false);
    }, 180);
    return () => clearTimeout(t);
  }, [fase, analisis, datos, opciones, vistas]);
  // Cuando llega un resultado nuevo, el foco va a él.
  const hay = fase === "listo" && casa !== null,
    estaba = useRef(hay);
  useEffect(() => {
    if (hay && !estaba.current) resultado.current?.focus();
    estaba.current = hay;
  }, [hay]);
  /** Pasa al 3D con todo a la vista, tenga las plantas que tenga la casa. */
  const mostrar = (aviso: string) => {
    useEntorno.getState().goTo("entera");
    onShow3D(aviso);
  };
  const abrir = () => {
    if (!casa) return;
    const s = useConfigurator.getState();
    s.replaceDesign(casa.config);
    const error = useConfigurator.getState().error;
    if (error) return setFalla(error);
    s.setView("exterior");
    mostrar(
      casa.informe.conFotos
        ? "Esta casa sale de tus fotos y es aproximada. Ajustala con los pasos de abajo: metraje, techo, aberturas y todo lo demás."
        : "Esta casa sale solo de los datos que escribiste, no de las fotos. Ajustala con los pasos de abajo.",
    );
  };
  return (
    <div className="fotos">
      <div className="fotos-pasos">
        <div>
          <h2 className="titulo-2">Tu casa, desde fotos</h2>
          <p className="mt-3 max-w-prose leading-7 text-muted-foreground">
            Subí fotos de una casa y armamos un modelo parecido para editar acá. No es una copia
            exacta: lo que las fotos no muestran se supone, y te decimos qué.
          </p>
        </div>
        <Fotos />
        <Datos />
      </div>
      <div className="fotos-lado">
        <Generar />
        <div ref={resultado} tabIndex={-1} className="outline-none empty:hidden">
          {falla && fase === "listo" && (
            <div role="alert" className="fotos-aviso fotos-aviso--error">
              <AlertTriangle aria-hidden="true" />
              <p>{falla} Probá cambiar las medidas o la cantidad de plantas.</p>
            </div>
          )}
          {hay && casa && <Resultado casa={casa} armando={armando} onAbrir={abrir} />}
        </div>
        <Malla
          onVer={() =>
            mostrar(
              "La malla generada está al lado de tu casa. Manejala desde «Referencia de tus fotos».",
            )
          }
        />
      </div>
    </div>
  );
}
