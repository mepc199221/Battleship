import * as THREE from 'three';
import type { coord, ship_id } from '../engine/types';

/**
 * Modelos 3D procedurales de la flota (sin archivos externos).
 * Unidades: 1 casilla = 1 unidad. El buque mide `length` en el eje X local, con la proa en -X
 * (la casilla de origen), y se coloca sobre un plano XZ donde X = columna y Z = fila.
 */

export type ghost_state = 'valid' | 'invalid';

export interface ship_model_options {
  sunk?: boolean;
  ghost?: ghost_state;
}

const palette = {
  hull: 0x475569,
  hull_dark: 0x334155,
  deck: 0x64748b,
  flight_deck: 0x707a88,
  light: 0x94a3b8,
  white: 0xf1f5f9,
  funnel: 0x1f2937,
  sub: 0x1e293b,
  ghost_valid: 0x22c55e,
  ghost_invalid: 0xef4444,
};

const half_pi = Math.PI / 2;
const height_boost = 1.7;

function mat(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.25 });
}

function mesh(geometry: THREE.BufferGeometry, color: number): THREE.Mesh {
  const m = new THREE.Mesh(geometry, mat(color));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function box(size_x: number, size_y: number, size_z: number, x: number, y_base: number, z: number, color: number): THREE.Mesh {
  const m = mesh(new THREE.BoxGeometry(size_x, size_y, size_z), color);
  m.position.set(x, y_base + size_y / 2, z);
  return m;
}

function cylinder(radius: number, height: number, x: number, y_base: number, z: number, color: number): THREE.Mesh {
  const m = mesh(new THREE.CylinderGeometry(radius, radius * 1.05, height, 16), color);
  m.position.set(x, y_base + height / 2, z);
  return m;
}

/** Casco con proa puntiaguda en -X, extruido hacia arriba. */
function hull(length: number, width: number, height: number, y_base: number, color: number): THREE.Mesh {
  const bow = Math.min(0.9, length * 0.28);
  const s = new THREE.Shape();
  s.moveTo(-length / 2, 0);
  s.quadraticCurveTo(-length / 2 + bow * 0.45, width / 2, -length / 2 + bow, width / 2);
  s.lineTo(length / 2 - 0.1, width / 2);
  s.lineTo(length / 2, width / 2 - 0.08);
  s.lineTo(length / 2, -width / 2 + 0.08);
  s.lineTo(length / 2 - 0.1, -width / 2);
  s.lineTo(-length / 2 + bow, -width / 2);
  s.quadraticCurveTo(-length / 2 + bow * 0.45, -width / 2, -length / 2, 0);
  const geometry = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: false });
  geometry.rotateX(-half_pi); // la extrusión (Z) pasa a ser altura (Y)
  const m = mesh(geometry, color);
  m.position.y = y_base;
  return m;
}

/** Torreta con uno o dos cañones apuntando a proa (-X). */
function turret(x: number, y_base: number, radius: number, barrels: 1 | 2): THREE.Group {
  const g = new THREE.Group();
  g.add(cylinder(radius, 0.09, x, y_base, 0, palette.hull_dark));
  const offsets = barrels === 2 ? [-radius * 0.45, radius * 0.45] : [0];
  for (const z of offsets) g.add(box(radius * 2.1, 0.035, 0.035, x - radius * 1.2, y_base + 0.045, z, palette.funnel));
  return g;
}

function build_carrier(g: THREE.Group): void {
  g.add(hull(5, 0.86, 0.22, 0, palette.hull));
  g.add(hull(4.9, 1.0, 0.05, 0.22, palette.flight_deck));
  g.add(box(3.6, 0.006, 0.035, 0.1, 0.271, 0, palette.white)); // línea central de pista
  for (let i = 0; i < 6; i++) g.add(box(0.18, 0.006, 0.025, -1.5 + i * 0.62, 0.271, 0.18, palette.white));
  g.add(box(0.55, 0.36, 0.2, 0.7, 0.27, 0.36, palette.hull_dark)); // isla
  g.add(box(0.3, 0.14, 0.16, 0.66, 0.63, 0.36, palette.hull));
  g.add(cylinder(0.015, 0.3, 0.8, 0.77, 0.36, palette.light)); // mástil
  g.add(box(0.1, 0.02, 0.2, 0.8, 1.0, 0.36, palette.light)); // radar
  for (const [x, z] of [[-1.5, -0.25], [-0.85, -0.25], [1.5, -0.2]] as const) {
    g.add(box(0.28, 0.035, 0.06, x, 0.275, z, palette.light)); // fuselaje
    g.add(box(0.07, 0.02, 0.3, x + 0.02, 0.28, z, palette.light)); // alas
  }
}

