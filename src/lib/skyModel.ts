/**
 * Hora del día (0–24): dónde están el sol y la luna, y los colores de la noche. Son funciones puras: no usan Three. De día el cielo, el sol y la
 * luz ambiente salen de la cuenta de la atmósfera (`cieloDeLaHora.ts`). Los colores son sRGB (#rrggbb).
 */
export type Vec3 = [number, number, number];

export type SkyKey = {
  hour: number;
  zenith: string;
  horizon: string;
  /** Cuán limpio se ve el aire (0–1): de noche la bruma está más cerca. */
  air: number;
  stars: number;
  glow: number;
};

/** Cuadros clave: del amanecer al anochecer. La hora 24 repite la 0 para que el ciclo cierre. */
export const SKY_KEYS: SkyKey[] = [
  { hour: 0, zenith: "#060914", horizon: "#111a30", air: 0.16, stars: 1, glow: 1 },
  { hour: 5, zenith: "#0d1530", horizon: "#27365a", air: 0.15, stars: 0.6, glow: 1 },
  { hour: 6.5, zenith: "#3d5a8c", horizon: "#f2a56a", air: 0.55, stars: 0, glow: 0.25 },
  { hour: 9, zenith: "#3f7fc4", horizon: "#b9d7ee", air: 0.9, stars: 0, glow: 0 },
  { hour: 13, zenith: "#2f78c4", horizon: "#cfe6f5", air: 1, stars: 0, glow: 0 },
  { hour: 18, zenith: "#3a6fb0", horizon: "#f0c890", air: 0.8, stars: 0, glow: 0 },
  { hour: 19.7, zenith: "#3a4a7a", horizon: "#ee7a50", air: 0.6, stars: 0.2, glow: 0.75 },
  { hour: 21, zenith: "#101a3a", horizon: "#27375c", air: 0.2, stars: 0.6, glow: 1 },
  { hour: 24, zenith: "#060914", horizon: "#111a30", air: 0.16, stars: 1, glow: 1 },
];

/** Luz de luna: la que da sombra cuando el sol ya se puso. */
export const MOONLIGHT = { color: "#a3b3d4", intensity: 0.38 } as const;

export const HOUR_DAY = 13;
export const HOUR_NIGHT = 23;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a || 1), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeInOut = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** Lleva cualquier hora al rango [0, 24). */
export const wrapHour = (h: number) => ((h % 24) + 24) % 24;

export function hexToRgb(hex: string): Vec3 {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex(rgb: Vec3): string {
  return "#" + rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("");
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function lerpHex(a: string, b: string, t: number): string {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex([lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)]);
}

export type SkyState = {
  hour: number;
  zenith: string;
  horizon: string;
  fogNear: number;
  fogFar: number;
  sunDir: Vec3;
  moonDir: Vec3;
  stars: number;
  glow: number;
  /** 0 = de noche, 1 = de día (sol por encima del horizonte). */
  day: number;
};

const sunAngle = (h: number) => (Math.PI * (h - 6)) / 12;
function celestial(h: number): Vec3 {
  const a = sunAngle(h);
  const x = Math.cos(a), y = Math.sin(a), z = 0.4 * Math.max(y, 0) + 0.1;
  const n = Math.hypot(x, y, z) || 1;
  return [x / n, y / n, z / n];
}
/** Dirección del sol (puede quedar bajo el horizonte de noche). */
export const sunDirection = (h: number): Vec3 => celestial(wrapHour(h));
/** La luna recorre el mismo arco con 12 horas de diferencia. */
export const moonDirection = (h: number): Vec3 => celestial(wrapHour(h - 12));

export function skyAt(hourIn: number): SkyState {
  const hour = wrapHour(hourIn);
  let i = 0;
  while (i < SKY_KEYS.length - 2 && hour >= (SKY_KEYS[i + 1] as SkyKey).hour) i++;
  const a = SKY_KEYS[i] as SkyKey, b = SKY_KEYS[i + 1] as SkyKey;
  const t = easeInOut((hour - a.hour) / (b.hour - a.hour));
  const sun = sunDirection(hour);
  return {
    hour,
    zenith: lerpHex(a.zenith, b.zenith, t),
    horizon: lerpHex(a.horizon, b.horizon, t),
    fogNear: 35,
    fogFar: lerp(70, 90, smoothstep(0, 1, lerp(a.air, b.air, t))),
    sunDir: sun,
    moonDir: moonDirection(hour),
    stars: lerp(a.stars, b.stars, t),
    glow: lerp(a.glow, b.glow, t),
    day: smoothstep(-0.05, 0.2, sun[1]),
  };
}

/**
 * Hora del día (de 8:30 a 17, de a media hora) en la que el sol le da de costado a una cara que mira hacia `facing`: ni de
 * frente, que la aplana, ni de atrás, que la deja en sombra. Con esa luz se lee el relieve de los materiales.
 */
export function rakingHour(facing: { x: number; z: number }): number {
  let best = HOUR_DAY,
    score = -Infinity;
  for (let h = 8.5; h <= 17; h += 0.5) {
    const s = sunDirection(h),
      front = s[0] * facing.x + s[2] * facing.z,
      value = -Math.abs(front - 0.52);
    if (value > score + 1e-9) {
      score = value;
      best = h;
    }
  }
  return best;
}

/** Hora mostrada durante una transición: arranca en `from`, llega a `to` en `duration` s con aceleración suave. */
export function transitionHour(from: number, to: number, elapsed: number, duration: number): number {
  if (duration <= 0) return to;
  return lerp(from, to, easeInOut(elapsed / duration));
}

/** "Día" mientras el sol esté por encima del horizonte. */
export const isDay = (hour: number) => sunDirection(hour)[1] > 0;

/** 13.5 → "13:30". */
export function formatHour(hour: number): string {
  const h = wrapHour(hour);
  const total = Math.round(h * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
