import { Suspense, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { MARCA } from "@/config/marca";
import type { MaterialSet } from "@/config/materials";
import { loadPBR, pbrKey, pbrProps } from "@/components/configurator/pbr";
import { luzPara } from "@/lib/tono";

/**
 * El estudio donde se fotografía la pared: un piso de hormigón alisado, una luz principal cálida y ancha que entra de costado (así se
 * ven el relieve y los cantos), una luz fría desde atrás que recorta la silueta y pantallas de luz que se reflejan en la chapa y el acero.
 */

/** Cuánta luz llega a la pantalla. Es la misma para las dos formas de dibujar (con efectos y simple). */
export const EXPOSICION = 1.12;

/** Dónde está la luz principal y cuánto mide: se reparte en cuatro focos juntos, que dan una sombra que se abre como la de una pantalla de luz. */
const PRINCIPAL = new THREE.Vector3(6.2, 6.4, 4.1);
const ANCHO = 0.2;
const FOCOS = [
  [0.45, 0.19],
  [-0.19, 0.45],
  [-0.45, -0.19],
  [0.19, -0.45],
] as const;

function posicionesDe(cuantos: number): [number, number, number][] {
  if (cuantos === 1) return [PRINCIPAL.toArray()];
  const hacia = PRINCIPAL.clone().normalize();
  const u = new THREE.Vector3(0, 1, 0).cross(hacia).normalize();
  const v = hacia.clone().cross(u);
  return FOCOS.map(([a, b]) =>
    PRINCIPAL.clone()
      .addScaledVector(u, a * ANCHO * 2)
      .addScaledVector(v, b * ANCHO * 2)
      .toArray(),
  );
}

/** Una luz con sombra. El mapa se dibuja una sola vez y se rehace cuando se mueve una capa, no cuando gira la cámara. */
function Foco({
  desde,
  color,
  intensidad,
  alcance,
  mapa,
  radio,
}: {
  desde: [number, number, number];
  color: string;
  intensidad: number;
  alcance: number;
  mapa: number;
  radio: number;
}) {
  return (
    <directionalLight
      position={desde}
      color={color}
      intensity={intensidad}
      castShadow
      shadow-mapSize={[mapa, mapa]}
      shadow-camera-left={-alcance}
      shadow-camera-right={alcance}
      shadow-camera-top={alcance}
      shadow-camera-bottom={-alcance}
      shadow-camera-near={0.5}
      shadow-camera-far={26}
      shadow-bias={-0.0003}
      shadow-normalBias={0.012}
      shadow-radius={radio}
    />
  );
}

/** Los mapas de un material, o `null` mientras bajan. */
function useMapas(kind: MaterialSet, liviano: boolean): THREE.Texture | null {
  const [mapa, setMapa] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let vivo = true;
    const uso = loadPBR(kind, liviano);
    uso.promise.then((m) => vivo && setMapa(m)).catch(() => undefined);
    return () => {
      vivo = false;
      setMapa(null);
      uso.release();
    };
  }, [kind, liviano]);
  return mapa;
}

/** Lado del piso (m) y textura que lo funde con el fondo: el borde no se ve nunca. */
const LADO = 15;
function claro(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [donde, v] of [
    [0, 1],
    [0.2, 0.92],
    [0.38, 0.62],
    [0.6, 0.24],
    [0.82, 0.05],
    [1, 0],
  ] as const)
    r.addColorStop(
      donde,
      `rgb(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)})`,
    );
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.repeat.set(1 / LADO, 1 / LADO);
  t.offset.set(0.5, 0.5);
  return t;
}

function Piso({ liviano }: { liviano: boolean }) {
  const mapa = useMapas("hormigonLiso", liviano);
  const funde = useMemo(claro, []);
  // Las UV van en metros, como en todas las piezas de la pared.
  const plano = useMemo(() => {
    const g = new THREE.PlaneGeometry(LADO, LADO);
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (uv.getX(i) - 0.5) * LADO, (uv.getY(i) - 0.5) * LADO);
    return g;
  }, []);
  useEffect(
    () => () => {
      funde.dispose();
      plano.dispose();
    },
    [funde, plano],
  );
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [mapa, invalidate]);
  return (
    <mesh
      geometry={plano}
      rotation-x={-Math.PI / 2}
      position-y={-0.003}
      receiveShadow
      renderOrder={-1}
    >
      <meshStandardMaterial
        // Con otro nombre que sin mapas: si no, el material no se rehace y la textura no llega a verse.
        key={mapa ? `textura-${pbrKey(mapa)}` : "color"}
        {...(mapa ? { map: mapa, ...pbrProps(mapa) } : {})}
        color={mapa ? "#a2a4a7" : MARCA.grafito}
        alphaMap={funde}
        roughness={mapa ? 1.15 : 0.8}
        metalness={0}
        normalScale={[0.9, 0.9]}
        envMapIntensity={0.8}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
}