function build_battleship(g: THREE.Group): void {
  g.add(hull(4, 0.74, 0.2, 0, palette.hull));
  g.add(box(3.2, 0.02, 0.4, 0, 0.2, 0, palette.deck));
  g.add(turret(-1.2, 0.2, 0.17, 2));
  g.add(turret(-0.6, 0.2, 0.17, 2));
  g.add(turret(1.25, 0.2, 0.17, 2));
  g.add(box(0.55, 0.3, 0.32, 0.35, 0.2, 0, palette.hull_dark));
  g.add(box(0.26, 0.2, 0.22, 0.32, 0.5, 0, palette.hull));
  g.add(cylinder(0.015, 0.3, 0.32, 0.7, 0, palette.light));
  g.add(cylinder(0.075, 0.26, 0.72, 0.2, 0, palette.funnel));
}

function build_cruiser(g: THREE.Group): void {
  g.add(hull(3, 0.62, 0.17, 0, palette.hull));
  g.add(turret(-0.85, 0.17, 0.14, 2));
  g.add(turret(0.95, 0.17, 0.14, 1));
  g.add(box(0.45, 0.24, 0.26, 0.1, 0.17, 0, palette.hull_dark));
  g.add(box(0.2, 0.16, 0.18, 0.08, 0.41, 0, palette.hull));
  g.add(cylinder(0.012, 0.24, 0.08, 0.57, 0, palette.light));
  g.add(cylinder(0.06, 0.2, 0.42, 0.17, 0, palette.funnel));
}

function build_submarine(g: THREE.Group): void {
  const body = mesh(new THREE.CapsuleGeometry(0.2, 2.2, 8, 20), palette.sub);
  body.rotation.z = half_pi; // el eje de la cápsula pasa de Y a X
  body.scale.set(1, 1, 0.95);
  body.position.y = 0.2;
  g.add(body);
  g.add(box(0.4, 0.26, 0.17, 0.25, 0.3, 0, palette.hull_dark)); // torre de mando
  g.add(cylinder(0.012, 0.2, 0.3, 0.56, 0, palette.light)); // periscopio
  g.add(box(0.16, 0.02, 0.4, 1.1, 0.22, 0, palette.hull_dark)); // timones de popa
}

function build_destroyer(g: THREE.Group): void {
  g.add(hull(2, 0.5, 0.15, 0, palette.hull));
  g.add(turret(-0.5, 0.15, 0.11, 1));
  g.add(box(0.4, 0.2, 0.22, 0.1, 0.15, 0, palette.hull_dark));
  g.add(box(0.18, 0.13, 0.15, 0.08, 0.35, 0, palette.hull));
  g.add(cylinder(0.05, 0.17, 0.5, 0.15, 0, palette.funnel));
}

const builders: Record<ship_id, (g: THREE.Group) => void> = {
  carrier: build_carrier,
  battleship: build_battleship,
  cruiser: build_cruiser,
  submarine: build_submarine,
  destroyer: build_destroyer,
};

function each_material(root: THREE.Object3D, fn: (m: THREE.MeshStandardMaterial) => void): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) fn(o.material as THREE.MeshStandardMaterial);
  });
}

/** Modelo de un buque, con la proa en -X, centrado en el origen. */
export function build_ship_model(id: ship_id, options: ship_model_options = {}): THREE.Group {
  const model = new THREE.Group();
  builders[id](model);

  if (options.sunk) {
    each_material(model, (m) => {
      m.color.multiplyScalar(0.3);
      m.emissive.set(0x2a0500);
    });
    model.rotation.x = 0.22; // escorado
    model.position.y = -0.12;
  }
  if (options.ghost) {
    const tint = options.ghost === 'valid' ? palette.ghost_valid : palette.ghost_invalid;
    each_material(model, (m) => {
      m.color.set(tint);
      m.emissive.set(tint);
      m.emissiveIntensity = 0.25;
      m.transparent = true;
      m.opacity = 0.55;
    });
    model.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = false;
    });
  }

  model.scale.y *= height_boost; // más volumen: se aprecian los costados al borde del tablero
  const holder = new THREE.Group();
  holder.add(model);
  return holder;
}

