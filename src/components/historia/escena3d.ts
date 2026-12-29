import * as THREE from 'three';
import { pantalla_barco, proyectar, proyectar_caja, type evento_sim, type Simulacion, type objeto_sim, type tipo_objeto, type tipo_caja } from '../../engine/historia';
import { build_ship_model, dispose_object } from '../../services/ship_models';
import { dibujar_icono_caja } from './cajas';
import type { disparo_dibujado, estadisticas_vista, fugas_vista, opciones_vista, rafaga_dibujada, vista_historia } from './vista';

const fov = 50;
const altura_camara = 4;
/** Cabeceo para que el horizonte quede en y = 0,4 de la pantalla (igual que el motor). */
const cabeceo = Math.atan(0.2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
const y_min = 0.41;
const arco_vida = 0.3;

interface entrada {
  raiz: THREE.Group;
  barra: THREE.Group;
  relleno: THREE.Mesh;
  tipo: tipo_objeto;
  fase: number;
  vida: number;
  /** Marcas de estado sobre la barra de vida: llama (Fuego), rombo (Corrosión) y cristal (Hielo). Formas distintas, no solo color. */
  marca_fuego: THREE.Mesh;
  marca_corrosion: THREE.Mesh;
  marca_hielo: THREE.Mesh;
}

/** Colores de los destellos de poderes (cian = Escudo y Hielo, naranja = Fuego, verde = Corrosión, blanco = Rayo). */
type color_destello = 'cian' | 'naranja' | 'verde' | 'blanco';
const colores_destello: Record<color_destello, number> = { cian: 0x67e8f9, naranja: 0xff6a00, verde: 0xa3e635, blanco: 0xfffbeb };
const lista_colores: color_destello[] = ['cian', 'naranja', 'verde', 'blanco'];

interface particula {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  vida: number;
  max: number;
  base: number;
}

/** Escena 3D: barco propio, mar, rocas, barcos, misiles y jefe, posicionados exactamente donde el motor los proyecta. */
export class Escena3D implements vista_historia {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(fov, 1, 0.5, 3000);
  private raycaster = new THREE.Raycaster();
  private entradas = new Map<number, entrada>();
  private barco: THREE.Group;
  private espuma: THREE.Mesh[] = [];
  private particulas: particula[] = [];
  private rastro: THREE.Mesh;
  private rastro_vida = 0;
  /** Destino (mundo) del rayo visible mientras dura; su origen sigue al cañón del barco. */
  private rastro_destino = new THREE.Vector3();
  private proyectiles: { mesh: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; t: number; dur: number }[] = [];
  private impactos: { en: number; f: () => void }[] = [];
  /** Cajas de recompensa visibles (cubo con el símbolo en sus caras) y recursos compartidos de todas ellas. */
  private cajas = new Map<number, THREE.Mesh>();
  private geo_caja = new THREE.BoxGeometry(1.4, 1.4, 1.4);
  private mat_caja: Record<tipo_caja, THREE.MeshBasicMaterial>;
  /** Los 4 misiles de la ráfaga del Radio: salen escalonados del cañón (t < 0 = aún no salió). */
  private misiles_radio: { mesh: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; t: number; dur: number }[] = [];
  private ultima_rafaga_dibujada: rafaga_dibujada | null = null;
  private x_barco_vis = 0;
  private ultimo: disparo_dibujado | null = null;
  private sacudida = 0;
  private reloj = 0;
  private desde_dibujo = 0;
  private observador: ResizeObserver;
  private geo_barra = new THREE.PlaneGeometry(1, 1);
  private mat_fondo = new THREE.MeshBasicMaterial({ color: 0x020617, depthTest: false });
  private mat_barra = [0x22c55e, 0xfbbf24, 0xef4444].map((c) => new THREE.MeshBasicMaterial({ color: c, depthTest: false }));
  private compartidos: { dispose(): void }[] = [];
  private v = new THREE.Vector3();
  private plano = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private ray = new THREE.Ray();
  private calidad_baja = false;
  /** Partículas permitidas a la vez (se recorta en calidad reducida). */
  private max_particulas = 64;
  /** Escudo: esfera de malla alrededor del barco (cian con 2 impactos, ámbar con 1) y destellos/arcos de los poderes (grupos fijos). */
  private escudo!: THREE.Mesh;
  private mat_escudo!: Record<'entero' | 'dañado', THREE.MeshBasicMaterial>;
  private destellos: { mesh: THREE.Mesh; t: number; dur: number; base: number; crece: boolean }[] = [];
  private mats_destello!: Record<color_destello, THREE.MeshBasicMaterial>;
  private arcos: { mesh: THREE.Mesh; t: number }[] = [];
  private geo_marca_fuego = new THREE.ConeGeometry(0.28, 0.6, 6);
  private geo_marca_corrosion = new THREE.OctahedronGeometry(0.3, 0);
  private geo_marca_hielo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
  private mats_marca: Record<'fuego' | 'corrosion' | 'hielo', THREE.MeshBasicMaterial> = {
    fuego: new THREE.MeshBasicMaterial({ color: 0xff6a00, depthTest: false }),
    corrosion: new THREE.MeshBasicMaterial({ color: 0xa3e635, depthTest: false }),
    hielo: new THREE.MeshBasicMaterial({ color: 0x67e8f9, depthTest: false }),
  };
  private espuma_activa = 14;

  constructor(private contenedor: HTMLElement, private opciones: opciones_vista) {
    // Lanza si no hay WebGL: el llamador usa la vista 2D.
    this.renderer = new THREE.WebGLRenderer({ antialias: !opciones.reducido, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.ratio_pixel());
    this.renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;touch-action:pan-y';
    contenedor.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x0b2438);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const sol = new THREE.DirectionalLight(0xfff1dc, 2.4);
    sol.position.set(-20, 40, 10);
    this.scene.add(sol);

    this.camera.position.set(0, altura_camara, 0);
    this.camera.rotation.x = -cabeceo;

    // Mar y cielo.
    const geo_mar = new THREE.PlaneGeometry(4000, 4000);
    const mat_mar = new THREE.MeshStandardMaterial({ color: 0x0d4f73, roughness: 0.5, metalness: 0.3 });
    const mar = new THREE.Mesh(geo_mar, mat_mar);
    mar.rotation.x = -Math.PI / 2;
    this.scene.add(mar);
    const geo_cielo = new THREE.PlaneGeometry(6000, 1500, 1, 1);
    const colores = new Float32Array(4 * 3);
    [new THREE.Color(0x07182a), new THREE.Color(0x07182a), new THREE.Color(0x4b86a8), new THREE.Color(0x4b86a8)].forEach((c, i) => c.toArray(colores, i * 3));
    geo_cielo.setAttribute('color', new THREE.BufferAttribute(colores, 3));
    const mat_cielo = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const cielo = new THREE.Mesh(geo_cielo, mat_cielo);
    cielo.position.set(0, 700, -1900);
    this.scene.add(cielo);
    this.compartidos.push(geo_mar, mat_mar, geo_cielo, mat_cielo);

    // Líneas de espuma que vienen hacia el barco: dan sensación de avance.
    const geo_espuma = new THREE.PlaneGeometry(1, 0.06);
    const mat_espuma = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false });
    this.compartidos.push(geo_espuma, mat_espuma);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(geo_espuma, mat_espuma);
      m.rotation.x = -Math.PI / 2;
      m.userData.ox = ((i * 37) % 23) / 23 - 0.5;
      this.scene.add(m);
      this.espuma.push(m);
    }

    // Barco propio: mismo modelo y paleta que la flota del tablero.
    this.barco = this.modelo_normalizado(() => {
      const m = build_ship_model('battleship');
      m.rotation.y = -Math.PI / 2;
      // Contraste: el casco gris oscuro se perdía sobre el agua oscura. Más claro y con un brillo azulado propio.
      m.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          const mt = o.material as THREE.MeshStandardMaterial;
          mt.color.lerp(new THREE.Color(0xe2eaf3), 0.55);
          mt.emissive.set(0x2b5c8f);
        }
      });
      return m;
    });
    this.scene.add(this.barco);
    // Halo claro alrededor del barco propio (se recoloca con él): lo separa del agua oscura.
    const geo_halo = new THREE.RingGeometry(0.5, 0.68, 32);
    const mat_halo = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
    const halo = new THREE.Mesh(geo_halo, mat_halo);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.03;
    halo.scale.set(1, 2.1, 1);
    this.barco.add(halo);
    this.compartidos.push(geo_halo, mat_halo);

    // Escudo (Fase 2): esfera de malla alrededor del barco, visible mientras le queden impactos por absorber.
    const geo_escudo = new THREE.SphereGeometry(1, 14, 10);
    this.mat_escudo = {
      entero: new THREE.MeshBasicMaterial({ color: 0x7dd3fc, wireframe: true, transparent: true, opacity: 0.75, depthWrite: false }),
      dañado: new THREE.MeshBasicMaterial({ color: 0xfbbf24, wireframe: true, transparent: true, opacity: 0.75, depthWrite: false }),
    };
    this.escudo = new THREE.Mesh(geo_escudo, this.mat_escudo.entero);
    this.escudo.position.y = 0.45;
    this.escudo.scale.set(0.95, 0.85, 1.25);
    this.escudo.visible = false;
    this.barco.add(this.escudo);
    this.compartidos.push(geo_escudo, this.mat_escudo.entero, this.mat_escudo.dañado);
    this.compartidos.push(this.geo_marca_fuego, this.geo_marca_corrosion, this.geo_marca_hielo, ...Object.values(this.mats_marca));

    // Partículas (grupo fijo reutilizado) y estela del cañonazo.
    const geo_p = new THREE.SphereGeometry(0.5, 6, 4);
    const mats = { fuego: 0xffa21a, humo: 0x888888, chispa: 0xfff4c2, agua: 0xcfefff };
    const mats_p = Object.values(mats).map((c) => new THREE.MeshBasicMaterial({ color: c }));
    this.compartidos.push(geo_p, ...mats_p, this.geo_barra, this.mat_fondo, ...this.mat_barra);
    const n = opciones.reducido ? 24 : 64;
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(geo_p, mats_p[i % mats_p.length]);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particulas.push({ mesh, v: new THREE.Vector3(), vida: 0, max: 1, base: 1 });
    }
    const geo_rastro = new THREE.BoxGeometry(1, 1, 1);
    const mat_rastro = new THREE.MeshBasicMaterial({ color: 0xfde68a });
    this.compartidos.push(geo_rastro, mat_rastro);
    // Destellos de poderes (8) y segmentos del Rayo (3: principal + 2 saltos).
    this.mats_destello = Object.fromEntries(lista_colores.map((c) => [c, new THREE.MeshBasicMaterial({ color: colores_destello[c] })])) as Record<color_destello, THREE.MeshBasicMaterial>;
    this.compartidos.push(...Object.values(this.mats_destello));
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(geo_p, this.mats_destello.cian);
      mesh.visible = false;
      this.scene.add(mesh);
      this.destellos.push({ mesh, t: 1, dur: 1, base: 1, crece: true });
    }
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(geo_rastro, this.mats_destello.blanco);
      mesh.visible = false;
      this.scene.add(mesh);
      this.arcos.push({ mesh, t: 1 });
    }
    this.rastro = new THREE.Mesh(geo_rastro, mat_rastro);
    this.rastro.visible = false;
    this.scene.add(this.rastro);
    // Proyectiles visibles (grupo fijo): salen del cañón y viajan hasta el punto de impacto.
    const geo_bala = new THREE.SphereGeometry(0.5, 8, 6);
    const mat_bala = new THREE.MeshBasicMaterial({ color: 0xfff4c2 });
    this.compartidos.push(geo_bala, mat_bala);
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(geo_bala, mat_bala);
      mesh.visible = false;
      this.scene.add(mesh);
      this.proyectiles.push({ mesh, a: new THREE.Vector3(), b: new THREE.Vector3(), t: 0, dur: 0 });
    }

    // Ráfaga del Radio: 4 misiles cian (distintos de la bala amarilla del cañón).
    const mat_misil_radio = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
    this.compartidos.push(mat_misil_radio);
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(geo_rastro, mat_misil_radio);
      mesh.visible = false;
      this.scene.add(mesh);
      this.misiles_radio.push({ mesh, a: new THREE.Vector3(), b: new THREE.Vector3(), t: 1, dur: 0.3 });
    }

    // Cajas de recompensa: una textura por tipo (símbolo dibujado, sin depender de fuentes de emoji).
    const textura = (tipo: tipo_caja): THREE.MeshBasicMaterial => {
      const lienzo = document.createElement('canvas');
      lienzo.width = lienzo.height = 128;
      const ctx = lienzo.getContext('2d');
      if (ctx) dibujar_icono_caja(ctx, tipo, 0, 0, 128);
      const tex = new THREE.CanvasTexture(lienzo);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex });
      this.compartidos.push(tex, mat);
      return mat;
    };
    this.mat_caja = { reparacion: textura('reparacion'), radio: textura('radio') };
    this.compartidos.push(this.geo_caja);

    this.observador = new ResizeObserver(() => this.redimensionar());
    this.observador.observe(contenedor);
    this.redimensionar();
    if (opciones.reducido) this.calidad_reducida();
  }

  private ratio_pixel(): number {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    // En calidad reducida se dibuja a 3/4 de resolución (el canvas sigue ocupando todo el contenedor).
    return this.calidad_baja ? Math.min(dpr, 1) * 0.75 : dpr;
  }

  calidad_reducida(): void {
    if (this.calidad_baja) return;
    this.calidad_baja = true;
    this.max_particulas = 24;
    this.espuma_activa = 7;
    this.espuma.forEach((m, i) => (m.visible = i < this.espuma_activa));
    this.renderer.setPixelRatio(this.ratio_pixel());
    this.redimensionar();
  }

  estadisticas(): estadisticas_vista {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    let objetos = 0;
    this.scene.traverse((o) => {
      objetos++;
      if (o instanceof THREE.Mesh) {
        geos.add(o.geometry);
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m);
      }
    });
    const i = this.renderer.info;
    return {
      objetos,
      geometrias_escena: geos.size,
      materiales_escena: mats.size,
      geometrias_gpu: i.memory.geometries,
      texturas_gpu: i.memory.textures,
      programas_gpu: i.programs?.length ?? 0,
      llamadas: i.render.calls,
      triangulos: i.render.triangles,
      pixel_ratio: this.renderer.getPixelRatio(),
    };
  }

  redimensionar(): void {
    const w = Math.max(1, this.contenedor.clientWidth);
    const h = Math.max(1, this.contenedor.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
  }

  /** Punto del mar (y = altura) que se ve en las coordenadas normalizadas de pantalla. */
  private en_mar(x: number, y: number, altura: number, salida: THREE.Vector3): THREE.Vector3 {
    this.camera.updateMatrixWorld();
    this.v.set(x * 2 - 1, 1 - Math.max(y, y_min) * 2, 0.5).unproject(this.camera);
    this.ray.origin.copy(this.camera.position);
    this.ray.direction.copy(this.v).sub(this.camera.position).normalize();
    this.plano.constant = -altura;
    if (!this.ray.intersectPlane(this.plano, salida)) salida.set(0, altura, -400);
    return salida;
  }

  private ancho_mundo(x: number, y: number, rx: number): number {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    this.en_mar(x - rx, y, 0, a);
    this.en_mar(x + rx, y, 0, b);
    return Math.abs(b.x - a.x);
  }

  /** Modelo escalado para que su mayor dimensión horizontal mida 2 (radio unidad). */
  private modelo_normalizado(crear: () => THREE.Object3D): THREE.Group {
    const modelo = crear();
    const caja = new THREE.Box3().setFromObject(modelo);
    const tam = caja.getSize(new THREE.Vector3());
    const k = 2 / Math.max(tam.x, tam.z, 0.001);
    const raiz = new THREE.Group();
    modelo.scale.multiplyScalar(k);
    caja.setFromObject(modelo);
    modelo.position.y -= caja.min.y;
    raiz.add(modelo);
    return raiz;
  }

  private crear_modelo(tipo: tipo_objeto): THREE.Group {
    return this.modelo_normalizado(() => {
      if (tipo === 'roca') {
        const g = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.95, flatShading: true });
        const a = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), mat);
        a.scale.set(1, 0.7, 0.9);
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), mat);
        b.position.set(0.8, -0.1, 0.3);
        g.add(a, b);
        return g;
      }
      if (tipo === 'misil') {
        const g = new THREE.Group();
        const cuerpo = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.4, roughness: 0.4 }));
        const punta = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 8), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
        const llama = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 6), new THREE.MeshBasicMaterial({ color: 0xffa21a }));
        cuerpo.rotation.x = punta.rotation.x = Math.PI / 2;
        llama.rotation.x = -Math.PI / 2;
        punta.position.z = 0.78;
        llama.position.z = -0.8;
        g.add(cuerpo, punta, llama);
        g.position.y = 0.6;
        return g;
      }
      const m = build_ship_model(tipo === 'jefe' ? 'carrier' : 'destroyer');
      m.rotation.y = Math.PI / 2; // proa hacia la cámara
      m.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.material as THREE.MeshStandardMaterial).emissive.set(tipo === 'jefe' ? 0x5a0b0b : 0x2a0a0a);
      });
      return m;
    });
  }

  private crear_entrada(o: objeto_sim): entrada {
    const raiz = this.crear_modelo(o.tipo);
    this.scene.add(raiz);
    const barra = new THREE.Group();
    const fondo = new THREE.Mesh(this.geo_barra, this.mat_fondo);
    fondo.scale.set(2.1, 0.3, 1);
    const relleno = new THREE.Mesh(this.geo_barra, this.mat_barra[0]);
    relleno.position.z = 0.01;
    barra.add(fondo, relleno);
    const marca_fuego = new THREE.Mesh(this.geo_marca_fuego, this.mats_marca.fuego);
    const marca_corrosion = new THREE.Mesh(this.geo_marca_corrosion, this.mats_marca.corrosion);
    const marca_hielo = new THREE.Mesh(this.geo_marca_hielo, this.mats_marca.hielo);
    marca_hielo.rotation.set(0.6, 0.6, 0);
    [marca_fuego, marca_corrosion, marca_hielo].forEach((m, i) => {
      m.position.set(-0.7 + i * 0.7, 0.62, 0.02);
      m.renderOrder = 12;
      m.visible = false;
      barra.add(m);
    });
    barra.renderOrder = 10;
    fondo.renderOrder = 10;
    relleno.renderOrder = 11;
    this.scene.add(barra);
    return { raiz, barra, relleno, tipo: o.tipo, fase: o.id * 1.7, vida: -1, marca_fuego, marca_corrosion, marca_hielo };
  }

  actualizar(sim: Simulacion, dt: number): void {
    this.reloj += dt;
    this.desde_dibujo += dt;
    // Con movimiento reducido se dibuja a 30 cuadros/s como máximo.
    if (this.opciones.reducido && this.desde_dibujo < 1 / 30) {
      this.animar_particulas(dt);
      return;
    }
    const dt_dibujo = this.desde_dibujo;
    this.desde_dibujo = 0;
    const t = sim.t_ms / 1000;
    const reducido = this.opciones.reducido;

    // Barco propio.
    this.x_barco_vis = sim.x_barco;
    const pb = pantalla_barco(sim.x_barco);
    const ancho_b = this.ancho_mundo(pb.x, pb.y, 0.1);
    this.en_mar(pb.x, pb.y, 0, this.barco.position);
    this.barco.scale.setScalar(ancho_b / 2);
    this.barco.position.y = reducido ? 0 : Math.sin(this.reloj * 1.6) * 0.08;
    this.barco.rotation.z = reducido ? 0 : Math.sin(this.reloj * 1.1) * 0.03 - (sim.carril_actual - sim.x_barco) * 0.08;

    // Escudo: visible mientras quedan impactos por absorber (ámbar con el último); pulsa salvo con movimiento reducido.
    this.escudo.visible = sim.escudo_restante > 0;
    if (this.escudo.visible) {
      this.escudo.material = sim.escudo_restante >= 2 ? this.mat_escudo.entero : this.mat_escudo.dañado;
      const pulso = reducido ? 1 : 1 + Math.sin(this.reloj * 4) * 0.04;
      this.escudo.scale.set(0.95 * pulso, 0.85 * pulso, 1.25 * pulso);
    }

    // Objetos.
    const vistos = new Set<number>();
    for (const o of sim.objetos) {
      vistos.add(o.id);
      let e = this.entradas.get(o.id);
      if (!e) {
        e = this.crear_entrada(o);
        this.entradas.set(o.id, e);
      }
      const p = proyectar(o);
      const ww = this.ancho_mundo(p.x, p.y, p.rx);
      const s = (ww / 2) * 0.92;
      this.en_mar(p.x, p.y, 0, e.raiz.position);
      e.raiz.scale.setScalar(s);
      if (!reducido && o.tipo !== 'misil') e.raiz.position.y += Math.sin(this.reloj * 1.3 + e.fase) * 0.06 * s;
      if (o.tipo === 'roca') e.raiz.rotation.y = o.id;
      e.barra.position.set(e.raiz.position.x, e.raiz.position.y + s * (o.tipo === 'jefe' ? 1.5 : 1.7), e.raiz.position.z);
      e.barra.scale.setScalar(s);
      e.marca_fuego.visible = o.quema_prox_ms !== undefined;
      e.marca_corrosion.visible = (o.corr_restantes ?? 0) > 0;
      e.marca_hielo.visible = sim.hielo_activo && !o.inmune_hielo;
      if (e.vida !== o.vida) {
        e.vida = o.vida;
        const r = Math.max(0, o.vida / o.vida_max);
        e.relleno.scale.set(2 * r, 0.2, 1);
        e.relleno.position.x = -(1 - r);
        e.relleno.material = this.mat_barra[r > 0.6 ? 0 : r > 0.3 ? 1 : 2];
      }
    }
    // Cajas: flotan y giran; geometría y materiales son compartidos (solo se quitan de la escena).
    const cajas_vistas = new Set<number>();
    for (const c of sim.cajas) {
      cajas_vistas.add(c.id);
      let m = this.cajas.get(c.id);
      if (!m) {
        m = new THREE.Mesh(this.geo_caja, this.mat_caja[c.tipo]);
        this.scene.add(m);
        this.cajas.set(c.id, m);
      }
      const p = proyectar_caja(c);
      const s = (this.ancho_mundo(p.x, p.y, p.rx) / 2) * 0.92;
      this.en_mar(p.x, p.y, 0, m.position);
      m.scale.setScalar(s);
      m.position.y = s * 0.9 + (reducido ? 0 : Math.sin(this.reloj * 2.2 + c.id) * 0.1 * s);
      m.rotation.y = reducido ? Math.PI / 8 : this.reloj * 1.1 + c.id;
    }
    for (const [id, m] of this.cajas) {
      if (cajas_vistas.has(id)) continue;
      this.scene.remove(m);
      this.cajas.delete(id);
    }
    for (const [id, e] of this.entradas) {
      if (vistos.has(id)) continue;
      this.scene.remove(e.raiz, e.barra);
      dispose_object(e.raiz);
      this.entradas.delete(id);
    }

    // Espuma: cada línea recorre la pantalla de forma uniforme hacia el barco.
    this.espuma.forEach((m, i) => {
      if (i >= this.espuma_activa) return;
      const f = (i / this.espuma.length + (reducido ? 0 : t * 0.05)) % 1;
      const y = 0.42 + 0.55 * f;
      this.en_mar(0.5, Math.min(y, 0.99), 0, m.position);
      m.position.x = (m.userData.ox as number) * this.ancho_mundo(0.5, y, 0.5) * 1.4;
      m.scale.set(this.ancho_mundo(0.5, y, 0.5) * 0.25 + 0.01, 1, 1);
    });

    this.animar_particulas(dt_dibujo);

    // Sacudida de cámara al recibir un golpe.
    this.camera.position.x = this.sacudida > 0 && !reducido ? (Math.random() - 0.5) * this.sacudida : 0;
    this.camera.position.y = altura_camara + (this.sacudida > 0 && !reducido ? (Math.random() - 0.5) * this.sacudida * 0.5 : 0);
    this.sacudida = Math.max(0, this.sacudida - dt_dibujo * 2);
    this.renderer.render(this.scene, this.camera);
  }

  private animar_particulas(dt: number): void {
    for (const p of this.particulas) {
      if (p.vida <= 0) continue;
      p.vida -= dt;
      if (p.vida <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.v, dt);
      p.v.y -= 9 * dt;
      p.mesh.scale.setScalar(p.base * (p.vida / p.max));
    }
    for (const d of this.destellos) {
      if (d.t >= d.dur) continue;
      d.t += dt;
      const f = Math.min(1, d.t / d.dur);
      d.mesh.visible = f < 1;
      // Con movimiento reducido el destello no crece: aparece y se apaga.
      d.mesh.scale.setScalar(d.base * (d.crece ? 0.4 + f * 0.9 : 1) * (1 - f * f));
    }
    for (const a of this.arcos) {
      if (a.t >= arco_vida) continue;
      a.t += dt;
      // El arco parpadea (cada 0,05 s) salvo con movimiento reducido, donde se ve fijo y breve.
      a.mesh.visible = a.t < arco_vida && (this.opciones.reducido || Math.floor(a.t / 0.05) % 2 === 0 || a.t < 0.05);
    }
    if (this.rastro_vida > 0) {
      this.rastro_vida -= dt;
      this.rastro.visible = this.rastro_vida > 0;
      // El rayo sigue al barco: su origen es el cañón actual, no el del instante del disparo.
      if (this.rastro.visible) this.colocar_rastro(this.canon(this.x_barco_vis, new THREE.Vector3()), this.rastro_destino);
    }
    for (const m of this.misiles_radio) {
      if (m.t >= m.dur) continue;
      m.t += dt;
      m.mesh.visible = m.t >= 0 && m.t < m.dur;
      if (!m.mesh.visible) continue;
      m.mesh.position.copy(m.a).lerp(m.b, Math.min(1, m.t / m.dur));
      m.mesh.lookAt(m.b);
    }
    for (const b of this.proyectiles) {
      if (b.t >= b.dur) continue;
      b.t += dt;
      b.mesh.visible = b.t < b.dur;
      b.mesh.position.copy(b.a).lerp(b.b, Math.min(1, b.t / b.dur));
    }
    for (let i = this.impactos.length - 1; i >= 0; i--) {
      const im = this.impactos[i];
      im.en -= dt;
      if (im.en <= 0) {
        this.impactos.splice(i, 1);
        im.f();
      }
    }
  }

  /** Cañón del barco (mundo) para una posición lateral dada. */
  private canon(x_barco: number, salida: THREE.Vector3): THREE.Vector3 {
    const pb = pantalla_barco(x_barco);
    return this.en_mar(pb.x, pb.y - 0.05, 1.2, salida);
  }

  private colocar_rastro(a: THREE.Vector3, b: THREE.Vector3): void {
    const d = a.distanceTo(b);
    this.rastro.position.copy(a).lerp(b, 0.5);
    this.rastro.scale.set(0.04 + d * 0.0004, 0.04 + d * 0.0004, d);
    this.rastro.lookAt(b);
  }

  private pantalla_de(p: THREE.Vector3): { x: number; y: number } {
    this.v.copy(p).project(this.camera);
    return { x: (this.v.x + 1) / 2, y: (1 - this.v.y) / 2 };
  }

  ultimo_disparo(): disparo_dibujado | null {
    return this.ultimo;
  }

  /** Destello esférico de un poder en un punto de la pantalla (reutiliza un hueco libre del grupo fijo). */
  private destello(x: number, y: number, altura: number, color: color_destello, tam: number, dur: number): void {
    const d = this.destellos.find((q) => q.t >= q.dur);
    if (!d) return;
    const escala = this.ancho_mundo(x, y, 0.05) / 2;
    this.en_mar(x, y, altura, d.mesh.position);
    d.mesh.material = this.mats_destello[color];
    d.base = tam * escala * 2;
    d.crece = !this.opciones.reducido;
    d.t = 0;
    d.dur = this.opciones.reducido ? Math.min(dur, 0.3) : dur;
    d.mesh.scale.setScalar(d.base);
    d.mesh.visible = true;
  }

  /** Segmento fino entre dos puntos del mundo (arco del Rayo). */
  private colocar_arco(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    const d = a.distanceTo(b);
    const grosor = 0.05 + d * 0.0008;
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.scale.set(grosor, grosor, Math.max(0.01, d));
    mesh.lookAt(b);
  }

  private lanzar(x: number, y: number, altura: number, n: number, fuerza: number, tam: number, vida = 0.6): void {
    const centro = this.en_mar(x, y, altura, new THREE.Vector3());
    const escala = this.ancho_mundo(x, y, 0.05) / 2;
    let hechas = 0;
    for (const p of this.particulas) {
      if (hechas >= n) break;
      if (p.vida > 0) continue;
      if (this.particulas.indexOf(p) >= this.max_particulas) break;
      p.mesh.position.copy(centro);
      p.v.set((Math.random() - 0.5) * fuerza * escala * 2, (0.4 + Math.random()) * fuerza * escala, (Math.random() - 0.5) * fuerza * escala);
      p.max = p.vida = vida * (0.6 + Math.random() * 0.6);
      p.base = tam * escala * 2;
      p.mesh.scale.setScalar(p.base);
      p.mesh.visible = true;
      hechas++;
    }
  }

  efectos(eventos: evento_sim[], x_barco = this.x_barco_vis): void {
    // El impacto (y el derribo que provoca) ocurre cuando el proyectil llega, no al pulsar.
    let retraso = 0;
    for (const e of eventos) {
      if (e.tipo === 'disparo') {
        const a = this.canon(x_barco, new THREE.Vector3());
        const b = this.en_mar(e.x, e.y, 0.6, new THREE.Vector3());
        const d = a.distanceTo(b);
        retraso = Math.min(0.3, 0.1 + d / 2500);
        this.rastro_destino.copy(b);
        this.colocar_rastro(a, b);
        this.rastro.visible = true;
        this.rastro_vida = retraso + 0.04;
        const libre = this.proyectiles.find((p) => p.t >= p.dur) ?? this.proyectiles[0];
        libre.a.copy(a);
        libre.b.copy(b);
        libre.t = 0;
        libre.dur = retraso;
        libre.mesh.position.copy(a);
        libre.mesh.scale.setScalar(Math.max(0.05, this.ancho_mundo(pantalla_barco(x_barco).x, pantalla_barco(x_barco).y, 0.05) * 0.2));
        libre.mesh.visible = true;
        // Fogonazo en el cañón (sigue al barco: nace donde está ahora).
        const pb = pantalla_barco(x_barco);
        this.lanzar(pb.x, pb.y - 0.05, 1.2, 3, 2, 0.08, 0.15);
        this.ultimo = { origen: this.pantalla_de(a), destino: this.pantalla_de(b) };
        const { x, y, acierto } = e;
        this.impactos.push({ en: retraso, f: () => (acierto ? this.lanzar(x, y, 0.6, 5, 4, 0.12, 0.35) : this.lanzar(x, y, 0, 6, 4, 0.1, 0.5)) });
      } else if (e.tipo === 'radio') {
        // Ráfaga: un misil por impacto, escalonados 0,08 s; el impacto (y los derribos de este paso) llegan con ellos.
        const a = this.canon(x_barco, new THREE.Vector3());
        const lado = Math.max(0.03, this.ancho_mundo(pantalla_barco(x_barco).x, pantalla_barco(x_barco).y, 0.05) * 0.07);
        const misiles: disparo_dibujado[] = [];
        e.impactos.forEach((im, i) => {
          const b = this.en_mar(im.x, im.y, 0.6, new THREE.Vector3());
          const m = this.misiles_radio[i % this.misiles_radio.length];
          const espera = i * 0.08;
          m.a.copy(a);
          m.b.copy(b);
          m.t = -espera;
          m.dur = 0.28;
          m.mesh.scale.set(lado, lado, lado * 5);
          m.mesh.position.copy(a);
          m.mesh.visible = false;
          misiles.push({ origen: this.pantalla_de(a), destino: this.pantalla_de(b) });
          this.impactos.push({ en: espera + 0.28, f: () => this.lanzar(im.x, im.y, 0.6, 8, 5, 0.16, 0.45) });
        });
        this.ultima_rafaga_dibujada = { misiles };
        const pb = pantalla_barco(x_barco);
        this.lanzar(pb.x, pb.y - 0.05, 1.2, 6, 3, 0.1, 0.25); // fogonazo de la salva
        retraso = 0.28 + 0.08 * 3; // los derribos de la ráfaga se ven al llegar el último misil
      } else if (e.tipo === 'recogida') {
        const { x, y } = e;
        this.lanzar(x, y, 0.8, 18, 5, 0.14, 0.6);
      } else if (e.tipo === 'derribo') {
        const { x, y, objeto } = e;
        this.impactos.push({ en: retraso, f: () => this.lanzar(x, y, 0.6, objeto === 'jefe' ? 28 : 14, 6, objeto === 'jefe' ? 0.5 : 0.28, 0.8) });
      } else if (e.tipo === 'choque') {
        this.lanzar(e.x, e.y, 0.8, 16, 6, 0.3, 0.7);
        this.sacudida = 0.5;
      } else if (e.tipo === 'escudo_activado') {
        const pb = pantalla_barco(x_barco);
        this.destello(pb.x, pb.y, 0.6, 'cian', 1.6, 0.5);
      } else if (e.tipo === 'escudo_absorbe') {
        this.destello(e.x, e.y, 0.8, 'cian', 1.8, 0.45);
        this.lanzar(e.x, e.y, 0.8, 10, 5, 0.18, 0.5);
        this.sacudida = 0.2;
      } else if (e.tipo === 'fuego_activado') {
        const pb = pantalla_barco(x_barco);
        this.destello(pb.x, pb.y - 0.05, 1.2, 'naranja', 1.2, 0.5);
        this.lanzar(pb.x, pb.y - 0.05, 1.2, 8, 3, 0.14, 0.5);
      } else if (e.tipo === 'hielo_activado') {
        const pb = pantalla_barco(x_barco);
        this.destello(pb.x, pb.y, 0.6, 'cian', 3, 0.6);
      } else if (e.tipo === 'rayo') {
        // Arco desde el cañón al objetivo principal y de ahí a cada salto de la cadena.
        let previo = this.canon(x_barco, new THREE.Vector3());
        e.impactos.forEach((im, i) => {
          const destino = this.en_mar(im.x, im.y, 0.8, new THREE.Vector3());
          const arco = this.arcos[i % this.arcos.length];
          this.colocar_arco(arco.mesh, previo, destino);
          arco.t = 0;
          arco.mesh.visible = true;
          this.destello(im.x, im.y, 0.8, 'blanco', 1.4, 0.35);
          this.lanzar(im.x, im.y, 0.8, 6, 5, 0.14, 0.4);
          previo = destino;
        });
      } else if (e.tipo === 'corrosion_activada') {
        this.destello(e.x, e.y, 0.8, 'verde', 1.5, 0.5);
      } else if (e.tipo === 'quemadura') {
        this.destello(e.x, e.y, 0.8, 'naranja', 1, 0.35);
      } else if (e.tipo === 'corrosion_dano') {
        this.destello(e.x, e.y, 0.8, 'verde', 1, 0.35);
      }
    }
  }

  ultima_rafaga(): rafaga_dibujada | null {
    return this.ultima_rafaga_dibujada;
  }

  sobre_objeto(x: number, y: number): boolean {
    this.raycaster.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), this.camera);
    const grupos = [...this.entradas.values()].map((e) => e.raiz);
    return this.raycaster.intersectObjects(grupos, true).length > 0;
  }

  dispose(): void {
    // Solo diagnóstico: apunta qué recursos había para comprobar después que todos se liberaron.
    const diagnostico = import.meta.env.VITE_APP_ENV !== 'production';
    const geos = new Set<THREE.BufferGeometry>(this.compartidos.filter((c): c is THREE.BufferGeometry => c instanceof THREE.BufferGeometry));
    const mats = new Set<THREE.Material>(this.compartidos.filter((c): c is THREE.Material => c instanceof THREE.Material));
    if (diagnostico)
      this.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          geos.add(o.geometry);
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m);
        }
      });
    const vivos = { g: new Set(geos), m: new Set(mats) };
    if (diagnostico) {
      geos.forEach((g) => g.addEventListener('dispose', () => vivos.g.delete(g)));
      mats.forEach((m) => m.addEventListener('dispose', () => vivos.m.delete(m)));
    }
    const info = this.renderer.info;
    this.observador.disconnect();
    for (const e of this.entradas.values()) dispose_object(e.raiz);
    this.entradas.clear();
    dispose_object(this.barco);
    for (const c of this.compartidos) c.dispose();
    this.impactos.length = 0;
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    if (diagnostico) {
      const f: fugas_vista = {
        geometrias_sin_liberar: vivos.g.size,
        materiales_sin_liberar: vivos.m.size,
        geometrias_gpu: info.memory.geometries,
        texturas_gpu: info.memory.textures,
        programas_gpu: info.programs?.length ?? 0,
        objetos_escena: this.scene.children.length,
      };
      (window as unknown as { __historia_fugas__?: fugas_vista }).__historia_fugas__ = f;
    }
  }
}
