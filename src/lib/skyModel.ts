/**
 * Cielo y luz según la hora del día (0–24). Son funciones puras: no usan Three.
 * El visor las evalúa en cada cuadro de la transición y aplica el resultado a las luces, la niebla,
 * el domo del cielo y la exposición; así las pruebas cubren los valores sin necesidad de WebGL.
 * Los colores son sRGB (#rrggbb).
 */
export type Vec3 = [number, number, number];

export type SkyKey = {
  hour: number;
  zenith: string;
  horizon: string;
  fog: string;
  light: string;
  lightI: number;
  ambient: string;
  ambientI: number;
  exposure: number;
  env: number;
  stars: number;
  glow: number;
};

/** Cuadros clave: del amanecer al anochecer. La hora 24 repite la 0 para que el ciclo cierre. */
export const SKY_KEYS: SkyKey[] = [
  {
    hour: 0,
    zenith: "#060914",
    horizon: "#111a30",
    fog: "#0f172b",
    light: "#a3b3d4",
    lightI: 0.38,
    ambient: "#7c8aac",
    ambientI: 0.38,
    exposure: 1.12,
    env: 0.16,
    stars: 1,
    glow: 1,
  },
  {
    hour: 5,
    zenith: "#0d1530",
    horizon: "#343a5a",
    fog: "#2a2f4a",
    light: "#a3b3d4",
    lightI: 0.38,
    ambient: "#7c8aac",
    ambientI: 0.38,
    exposure: 1.1,
    env: 0.15,
    stars: 0.6,
    glow: 1,
  },
  { hour: 6.5, zenith: "#3d5a8c", horizon: "#f2a56a", fog: "#d9a98a", light: "#ffb27a", lightI: 1.2, ambient: "#c9b0a8", ambientI: 0.45, exposure: 1, env: 0.55, stars: 0, glow: 0.25 },
  { hour: 9, zenith: "#3f7fc4", horizon: "#b9d7ee", fog: "#c9dcea", light: "#fff1dc", lightI: 2.2, ambient: "#dfe9f2", ambientI: 0.65, exposure: 1, env: 0.9, stars: 0, glow: 0 },
  { hour: 13, zenith: "#2f78c4", horizon: "#cfe6f5", fog: "#d6e8f3", light: "#fffaf0", lightI: 2.5, ambient: "#eef3f7", ambientI: 0.7, exposure: 1, env: 1, stars: 0, glow: 0 },
  { hour: 18, zenith: "#3a6fb0", horizon: "#f0c890", fog: "#e0c9a8", light: "#ffd59a", lightI: 1.8, ambient: "#f1dcc4", ambientI: 0.55, exposure: 1, env: 0.8, stars: 0, glow: 0 },
  {
    hour: 19.7,
    zenith: "#3a4a7a",
    horizon: "#ee7a50",
    fog: "#94828c",
    light: "#ff8f5a",
    lightI: 0.9,
    ambient: "#a89cae",
    ambientI: 0.42,
    exposure: 1.15,
    env: 0.6,
    stars: 0.2,
    glow: 0.75,
  },
  {
    hour: 21,
    zenith: "#101a3a",
    horizon: "#35395c",
    fog: "#262b46",
    light: "#a3b3d4",
    lightI: 0.38,
    ambient: "#7c8aac",
    ambientI: 0.38,
    exposure: 1.1,
    env: 0.2,
    stars: 0.6,
    glow: 1,
  },
  {
    hour: 24,
    zenith: "#060914",
    horizon: "#111a30",
    fog: "#0f172b",
    light: "#a3b3d4",
    lightI: 0.38,
    ambient: "#7c8aac",
    ambientI: 0.38,
    exposure: 1.12,
    env: 0.16,
    stars: 1,
    glow: 1,
  },
];