/** Un color de la marca, en la luz que hay que poner en la escena para verlo igual en pantalla. */
function enEscena(hex: string): THREE.Color {
  const c = new THREE.Color(hex);
  return c.setRGB(
    luzPara(c.r) / EXPOSICION,
    luzPara(c.g) / EXPOSICION,
    luzPara(c.b) / EXPOSICION,
    THREE.LinearSRGBColorSpace,
  );
}

/** El fondo del estudio: un resplandor detrás de la pared que cae hacia los bordes, con los colores de la caja que lo contiene. */
function Fondo() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          centro: { value: enEscena(MARCA.acero) },
          medio: { value: enEscena(MARCA.grafito) },
          borde: { value: enEscena(MARCA.carbon) },
        },
        vertexShader: /* glsl */ `
varying vec2 vDonde;
void main() {
  vDonde = position.xy;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`,
        fragmentShader: /* glsl */ `
uniform vec3 centro;
uniform vec3 medio;
uniform vec3 borde;
varying vec2 vDonde;
void main() {
  float lejos = length( ( vDonde - vec2( 0.06, 0.10 ) ) * vec2( 0.62, 0.74 ) );
  vec3 c = mix( centro, medio, smoothstep( 0.0, 0.52, lejos ) );
  gl_FragColor = vec4( mix( c, borde, smoothstep( 0.34, 0.98, lejos ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
        depthTest: false,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh
      material={material}
      frustumCulled={false}
      renderOrder={-10}
      userData={{ noAO: true }}
      raycast={() => null}
    >
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

/** `liviano`: celular, con texturas y sombras más chicas. `simple`: equipo modesto, con una sola luz con sombra en lugar de cinco. */
export function Estudio({
  liviano,
  simple,
  alcance,
}: {
  liviano: boolean;
  simple: boolean;
  alcance: number;
}) {
  const gl = useThree((s) => s.gl);
  const principal = useMemo(() => posicionesDe(simple ? 1 : FOCOS.length), [simple]);
  // Con otro encuadre de las sombras hay que volver a dibujarlas.
  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, alcance, simple]);
  return (
    <>
      <Fondo />
      {principal.map((desde, i) => (
        <Foco
          key={`${i}-${alcance}`}
          desde={desde}
          color="#fff3e6"
          intensidad={4.1 / principal.length}
          alcance={alcance}
          mapa={liviano ? 1024 : 2048}
          radio={liviano ? 3 : simple ? 4.5 : 7}
        />
      ))}
      {simple ? (
        <directionalLight position={[-5.5, 4.2, -5]} color="#d8e4f4" intensity={1.5} />
      ) : (
        <Foco
          key={`atras-${alcance}`}
          desde={[-5.5, 4.2, -5]}
          color="#d8e4f4"
          intensidad={1.5}
          alcance={alcance}
          mapa={1024}
          radio={4}
        />
      )}
      <Suspense fallback={null}>
        <Environment resolution={256} environmentIntensity={0.62}>
          <Lightformer
            position={[0, 9, 1]}
            rotation-x={Math.PI / 2}
            scale={[15, 7, 1]}
            intensity={2.1}
          />
          <Lightformer
            color="#fff1e0"
            position={[10, 3.5, 4]}
            rotation-y={-Math.PI / 2}
            scale={[9, 6, 1]}
            intensity={2.4}
          />
          <Lightformer
            color="#cfdff2"
            position={[-10, 3, 3]}
            rotation-y={Math.PI / 2}
            scale={[3, 8, 1]}
            intensity={3}
          />
          <Lightformer
            color="#dfe9f6"
            position={[0, 2.5, 11]}
            rotation-y={Math.PI}
            scale={[16, 3, 1]}
            intensity={0.55}
          />
          <Lightformer
            color="#e6eefa"
            position={[-3.5, 3, -10]}
            scale={[1.2, 8, 1]}
            intensity={3.2}
          />
          {/* para que la cara de adentro no quede a oscuras cuando se la mira de frente */}
          <Lightformer color="#f4ede4" position={[1, 3, -12]} scale={[18, 6, 1]} intensity={1.15} />
          <Lightformer
            color="#85807a"
            position={[0, -4, 0]}
            rotation-x={-Math.PI / 2}
            scale={[24, 24, 1]}
            intensity={0.32}
          />
        </Environment>
      </Suspense>
      <Piso liviano={liviano} />
    </>
  );
}
