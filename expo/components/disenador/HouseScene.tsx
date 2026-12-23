import { useCallback, useEffect, useRef } from "react";
import { type ImageSourcePropType, View } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from "react-native-gesture-handler";
import type * as THREE from "three/webgpu";

import { Scene3D, type Scene3DApi } from "@/components/three";
import { Text } from "@/components/ui/Text";
import type { Design } from "@/lib/disenador";

import { buildHouse, buildSite, disposeHouse, fitDistance, houseHeight, makeHouseMaterials, type HouseMaterials } from "./buildHouse";

const TURN_PER_POINT = 0.008;
const TILT_PER_POINT = 0.006;
const FRICTION = 3;
const ZOOM = { min: 0.55, max: 1.8 };
const PITCH = { min: 0.06, max: 1.25 };

type Orbit = { yaw: number; pitch: number; zoom: number; yawSpeed: number; grabYaw: number; grabPitch: number; grabZoom: number; held: boolean; distance: number };

/** La casa del diseño en 3D: se gira arrastrando y se acerca pellizcando. */
export function HouseScene({ design, poster }: { design: Design; poster: ImageSourcePropType }) {
  const current = useRef(design);
  const dirty = useRef(true);
  const orbit = useRef<Orbit>({ yaw: 0.7, pitch: 0.36, zoom: 1, yawSpeed: 0, grabYaw: 0, grabPitch: 0, grabZoom: 1, held: false, distance: fitDistance(design) });
  const world = useRef<{ materials: HouseMaterials; house: THREE.Object3D | null } | null>(null);

  useEffect(() => {
    current.current = design;
    dirty.current = true;
  }, [design]);

  const setup = useCallback(({ scene, markReady }: Scene3DApi) => {
    const site = buildSite();
    scene.add(site);
    const materials = makeHouseMaterials();
    const house = buildHouse(current.current, materials);
    scene.add(house);
    world.current = { materials, house };
    dirty.current = false;
    markReady();
    return () => {
      world.current = null;
    };
  }, []);

  const frame = useCallback(({ scene, camera }: Scene3DApi, dt: number) => {
    const w = world.current;
    if (!w) return;
    const d = current.current;
    if (dirty.current) {
      dirty.current = false;
      if (w.house) {
        scene.remove(w.house);
        disposeHouse(w.house);
      }
      w.house = buildHouse(d, w.materials);
      scene.add(w.house);
    }
    const o = orbit.current;
    if (!o.held) {
      o.yaw += o.yawSpeed * dt;
      o.yawSpeed *= Math.exp(-FRICTION * dt);
    }
    // La cámara se acomoda sola cuando cambia el tamaño de la casa.
    o.distance += (fitDistance(d) * o.zoom - o.distance) * Math.min(1, dt * 8);
    const targetY = houseHeight(d) * 0.42;
    const flat = Math.cos(o.pitch) * o.distance;
    camera.position.set(Math.sin(o.yaw) * flat, targetY + Math.sin(o.pitch) * o.distance, Math.cos(o.yaw) * flat);
    camera.lookAt(0, targetY, 0);
  }, []);

  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    onBegin: () => {
      const o = orbit.current;
      o.held = true;
      o.yawSpeed = 0;
      o.grabYaw = o.yaw;
      o.grabPitch = o.pitch;
    },
    onUpdate: (e) => {
      const o = orbit.current;
      o.yaw = o.grabYaw - e.translationX * TURN_PER_POINT;
      o.pitch = Math.max(PITCH.min, Math.min(PITCH.max, o.grabPitch + e.translationY * TILT_PER_POINT));
    },
    onDeactivate: (e) => {
      orbit.current.yawSpeed = -e.velocityX * TURN_PER_POINT;
    },
    onFinalize: () => {
      orbit.current.held = false;
    },
  });
  const pinch = usePinchGesture({
    runOnJS: true,
    onBegin: () => {
      orbit.current.grabZoom = orbit.current.zoom;
    },
    onUpdate: (e) => {
      orbit.current.zoom = Math.max(ZOOM.min, Math.min(ZOOM.max, orbit.current.grabZoom / e.scale));
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch);

  return (
    <GestureDetector gesture={gesture}>
      <Scene3D
        label="Tu casa en 3D"
        poster={poster}
        look={{ zenith: "#7da5c8", horizon: "#ecdfc9", ground: "#cdb78f", sun: "#ffe8c8", sunElevation: 42, sunAzimuth: 40, haze: 0.3 }}
        camera={{ fov: 32, near: 0.3, far: 400, position: [12, 6, 14], target: [0, 1.6, 0] }}
        setup={setup}
        frame={frame}
        style={{ flex: 1 }}
      >
        <View pointerEvents="none" className="absolute bottom-[10px] left-0 right-0 items-center">
          <Text className="rounded-full bg-black/40 px-3 py-1 text-[13px] leading-[18px] text-white">Arrastrá para girar · pellizcá para acercar</Text>
        </View>
      </Scene3D>
    </GestureDetector>
  );
}