/** Luz de luna: la que queda como luz principal cuando el sol ya se puso. */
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
  fog: string;
  fogNear: number;
  fogFar: number;
  light: string;
  lightI: number;
  /** Posición de la luz principal (sol de día, luna de noche), a unos 22 m del origen. */
  lightPos: Vec3;
  sunDir: Vec3;
  moonDir: Vec3;
  /** 0 = luna, 1 = sol. */
  sunWeight: number;
  ambient: string;
  ambientI: number;
  exposure: number;
  env: number;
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
  const sun = sunDirection(hour), moon = moonDirection(hour);
  const sunWeight = smoothstep(0.02, 0.22, sun[1]);
  const moonUp = smoothstep(0.02, 0.22, moon[1]) * (1 - sunWeight);
  const wSun = sunWeight, wMoon = moonUp;
  const total = wSun + wMoon || 1;
  const dir: Vec3 = [
    (sun[0] * wSun + moon[0] * wMoon) / total,
    Math.max(0.12, (sun[1] * wSun + moon[1] * wMoon) / total),
    (sun[2] * wSun + moon[2] * wMoon) / total,
  ];
  const n = Math.hypot(...dir) || 1;
  const R = 22;
  // El sol pierde fuerza al bajar y se apaga en el horizonte; después queda la luz del cielo y sube, apenas, la de la luna.
  const sol = smoothstep(-0.02, 0.3, sun[1]),
    luna = smoothstep(0.02, 0.3, moon[1]) * (1 - sol);
  return {
    hour,
    zenith: lerpHex(a.zenith, b.zenith, t),
    horizon: lerpHex(a.horizon, b.horizon, t),
    fog: lerpHex(a.fog, b.fog, t),
    fogNear: 35,
    fogFar: lerp(90, 70, 1 - smoothstep(0, 1, lerp(a.env, b.env, t))),
    light: lerpHex(MOONLIGHT.color, lerpHex(a.light, b.light, t), sol / (sol + luna || 1)),
    lightI: lerp(a.lightI, b.lightI, t) * sol + MOONLIGHT.intensity * luna,
    lightPos: [(dir[0] / n) * R, (dir[1] / n) * R, (dir[2] / n) * R],
    sunDir: sun,
    moonDir: moon,
    sunWeight,
    ambient: lerpHex(a.ambient, b.ambient, t),
    ambientI: lerp(a.ambientI, b.ambientI, t),
    exposure: lerp(a.exposure, b.exposure, t),
    env: lerp(a.env, b.env, t),
    stars: lerp(a.stars, b.stars, t),
    glow: lerp(a.glow, b.glow, t),
    day: smoothstep(-0.05, 0.2, sun[1]),
  };
}

export type LightBalance = { sun: number; ambient: number; env: number };
/** sRGB (0–255) a lineal (0–1). */
const toLinear = (v: number) =>
  v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
/** Cuánto ilumina el cielo: el promedio, en luz lineal, del cenit y del horizonte. */
const skyBrightness = (s: Pick<SkyState, "zenith" | "horizon">) =>
  [s.zenith, s.horizon].reduce((sum, hex) => {
    const [r, g, b] = hexToRgb(hex).map(toLinear) as Vec3;
    return sum + (0.2126 * r + 0.7152 * g + 0.0722 * b) / 2;
  }, 0);

/**
 * Reparto entre el sol y la luz de relleno. El cielo ya ilumina todas las caras: de día la luz ambiente pareja casi se apaga y el
 * sol sube, como en una foto de día claro. Así las sombras tienen cuerpo y los materiales no se lavan.
 *
 * `skyLit`: los reflejos se recalculan con el cielo de cada hora (calidades Alta y Ultra). Si no, son siempre los del mediodía
 * (Económica) y lo que cambia con la hora es su intensidad: baja tanto como el cielo que se ve.
 */
export function lightBalance(
  s: Pick<SkyState, "lightI" | "ambientI" | "env" | "day" | "zenith" | "horizon">,
  skyLit: boolean,
): LightBalance {
  return {
    sun: s.lightI * lerp(1, 1.8, s.day),
    ambient: s.ambientI * lerp(1, 0.1, s.day),
    env: skyLit ? s.env : s.env * Math.min(1, skyBrightness(s) / skyBrightness(skyAt(HOUR_DAY))),
  };
}

/**
 * Luz que devuelve el suelo hacia arriba (lineal): su color por lo que recibe del sol y del cielo. Es lo que ilumina aleros,
 * cielorrasos y la parte baja de los muros. `share` es la parte del suelo cercano que no está en sombra.
 */
export function groundBounce(s: SkyState, groundHex: string, share = 0.55): Vec3 {
  const sun =
      (lightBalance(s, true).sun * Math.max(0, s.lightPos[1] / Math.hypot(...s.lightPos))) /
      Math.PI,
    light = hexToRgb(s.light).map(toLinear) as Vec3,
    sky = hexToRgb(s.horizon).map(toLinear) as Vec3,
    albedo = hexToRgb(groundHex).map(toLinear) as Vec3;
  return albedo.map((a, i) => a * (sun * share * (light[i] ?? 0) + 0.35 * (sky[i] ?? 0))) as Vec3;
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
