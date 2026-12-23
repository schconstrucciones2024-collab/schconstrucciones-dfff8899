// Arma la casa del diseñador con three.js a partir de un diseño. Solo three: lo usan la escena del teléfono y su imagen fija.
import * as THREE from "three/webgpu";

import { DECK_DEPTH, STOREY_HEIGHT, designOpenings, type Design } from "@/lib/disenador";

export type HouseMaterials = {
  wall: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  door: THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  base: THREE.MeshStandardMaterial;
  contact: THREE.MeshBasicMaterial;
};

const WALL_COLORS: Record<string, string> = {
  rustica: "#9c6c44",
  moderna: "#e6dfd2",
  allwood: "#c8985f",
  esencial: "#dcd4c6",
  clasica: "#cdc4b4",
};
const ROOF_COLORS: Record<string, string> = { rustica: "#3d4144", moderna: "#34373a", allwood: "#3d4144", esencial: "#6d7073", clasica: "#8b8780" };

const OVERHANG = 0.4;
const ROOF_THICKNESS = 0.12;

export function makeHouseMaterials(): HouseMaterials {
  return {
    wall: new THREE.MeshStandardMaterial({ color: WALL_COLORS["rustica"], roughness: 0.85, side: THREE.DoubleSide }),
    trim: new THREE.MeshStandardMaterial({ color: "#2f2c29", roughness: 0.7 }),
    roof: new THREE.MeshStandardMaterial({ color: ROOF_COLORS["rustica"], roughness: 0.55, metalness: 0.25 }),
    glass: new THREE.MeshStandardMaterial({ color: "#6f8fa3", roughness: 0.15, metalness: 0.35 }),
    door: new THREE.MeshStandardMaterial({ color: "#6a4526", roughness: 0.7 }),
    deck: new THREE.MeshStandardMaterial({ color: "#a98058", roughness: 0.9 }),
    base: new THREE.MeshStandardMaterial({ color: "#8f8a82", roughness: 0.95 }),
    contact: new THREE.MeshBasicMaterial({ color: "#3a2f22", transparent: true, opacity: 0.28, depthWrite: false }),
  };
}

/** Altura del piso de planta baja sobre el terreno: pilotes en Woodframe, platea en tradicional. */
export const baseHeight = (d: Design): number => (d.system === "woodframe" ? 0.6 : 0.2);

/** Altura que suma el techo sobre la última planta. */
export function roofRise(d: Design): number {
  if (d.techo === "dos-aguas") return Math.min(1.9, d.fondo * 0.24);
  if (d.techo === "un-agua") return Math.min(1.5, d.fondo * 0.16);
  return 0.2;
}

export const houseHeight = (d: Design): number => baseHeight(d) + d.plantas * STOREY_HEIGHT + roofRise(d);

function box(w: number, h: number, depth: number, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), material);
  mesh.position.set(x, y, z);
  return mesh;
}