/** Orientación y centro de un buque a partir de sus casillas (la primera es la proa). */
export function ship_transform(cells: coord[]): { x: number; z: number; vertical: boolean } {
  const rows = cells.map((c) => c.row);
  const cols = cells.map((c) => c.col);
  const vertical = cells.length > 1 && cells[0].row !== cells[1].row;
  return {
    x: (Math.min(...cols) + Math.max(...cols) + 1) / 2,
    z: (Math.min(...rows) + Math.max(...rows) + 1) / 2,
    vertical,
  };
}

/** Coloca un modelo sobre sus casillas del tablero. */
export function place_model(model: THREE.Object3D, cells: coord[]): void {
  const { x, z, vertical } = ship_transform(cells);
  model.position.x = x;
  model.position.z = z;
  model.rotation.y = vertical ? -half_pi : 0; // proa (-X) pasa a -Z: hacia la fila menor
}

export interface fire_options {
  /** Escala de las llamas (los buques hundidos arden más que los solo alcanzados). */
  size?: number;
  /** Columna de humo que sube desde las llamas. */
  smoke?: boolean;
}

interface fire_parts {
  cones: THREE.Mesh[];
  puffs: THREE.Mesh[];
  phase: number;
  base_y: number;
}

/** Llamas: tres conos superpuestos (rojo, naranja y amarillo) y humo. Se animan con `animate_fire`. */
export function build_fire(options: fire_options = {}): THREE.Group {
  const size = options.size ?? 1;
  const g = new THREE.Group();
  const layers: [number, number, number][] = [
    [0.14, 0.52, 0xff4d00],
    [0.1, 0.4, 0xff9a1f],
    [0.055, 0.26, 0xffe27a],
  ];
  const cones = layers.map(([radius, height, color]) => {
    const geometry = new THREE.ConeGeometry(radius * size, height * size, 10);
    geometry.translate(0, (height * size) / 2, 0); // la base de la llama queda en y = 0
    const cone = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 }));
    g.add(cone);
    return cone;
  });
  const puffs: THREE.Mesh[] = [];
  if (options.smoke) {
    for (let i = 0; i < 3; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.1 * size, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2b2b2b, transparent: true, opacity: 0.45 }));
      g.add(puff);
      puffs.push(puff);
    }
  }
  const parts: fire_parts = { cones, puffs, phase: Math.random() * 6.28, base_y: 0 };
  g.userData.fire = parts;
  animate_fire(g, 0);
  return g;
}

/** Parpadeo de las llamas y ascenso del humo en el instante `t` (segundos). */
export function animate_fire(group: THREE.Object3D, t: number): void {
  const parts = group.userData.fire as fire_parts | undefined;
  if (!parts) return;
  parts.cones.forEach((cone, i) => {
    cone.scale.y = 1 + 0.28 * Math.sin(t * 12 + parts.phase + i * 1.3);
    cone.scale.x = cone.scale.z = 1 + 0.14 * Math.sin(t * 16 + parts.phase + i * 2.1);
    cone.rotation.y = t * (1.5 + i);
  });
  parts.puffs.forEach((puff, i) => {
    const progress = (t * 0.45 + i / parts.puffs.length + parts.phase) % 1;
    puff.position.set(Math.sin(progress * 6 + i) * 0.08, 0.5 + progress * 0.9, 0);
    puff.scale.setScalar(0.6 + progress * 1.4);
    (puff.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - progress);
  });
}

export function dispose_object(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of materials) m.dispose();
    }
  });
}

let webgl_support: boolean | null = null;

/** ¿Puede este navegador crear un contexto WebGL? (el resultado se guarda). */
export function supports_webgl(): boolean {
  if (webgl_support !== null) return webgl_support;
  try {
    const canvas = document.createElement('canvas');
    webgl_support = Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    webgl_support = false;
  }
  return webgl_support;
}
