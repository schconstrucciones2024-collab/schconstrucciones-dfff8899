import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { MODEL, buildWoodframe, type Member } from "./woodframeModel";

/**
 * Maqueta 3D del hero: entramado woodframe que se arma pieza por pieza sobre su plano.
 * Liviana a propósito: dos mallas instanciadas (madera y placa), líneas del plano, sin sombras ni texturas.
 * Se carga diferida (ver HeroSheet) y nunca se monta sin WebGL. No capta el scroll ni el teclado.
 */

const STAGE_GAP = 0.42; // segundos entre etapas
const PIECE_GAP = 0.012; // cascada dentro de una etapa
const PIECE_TIME = 0.55;
const DROP = 1.4; // metros desde donde "baja" cada pieza

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

type Props = {
  /** Sin animaciones: la maqueta aparece armada y quieta. */
  still: boolean;
  /** El lienzo solo dibuja mientras se ve. */
  active: boolean;
  onAssembled?: () => void;
  onFail?: () => void;
};

function Pieces({
  members,
  kind,
  color,
  start,
  still,
  onDone,
}: {
  members: Member[];
  kind: Member["kind"];
  color: string;
  start: { t: number };
  still: boolean;
  onDone?: () => void;
}) {
  const list = useMemo(() => members.filter((m) => m.kind === kind), [members, kind]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const done = useRef(false);
  // Orden dentro de cada etapa, para la cascada.
  const order = useMemo(() => {
    const seen = new Map<number, number>();
    return list.map((m) => {
      const n = seen.get(m.stage) ?? 0;
      seen.set(m.stage, n + 1);
      return Math.min(n, 60);
    });
  }, [list]);
  const tmp = useMemo(() => ({ o: new THREE.Object3D(), c: new THREE.Color() }), []);

  const place = (elapsed: number) => {
    const mesh = ref.current;
    if (!mesh) return true;
    let finished = true;
    list.forEach((m, i) => {
      const t = still
        ? 1
        : Math.min(
            1,
            Math.max(0, (elapsed - m.stage * STAGE_GAP - order[i]! * PIECE_GAP) / PIECE_TIME),
          );
      if (t < 1) finished = false;
      const k = ease(t);
      tmp.o.position.set(m.pos[0], m.pos[1] + (1 - k) * DROP, m.pos[2]);
      tmp.o.rotation.set(...(m.rot ?? [0, 0, 0]));
      const s = t <= 0 ? 0.0001 : 1;
      tmp.o.scale.set(m.size[0] * s, m.size[1] * s, m.size[2] * s);
      tmp.o.updateMatrix();
      mesh.setMatrixAt(i, tmp.o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    return finished;
  };

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    // Pequeña variación de tono por pieza: madera real, no un color plano.
    list.forEach((m, i) => {
      const v = ((i * 9301 + 49297) % 233280) / 233280;
      tmp.c.set(color).offsetHSL(0, (v - 0.5) * 0.05, (v - 0.5) * 0.08);
      mesh.setColorAt(i, tmp.c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    done.current = place(still ? Infinity : 0);
    if (done.current) onDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, color, still]);

  useFrame(({ clock }) => {
    if (done.current || still) return;
    if (start.t < 0) start.t = clock.elapsedTime;
    done.current = place(clock.elapsedTime - start.t);
    if (done.current) onDone?.();
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, list.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.78} metalness={0} flatShading />
    </instancedMesh>
  );
}

/** Plano en el piso: contorno, ejes de tirantes y cotas exteriores, en bronce. */
function GroundPlan() {
  const geometry = useMemo(() => {
    const { length: L, width: W, deck: D, spacing: S } = MODEL;
    const hx = L / 2,
      hz = W / 2,
      y = 0.002,
      off = 0.9,
      t = 0.12;
    const p: number[] = [];
    const seg = (a: [number, number], b: [number, number]) => p.push(a[0], y, a[1], b[0], y, b[1]);
    // Contorno de la vivienda y del deck.
    seg([-hx, -hz], [hx, -hz]);
    seg([hx, -hz], [hx, hz]);
    seg([hx, hz], [-hx, hz]);
    seg([-hx, hz], [-hx, -hz]);
    seg([-hx, hz + D], [hx, hz + D]);
    seg([-hx, hz], [-hx, hz + D]);
    seg([hx, hz], [hx, hz + D]);
    // Ejes cada 60 cm (punteado simple: segmentos cortos).
    for (let x = -hx + S; x < hx - 0.01; x += S)
      for (let z = -hz; z < hz; z += 0.3) seg([x, z], [x, Math.min(hz, z + 0.15)]);
    // Cota del largo (frente) y del ancho (lateral), con líneas de extensión y remates.
    const cz = hz + D + off;
    seg([-hx, cz], [hx, cz]);
    seg([-hx, hz + D + 0.15], [-hx, cz + t]);
    seg([hx, hz + D + 0.15], [hx, cz + t]);
    seg([-hx - t, cz + t], [-hx + t, cz - t]);
    seg([hx - t, cz + t], [hx + t, cz - t]);
    const cx = -hx - off;
    seg([cx, -hz], [cx, hz]);
    seg([-hx - 0.15, -hz], [cx - t, -hz]);
    seg([-hx - 0.15, hz], [cx - t, hz]);
    seg([cx - t, -hz - t], [cx + t, -hz + t]);
    seg([cx - t, hz - t], [cx + t, hz + t]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color="#c8a15a" transparent opacity={0.75} />
    </lineSegments>
  );
}

function Rig({
  still,
  pointer,
  onAssembled,
}: {
  still: boolean;
  pointer: RefObject<{ x: number; y: number }>;
  onAssembled?: () => void;
}) {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  useLayoutEffect(() => {
    camera.lookAt(0, 1.7, 0.4);
  }, [camera]);
  useFrame(({ clock }, dt) => {
    const g = group.current;
    if (!g) return;
    const idle = still ? 0 : Math.sin(clock.elapsedTime * 0.18) * 0.32;
    const target = -0.42 + idle + (pointer.current?.x ?? 0) * 0.35;
    g.rotation.y += (target - g.rotation.y) * Math.min(1, dt * 2.4);
  });
  return (
    <group ref={group} rotation={[0, -0.42, 0]} position={[0, 0, -0.6]}>
      <GroundPlan />
      <Model still={still} onAssembled={onAssembled} />
    </group>
  );
}

function Model({ still, onAssembled }: { still: boolean; onAssembled?: () => void }) {
  const members = useMemo(buildWoodframe, []);
  const start = useRef({ t: -1 }).current;
  const doneCount = useRef(0);
  // Madera y placas terminan por separado: la maqueta está armada cuando terminaron las dos.
  const onDone = () => {
    doneCount.current += 1;
    if (doneCount.current === 2) onAssembled?.();
  };
  return (
    <>
      <Pieces
        members={members}
        kind="wood"
        color="#d2ae7e"
        start={start}
        still={still}
        onDone={onDone}
      />
      <Pieces
        members={members}
        kind="osb"
        color="#a98c60"
        start={start}
        still={still}
        onDone={onDone}
      />
    </>
  );
}

export default function WoodframeMaqueta({ still, active, onAssembled, onFail }: Props) {
  const pointer = useRef({ x: 0, y: 0 });
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el || still || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    // La maqueta gira apenas hacia el mouse; no hay arrastre, así que nunca atrapa el scroll.
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.current.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
    };
    const leave = () => {
      pointer.current.x = 0;
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, [still]);

  return (
    <div ref={wrap} className="absolute inset-0">
      <Canvas
        frameloop={active ? (still ? "demand" : "always") : "never"}
        dpr={[1, 1.75]}
        gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
        camera={{ position: [13.5, 9.4, 15.5], fov: 30, near: 0.5, far: 90 }}
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
          gl.domElement.addEventListener(
            "webglcontextlost",
            (e) => {
              e.preventDefault();
              onFail?.();
            },
            { once: true },
          );
        }}
        aria-hidden="true"
        style={{ touchAction: "pan-y" }}
      >
        <hemisphereLight args={["#f7f2e8", "#3a3a36", 1.25]} />
        <directionalLight position={[7, 11, 6]} intensity={2.1} color="#fff4e2" />
        <directionalLight position={[-8, 4, -6]} intensity={0.5} color="#c9d4e0" />
        <Rig still={still} pointer={pointer} onAssembled={onAssembled} />
      </Canvas>
    </div>
  );
}
