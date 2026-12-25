import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { alMundo } from "@/config/escenarios";
import { luzDelCielo } from "../cieloUniforms";
import { useEscenarioVisto, useLandscapeLevel } from "./escenarioVisto";
import { lejana, loQueProyecta, SIN_SOMBRA, type Proyecta } from "./sombraLejana";

/**
 * Dibuja el mapa de la sombra lejana: todo lo que se anotó con `proyectar`, visto desde el sol, sobre el cuadrado que
 * pide cada paisaje (`Bioma.sombraLejana`). No usa las luces de la escena, así que no le suma costo a la casa. Se rehace solo cuando hace falta.
 */

/** Cuánto tiene que moverse el sol para dibujarlo de nuevo (coseno del ángulo; más o menos medio grado). */
const GIRO_DEL_SOL = Math.cos(0.008);
/** Desde qué alturas y hasta cuáles hay algo que proyecte o reciba sombra (m, desde el lote). */
const ALTO = 34;

export function SombraLejana() {
  // lado del mapa, en píxeles: con el fino, cada uno son unos 16 cm
  const lado = useLandscapeLevel() === "economico" ? 1024 : 2048,
    gl = useThree((s) => s.gl),
    invalidate = useThree((s) => s.invalidate),
    { bioma, giro } = useEscenarioVisto(),
    hecho = useRef({ version: -1, luz: new THREE.Vector3(), giro: -1 });
  const { mapa, profundidad } = useMemo(() => {
    const profundidad = new THREE.DepthTexture(lado, lado, THREE.UnsignedIntType);
    profundidad.compareFunction = THREE.LessEqualCompare;
    profundidad.minFilter = profundidad.magFilter = THREE.LinearFilter;
    const mapa = new THREE.WebGLRenderTarget(lado, lado, {
      depthTexture: profundidad,
      format: THREE.RedFormat,
      generateMipmaps: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    return { mapa, profundidad };
  }, [lado]);
  const { escena, camara } = useMemo(() => {
    const escena = new THREE.Scene();
    escena.matrixWorldAutoUpdate = false;
    return { escena, camara: new THREE.OrthographicCamera() };
  }, []);
  useEffect(() => {
    hecho.current.version = -1;
    invalidate();
    return () => {
      lejana.uLejanaHay.value = 0;
      lejana.uLejana.value = SIN_SOMBRA;
      mapa.dispose();
      profundidad.dispose();
    };
  }, [mapa, profundidad, invalidate]);

  useFrame(() => {
    const h = hecho.current,
      { lista, version } = loQueProyecta(),
      donde = bioma.sombraLejana;
    if (!donde) return;
    if (h.version === version && h.giro === giro && h.luz.dot(luzDelCielo) > GIRO_DEL_SOL) return;
    h.version = version;
    h.giro = giro;
    h.luz.copy(luzDelCielo);
    apuntar(camara, luzDelCielo, alMundo(donde.x, donde.z, giro), donde.radio);
    // copias livianas de lo que proyecta: la misma geometría y los mismos lugares, con otro material
    escena.children = [...lista].map(copia);
    const antes = gl.getRenderTarget(),
      limpia = gl.autoClear;
    gl.setRenderTarget(mapa);
    gl.autoClear = true;
    gl.render(escena, camara);
    gl.autoClear = limpia;
    gl.setRenderTarget(antes);
    escena.children = [];
    lejana.uLejana.value = profundidad;
    lejana.uLejanaM.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(camara.projectionMatrix)
      .multiply(camara.matrixWorldInverse);
    // con el sol casi en el horizonte las sombras se harían eternas: se van antes
    lejana.uLejanaHay.value = THREE.MathUtils.smoothstep(luzDelCielo.y, 0.03, 0.14);
    lejana.uLejanaAire.value = (donde.radio * 3.4) / lado;
    lejana.uLejanaSol.value.copy(luzDelCielo);
  }, -1);
  return null;
}

/** La cámara del sol: mira al centro y su cuadro se ajusta a cómo se ve el lugar desde esa altura. */
function apuntar(
  camara: THREE.OrthographicCamera,
  luz: THREE.Vector3,
  centro: { x: number; z: number },
  radio: number,
) {
  const lejos = 420,
    alza = Math.max(0.05, luz.y),
    medio = radio * alza + ALTO * Math.sqrt(1 - alza * alza);
  camara.position.set(centro.x + luz.x * lejos, luz.y * lejos, centro.z + luz.z * lejos);
  camara.up.set(0, 1, 0);
  camara.lookAt(centro.x, 0, centro.z);
  camara.left = -radio;
  camara.right = radio;
  camara.top = medio;
  camara.bottom = -medio;
  camara.near = lejos - radio * 1.45;
  camara.far = lejos + radio * 1.45;
  camara.updateProjectionMatrix();
  camara.updateMatrixWorld(true);
}

function copia({ malla, material }: Proyecta): THREE.Object3D {
  const m = malla as THREE.Mesh & Partial<THREE.InstancedMesh>;
  let c: THREE.Mesh;
  if (m.isInstancedMesh) {
    const i = new THREE.InstancedMesh(m.geometry, material, 0);
    i.instanceMatrix = m.instanceMatrix as THREE.InstancedBufferAttribute;
    i.count = m.count ?? 0;
    c = i;
  } else c = new THREE.Mesh(m.geometry, material);
  malla.updateWorldMatrix(true, false);
  c.matrixAutoUpdate = false;
  c.matrixWorld.copy(malla.matrixWorld);
  c.frustumCulled = false;
  return c;
}
