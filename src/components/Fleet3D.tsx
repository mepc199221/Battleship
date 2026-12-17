import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { board_size, type board, type coord, type ship_id } from '../engine/types';
import { coord_key, is_ship_sunk } from '../engine/board';
import { is_test_mode } from '../services/test_mode';
import { animate_fire, build_fire, build_ship_model, dispose_object, place_model } from '../services/ship_models';

export interface fleet_area {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ship_preview {
  id: ship_id;
  cells: coord[];
  valid: boolean;
}

interface fleet_3d_props {
  board: board;
  /** `all`: todos los buques (flota aliada). `sunk`: solo los hundidos (flota enemiga). */
  mode: 'all' | 'sunk';
  preview?: ship_preview | null;
  /** Rectángulo (en px, dentro del tablero) que ocupan las 10x10 casillas. */
  area: fleet_area;
  variant: string;
}

interface scene_refs {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  fleet: THREE.Group;
  render: () => void;
  stop: () => void;
}

const fov = 42;
/** Margen (en casillas) que el lienzo se extiende fuera del tablero, para no recortar los buques de los bordes. */
const margin_cells = 0.5;
/** Cuadros por segundo de la animación (balanceo y fuego): suficiente y barato para la CPU/GPU. */
const animation_fps = 24;

/**
 * Capa transparente con la flota en 3D, vista desde arriba, alineada con las casillas.
 * No intercepta el ratón: los clics siguen llegando a las casillas.
 */
export default function Fleet3D({ board, mode, preview, area, variant }: fleet_3d_props) {
  const container_ref = useRef<HTMLDivElement>(null);
  const three_ref = useRef<scene_refs | null>(null);
  const ships_drawn = useRef(0);

  // Escena, cámara, luces y bucle de animación (una sola vez).
  useEffect(() => {
    const container = container_ref.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      return; // sin WebGL: el tablero 2D sigue funcionando
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    // En modo de prueba (sin GPU, muchas pruebas en paralelo) se dibuja solo al cambiar algo y sin sombras.
    const animated = !is_test_mode();
    renderer.shadowMap.enabled = animated;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.position.set(7, 14, 9);
    sun.target.position.set(board_size / 2, 0, board_size / 2);
    sun.castShadow = animated;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
    sun.shadow.bias = -0.0005;
    scene.add(sun, sun.target);

    // Plano invisible que solo recibe las sombras de los buques.
    const shadow_floor = new THREE.Mesh(new THREE.PlaneGeometry(board_size, board_size), new THREE.ShadowMaterial({ opacity: 0.4 }));
    shadow_floor.rotation.x = -Math.PI / 2;
    shadow_floor.position.set(board_size / 2, 0, board_size / 2);
    shadow_floor.receiveShadow = true;
    scene.add(shadow_floor);

    const fleet = new THREE.Group();
    scene.add(fleet);

    // Cámara cenital: Z crece hacia abajo en pantalla (fila 1 arriba) y X hacia la derecha.
    const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
    camera.up.set(0, 0, -1);

    const fit = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const half = board_size / 2;
      const half_view = half + margin_cells;
      const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
      const distance = Math.max(half_view / tan, half_view / (tan * camera.aspect));
      camera.position.set(half, distance, half);
      camera.lookAt(half, 0, half);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(container);

    // Balanceo suave de los buques a flote y parpadeo del fuego.
    const clock = new THREE.Clock();
    const render = () => renderer.render(scene, camera);
    let frame = 0;
    let last_frame = 0;
    const animate = (now: number) => {
      frame = requestAnimationFrame(animate);
      if (document.hidden || now - last_frame < 1000 / animation_fps) return;
      last_frame = now;
      const t = clock.getElapsedTime();
      for (const child of fleet.children) {
        const { bob_phase, flame } = child.userData as { bob_phase?: number; flame?: boolean };
        if (bob_phase !== undefined) child.position.y = Math.sin(t * 1.3 + bob_phase) * 0.014;
        if (flame) animate_fire(child, t);
      }
      render();
    };
    if (animated) frame = requestAnimationFrame(animate);

    const stop = () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
    three_ref.current = { renderer, scene, camera, fleet, render, stop };

    return () => {
      stop();
      dispose_object(scene);
      renderer.dispose();
      renderer.domElement.remove();
      three_ref.current = null;
    };
  }, []);

  // Reconstruye los buques cuando cambia el tablero o la vista previa.
  useEffect(() => {
    const refs = three_ref.current;
    if (!refs) return;
    const { fleet } = refs;
    for (const child of [...fleet.children]) {
      fleet.remove(child);
      dispose_object(child);
    }

    let drawn = 0;
    board.ships.forEach((ship, index) => {
      const sunk = is_ship_sunk(board, ship);
      if (mode === 'sunk' && !sunk) return;
      const model = build_ship_model(ship.id, { sunk });
      place_model(model, ship.cells);
      if (!sunk) model.userData.bob_phase = index * 1.7;
      fleet.add(model);
      drawn++;

      // Fuego en las casillas alcanzadas (en todas, si el buque está hundido).
      for (const cell of ship.cells) {
        if (!sunk && board.shots[coord_key(cell)] !== 'hit') continue;
        const flame = build_fire({ size: sunk ? 1.8 : 0.9, smoke: sunk });
        flame.position.set(cell.col + 0.5, sunk ? 0.18 : 0.3, cell.row + 0.5);
        flame.userData.flame = true;
        fleet.add(flame);
      }
    });

    if (preview) {
      const ghost = build_ship_model(preview.id, { ghost: preview.valid ? 'valid' : 'invalid' });
      place_model(ghost, preview.cells);
      ghost.position.y = 0.04;
      fleet.add(ghost);
    }
    refs.render(); // sin bucle de animación (modo de prueba) hay que dibujar a mano
    ships_drawn.current = drawn;
    if (container_ref.current) {
      container_ref.current.dataset.ships = String(drawn);
      container_ref.current.dataset.fires = String(fleet.children.filter((c) => c.userData.flame).length);
    }
  }, [board, mode, preview]);

  const pad_x = (area.width / board_size) * margin_cells;
  const pad_y = (area.height / board_size) * margin_cells;

  return (
    <div
      ref={container_ref}
      aria-hidden
      data-testid={`${variant}-fleet-3d`}
      data-ships="0"
      className="pointer-events-none absolute z-20"
      style={{ left: area.left - pad_x, top: area.top - pad_y, width: area.width + 2 * pad_x, height: area.height + 2 * pad_y }}
    />
  );
}
