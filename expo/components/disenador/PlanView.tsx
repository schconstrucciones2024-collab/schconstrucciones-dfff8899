import { View } from "react-native";
import Svg, { Line, Path, Rect, Text as SvgText } from "react-native-svg";

import { DECK_DEPTH, designOpenings, type Design } from "@/lib/disenador";
import { useThemeColors } from "@/lib/theme";

const MARGIN = 40;

/** Plano de planta baja a escala, con medidas. El frente queda abajo. */
export function PlanView({ design, width, height }: { design: Design; width: number; height: number }) {
  const c = useThemeColors();
  const deck = design.deck ? DECK_DEPTH : 0;
  const scale = Math.min((width - MARGIN * 2) / design.frente, (height - MARGIN * 2) / (design.fondo + deck));
  const w = design.frente * scale;
  const h = design.fondo * scale;
  const x0 = (width - w) / 2;
  const y0 = (height - (design.fondo + deck) * scale) / 2;
  const wall = Math.max(4, 0.22 * scale);

  return (
    <View accessible accessibilityLabel={`Plano de ${design.frente} por ${design.fondo} metros`} style={{ width, height, backgroundColor: c.background }}>
      <Svg width={width} height={height}>
        {design.deck ? <Rect x={x0} y={y0 + h} width={w} height={deck * scale} fill={c.muted} stroke={c.mutedForeground} strokeWidth={1} strokeDasharray="5 4" /> : null}
        <Rect x={x0} y={y0} width={w} height={h} fill={c.card} stroke={c.foreground} strokeWidth={wall} />
        {designOpenings(design)
          .filter((o) => o.floor === 0)
          .map((o, i) => {
            const half = (o.width * scale) / 2;
            const alongX = o.wall === "frente" || o.wall === "fondo";
            const cx = alongX ? x0 + (design.frente / 2 + o.offset) * scale : o.wall === "izquierda" ? x0 : x0 + w;
            const cy = alongX ? (o.wall === "fondo" ? y0 : y0 + h) : y0 + (design.fondo / 2 + o.offset) * scale;
            const from = alongX ? { x: cx - half, y: cy } : { x: cx, y: cy - half };
            const to = alongX ? { x: cx + half, y: cy } : { x: cx, y: cy + half };
            return [
              // El hueco en la pared y, encima, la hoja de la ventana o el barrido de la puerta.
              <Line key={`gap-${i}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={c.card} strokeWidth={wall + 1} />,
              o.kind === "ventana" ? (
                <Line key={`pane-${i}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={c.mutedForeground} strokeWidth={2} />
              ) : (
                <Path key={`door-${i}`} d={`M ${from.x} ${from.y} L ${from.x} ${from.y - half * 2} A ${half * 2} ${half * 2} 0 0 1 ${to.x} ${to.y}`} fill="none" stroke={c.mutedForeground} strokeWidth={1.5} />
              ),
            ];
          })}
        <SvgText x={width / 2} y={y0 - 14} fill={c.foreground} fontSize={15} fontWeight="600" textAnchor="middle">{`${design.frente} m`}</SvgText>
        <SvgText x={x0 - 14} y={y0 + h / 2} fill={c.foreground} fontSize={15} fontWeight="600" textAnchor="middle" transform={`rotate(-90 ${x0 - 14} ${y0 + h / 2})`}>{`${design.fondo} m`}</SvgText>
        <SvgText x={width / 2} y={y0 + h / 2 + 6} fill={c.mutedForeground} fontSize={17} fontWeight="700" textAnchor="middle">{`${design.frente * design.fondo} m²${design.plantas === 2 ? " por planta" : ""}`}</SvgText>
        <SvgText x={width / 2} y={y0 + h + deck * scale + 22} fill={c.mutedForeground} fontSize={13} textAnchor="middle">Frente</SvgText>
      </Svg>
    </View>
  );
}
