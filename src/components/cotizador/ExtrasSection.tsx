import { useState } from "react";
import { Check } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EXTRAS_TEXTOS, EXTRA_CARDS, type ExtraId } from "@/config/extras";
import type { DeckConfig } from "@/config/deck";
import { paintIsActive, type PaintConfig, type PaintZone } from "@/config/paint";
import { parrilleroIsActive, type ParrilleroConfig } from "@/config/parrillero";
import type { ParrilleroNotice } from "@/config/parrilleroGeometry";
import type { LogisticsSelection } from "@/lib/cotizador";
import { DeckPanel } from "./DeckExtra";
import { PaintPanel, type PaintOption } from "./PaintExtra";
import { ParrilleroPanel } from "./ParrilleroExtra";
import "./extras.css";

/**
 * Sección «Extras y opcionales»: la lista de extras que se pueden sumar a la vivienda (hoy, deck, pintura y parrillero) y el panel del que
 * se está mirando. La usan el cotizador de la página (`variant="page"`) y el último paso del diseñador (`variant="panel"`);
 * los dos leen y escriben los mismos datos y los precios salen de `config/deck.ts`, `config/paint.ts` y `config/parrillero.ts`.
 *
 * Para sumar otro extra: ver el encabezado de `config/extras.ts`.
 */
export function ExtrasSection({
  variant,
  idPrefix,
  logistics,
  deck,
  onDeckChange,
  frontLength = null,
  paint,
  onPaintChange,
  paintOptions,
  paintNota,
  onPaintLook,
  parrillero,
  onParrilleroChange,
  parrilleroNotices,
  onExpandDeck,
  onViewParrillero,
  utileriaParrillero,
  active: activa,
  onActive,
}: {
  variant: "page" | "panel";
  idPrefix: string;
  logistics: LogisticsSelection;
  deck: DeckConfig;
  onDeckChange: (patch: Partial<DeckConfig>) => void;
  /** Largo (m) del frente de la casa, donde hay un diseño. */
  frontLength?: number | null;
  paint: PaintConfig;
  onPaintChange: (patch: Partial<PaintConfig>) => void;
  paintOptions: PaintOption[];
  /** De dónde sale la superficie que se pinta (estimada o medida sobre el diseño). */
  paintNota: string;
  /** Diseñador: mirar la casa por fuera o por dentro para ver el color. */
  onPaintLook?: (zone: PaintZone) => void;
  parrillero: ParrilleroConfig;
  onParrilleroChange: (patch: Partial<ParrilleroConfig>) => void;
  /** Diseñador: avisos del parrillero sobre el lugar, el deck y el techo. */
  parrilleroNotices?: ParrilleroNotice[];
  /** Diseñador: agranda el deck para que rodee al parrillero (solo si hay deck y hace falta). */
  onExpandDeck?: () => void;
  /** Diseñador: lleva la cámara del 3D hasta el parrillero. */
  onViewParrillero?: () => void;
  /** Diseñador: parrilla, brasero y leña ilustrativos en el 3D. */
  utileriaParrillero?: { on: boolean; onChange: (on: boolean) => void };
  /** Qué extra se está mirando, si lo maneja quien la usa. */
  active?: ExtraId;
  onActive?: (id: ExtraId) => void;
}) {
  const [propia, setPropia] = useState<ExtraId>("deck"),
    active = activa ?? propia,
    setActive = onActive ?? setPropia,
    page = variant === "page",
    added: Record<ExtraId, boolean> = {
      deck: deck.enabled,
      pintura: paintIsActive(paint),
      parrillero: parrilleroIsActive(parrillero),
    };
  return (
    <div>
      {page && <p className="mb-6 max-w-[68ch]">{EXTRAS_TEXTOS.subtitulo}</p>}
      <Tabs value={active} onValueChange={(v) => setActive(v as ExtraId)}>
        <TabsList aria-label={EXTRAS_TEXTOS.listaEtiqueta} className="extras-pestanas" data-panel={!page}>
          {EXTRA_CARDS.map((card) => (
            <TabsTrigger key={card.id} value={card.id} className="extras-pestana">
              <b className="titulo-4">{card.titulo}</b>
              <span className="cifras">{card.desde}</span>
              <span className="extras-estado">
                {added[card.id] && <Check size={15} aria-hidden="true" />}
                {added[card.id] ? EXTRAS_TEXTOS.agregado : EXTRAS_TEXTOS.opcional}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="deck" className="mt-6">
          <DeckPanel
            deck={deck}
            onChange={onDeckChange}
            logistics={logistics}
            variant={variant}
            idPrefix={`${idPrefix}-deck`}
            frontLength={frontLength}
          />
        </TabsContent>
        <TabsContent value="pintura" className="mt-6">
          <PaintPanel
            paint={paint}
            onChange={onPaintChange}
            logistics={logistics}
            options={paintOptions}
            variant={variant}
            idPrefix={`${idPrefix}-paint`}
            nota={paintNota}
            onLook={onPaintLook}
          />
        </TabsContent>
        <TabsContent value="parrillero" className="mt-6">
          <ParrilleroPanel
            parrillero={parrillero}
            onChange={onParrilleroChange}
            logistics={logistics}
            variant={variant}
            idPrefix={`${idPrefix}-parrillero`}
            notices={parrilleroNotices}
            onExpandDeck={onExpandDeck}
            onView={onViewParrillero}
            utileria={utileriaParrillero}
          />
        </TabsContent>
      </Tabs>

    </div>
  );
}