/** Triángulos sueltos (sin índices), con normales planas. */
function facets(points: number[], material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

/** Construye la casa centrada en el origen: el frente mira a +Z y el terreno está en y = 0. */
export function buildHouse(d: Design, m: HouseMaterials): THREE.Group {
  const house = new THREE.Group();
  const finish = d.category[d.system];
  m.wall.color.set(WALL_COLORS[finish] ?? WALL_COLORS["rustica"]!);
  m.roof.color.set(ROOF_COLORS[finish] ?? ROOF_COLORS["rustica"]!);

  const w = d.frente;
  const depth = d.fondo;
  const base = baseHeight(d);
  const deckDepth = d.deck ? DECK_DEPTH : 0;
  const total = depth + deckDepth;

  // Oscurecimiento donde la casa toca el terreno.
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.9, total + 0.9), m.contact);
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0, 0.02, deckDepth / 2);
  house.add(contact);

  // Apoyo: pilotes y plataforma de madera, o platea.
  if (d.system === "woodframe") {
    house.add(box(w + 0.1, 0.16, total + 0.1, m.deck, 0, base - 0.08, deckDepth / 2));
    const cols = Math.max(2, Math.round(w / 3) + 1);
    const rows = Math.max(2, Math.round(total / 3) + 1);
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, base - 0.16, 0.2), m.trim, cols * rows);
    const at = new THREE.Matrix4();
    let i = 0;
    for (let cx = 0; cx < cols; cx++) {
      for (let rz = 0; rz < rows; rz++) {
        at.setPosition(-w / 2 + 0.2 + (cx * (w - 0.4)) / (cols - 1), (base - 0.16) / 2, -depth / 2 + 0.2 + (rz * (total - 0.4)) / (rows - 1));
        posts.setMatrixAt(i++, at);
      }
    }
    posts.instanceMatrix.needsUpdate = true;
    house.add(posts);
  } else {
    house.add(box(w + 0.3, base, depth + 0.3, m.base, 0, base / 2, 0));
    if (d.deck) house.add(box(w + 0.3, base - 0.06, deckDepth, m.base, 0, (base - 0.06) / 2, depth / 2 + deckDepth / 2 + 0.15));
  }
  // Escalón de entrada, frente a la puerta.
  house.add(box(1.4, base / 2, 0.35, d.system === "woodframe" ? m.deck : m.base, -w / 4, base / 4, depth / 2 + deckDepth + 0.25));

  // Paredes: un volumen por planta y una faja entre plantas.
  for (let floor = 0; floor < d.plantas; floor++) {
    const y0 = base + floor * STOREY_HEIGHT;
    house.add(box(w, STOREY_HEIGHT, depth, m.wall, 0, y0 + STOREY_HEIGHT / 2, 0));
    if (floor > 0) house.add(box(w + 0.06, 0.14, depth + 0.06, m.trim, 0, y0, 0));
  }

  // Aberturas: marco, y vidrio o puerta apenas por delante de la pared.
  for (const o of designOpenings(d)) {
    const y = base + o.floor * STOREY_HEIGHT + o.sill + o.height / 2;
    const alongX = o.wall === "frente" || o.wall === "fondo";
    const sign = o.wall === "frente" || o.wall === "derecha" ? 1 : -1;
    const out = (alongX ? depth : w) / 2;
    const fill = o.kind === "puerta" ? m.door : m.glass;
    if (alongX) {
      house.add(box(o.width + 0.14, o.height + 0.14, 0.08, m.trim, o.offset, y, sign * out));
      house.add(box(o.width, o.height, 0.1, fill, o.offset, y, sign * (out + 0.01)));
    } else {
      house.add(box(0.08, o.height + 0.14, o.width + 0.14, m.trim, sign * out, y, o.offset));
      house.add(box(0.1, o.height, o.width, fill, sign * (out + 0.01), y, o.offset));
    }
  }

  // Techo.
  const top = base + d.plantas * STOREY_HEIGHT;
  const rise = roofRise(d);
  const roofW = w + OVERHANG * 2;
  const hw = w / 2;
  const hd = depth / 2;
  if (d.techo === "plano") {
    house.add(box(roofW, rise, depth + OVERHANG * 2, m.roof, 0, top + rise / 2, 0));
  } else if (d.techo === "un-agua") {
    // Cae hacia el fondo: el frente queda alto.
    const angle = Math.atan2(rise, depth);
    const slab = box(roofW, ROOF_THICKNESS, (depth + OVERHANG * 2) / Math.cos(angle), m.roof, 0, top + rise / 2 + ROOF_THICKNESS / 2, 0);
    slab.rotation.x = -angle;
    house.add(slab);
    house.add(
      facets(
        [
          -hw, top, -hd, -hw, top, hd, -hw, top + rise, hd,
          hw, top, -hd, hw, top + rise, hd, hw, top, hd,
          -hw, top, hd, hw, top, hd, hw, top + rise, hd,
          -hw, top, hd, hw, top + rise, hd, -hw, top + rise, hd,
        ],
        m.wall,
      ),
    );
  } else {
    // Dos aguas con la cumbrera paralela al frente.
    const angle = Math.atan2(rise, hd);
    const run = hd + OVERHANG;
    const drop = run * Math.tan(angle);
    for (const side of [1, -1]) {
      const slab = box(roofW, ROOF_THICKNESS, run / Math.cos(angle), m.roof, 0, top + rise - drop / 2 + ROOF_THICKNESS / 2, (side * run) / 2);
      slab.rotation.x = side * angle;
      house.add(slab);
    }
    house.add(box(roofW, 0.1, 0.3, m.trim, 0, top + rise + ROOF_THICKNESS, 0));
    house.add(facets([-hw, top, -hd, -hw, top, hd, -hw, top + rise, 0, hw, top, hd, hw, top, -hd, hw, top + rise, 0], m.wall));
  }
  return house;
}

/** Libera las geometrías de una casa que se reemplaza; los materiales se comparten y siguen vivos. */
export function disposeHouse(house: THREE.Object3D): void {
  house.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
  });
}

/** Distancia de cámara que deja toda la casa en cuadro. */
export const fitDistance = (d: Design): number => Math.max(d.frente, d.fondo + (d.deck ? DECK_DEPTH : 0)) * 1.55 + houseHeight(d) * 1.1 + 5;

/** Terreno y arbustos alrededor de la casa; se arma una sola vez. */
export function buildSite(): THREE.Group {
  const site = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 48), new THREE.MeshStandardMaterial({ color: "#cdb78f", roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  site.add(ground);
  const shrubs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: "#7f9b6c", roughness: 1 }), 14);
  const at = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const where = new THREE.Vector3();
  for (let i = 0; i < 14; i++) {
    // Repartidos en un anillo fuera del mayor tamaño de casa, con tamaños desparejos.
    const angle = i * 2.399;
    const radius = 15 + ((i * 7) % 5) * 2.6;
    const size = 0.7 + ((i * 3) % 4) * 0.28;
    where.set(Math.cos(angle) * radius, size * 0.35, Math.sin(angle) * radius);
    scale.set(size * 1.4, size * 0.7, size * 1.2);
    shrubs.setMatrixAt(i, at.compose(where, turn, scale));
  }
  shrubs.instanceMatrix.needsUpdate = true;
  site.add(shrubs);
  return site;
}
