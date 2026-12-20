import type { CSSProperties } from "react";

/**
 * Alzado esquemático de una cabaña woodframe (sin escala), dibujado en SVG.
 * Se ve mientras carga la maqueta 3D, en celulares y en equipos sin WebGL. Es ilustrativo: no es el plano de una obra.
 */
const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

export function PlanoSvg({ className = "" }: { className?: string }) {
  const studs = Array.from({ length: 13 }, (_, i) => 90 + i * 35);
  const inOpening = (x: number) => (x > 150 && x < 190) || (x > 290 && x < 410);
  return (
    <svg
      viewBox="0 0 600 460"
      className={`plano-draw ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      aria-hidden="true"
      focusable="false"
    >
      {/* Terreno y pilotes */}
      <path pathLength={1} d="M30 380 H570" opacity=".5" style={d(0)} />
      {[100, 230, 370, 500].map((x, i) => (
        <path key={x} pathLength={1} d={`M${x} 380 V350`} style={d(120 + i * 60)} />
      ))}
      {/* Plataforma */}
      <path pathLength={1} d="M80 350 H520 V336 H80 Z" style={d(300)} />
      {/* Soleras */}
      <path pathLength={1} d="M80 330 H520 M80 180 H520 M80 174 H520" style={d(520)} />
      {/* Montantes cada 60 cm, sin cortar los vanos */}
      {studs.map((x, i) => (
        <path
          key={x}
          pathLength={1}
          d={inOpening(x) ? `M${x} 330 V${x > 290 ? 282 : 330} M${x} 196 V180` : `M${x} 330 V180`}
          style={d(700 + i * 45)}
        />
      ))}
      {/* Vanos: puerta y ventanal, con dintel y antepecho */}
      <path pathLength={1} d="M150 330 V196 H190 V330 M144 196 H196" style={d(1250)} />
      <path
        pathLength={1}
        d="M290 282 H410 M290 196 H410 V282 M290 196 V282 M284 196 H416"
        style={d(1350)}
      />
      {/* Cabios y cumbrera, con alero */}
      <path pathLength={1} d="M58 186 L300 70 L542 186" style={d(1500)} />
      <path pathLength={1} d="M80 176 L300 82 L520 176 M300 70 V82" opacity=".7" style={d(1650)} />
      {/* Cotas exteriores (sin valores: es un esquema) */}
      <g opacity=".7">
        <path
          pathLength={1}
          d="M80 410 H520 M80 400 V420 M520 400 V420 M74 416 L86 404 M514 416 L526 404"
          style={d(1800)}
        />
        <path
          pathLength={1}
          d="M560 336 V70 M552 336 H568 M552 70 H568 M554 342 L566 330 M554 76 L566 64"
          style={d(1900)}
        />
        <path pathLength={1} d="M30 180 V330 M22 180 H38 M22 330 H38" style={d(2000)} />
      </g>
      {/* Eje de cumbrera */}
      <path d="M300 50 V396" strokeDasharray="6 6" opacity=".35" />
    </svg>
  );
}
