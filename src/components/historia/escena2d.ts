import { pantalla_barco, proyectar, type evento_sim, type Simulacion, type tipo_objeto } from '../../engine/historia';
import type { disparo_dibujado, opciones_vista, vista_historia } from './vista';

const colores: Record<tipo_objeto, string> = { roca: '#78716c', barco: '#94a3b8', misil: '#ef4444', jefe: '#b91c1c' };

/** Vista 2D (canvas) de respaldo cuando el navegador no tiene WebGL: misma simulación, mismas coordenadas. */
export class Escena2D implements vista_historia {
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private observador: ResizeObserver;
  private destellos: { x: number; y: number; t: number; color: string }[] = [];
  private ultimo: Simulacion | null = null;
  /** Proyectiles en vuelo: salen del cañón (que sigue al barco) y llegan al punto de impacto. */
  private trazos: { x: number; y: number; edad: number; dur: number; acierto: boolean }[] = [];
  private ultimo_trazo: disparo_dibujado | null = null;

  constructor(private contenedor: HTMLElement, _opciones: opciones_vista) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d no disponible');
    this.ctx = ctx;
    this.canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:pan-y';
    contenedor.appendChild(this.canvas);
    this.observador = new ResizeObserver(() => this.redimensionar());
    this.observador.observe(contenedor);
    this.redimensionar();
  }

  redimensionar(): void {
    this.canvas.width = Math.max(1, this.contenedor.clientWidth);
    this.canvas.height = Math.max(1, this.contenedor.clientHeight);
  }

  actualizar(sim: Simulacion, dt: number): void {
    this.ultimo = sim;
    const { ctx, canvas: c } = this;
    const w = c.width;
    const h = c.height;
    const cielo = ctx.createLinearGradient(0, 0, 0, h * 0.4);
    cielo.addColorStop(0, '#07182a');
    cielo.addColorStop(1, '#4b86a8');
    ctx.fillStyle = cielo;
    ctx.fillRect(0, 0, w, h * 0.4);
    ctx.fillStyle = '#0d4f73';
    ctx.fillRect(0, h * 0.4, w, h * 0.6);
    const objetos = [...sim.objetos].sort((a, b) => b.z - a.z);
    for (const o of objetos) {
      const p = proyectar(o);
      ctx.fillStyle = colores[o.tipo];
      ctx.beginPath();
      ctx.ellipse(p.x * w, p.y * h, p.rx * w * 0.85, p.ry * h * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      const r = o.vida / o.vida_max;
      const bw = p.rx * w * 1.8;
      ctx.fillStyle = '#020617';
      ctx.fillRect(p.x * w - bw / 2, p.y * h - p.ry * h - 8, bw, 5);
      ctx.fillStyle = r > 0.6 ? '#22c55e' : r > 0.3 ? '#fbbf24' : '#ef4444';
      ctx.fillRect(p.x * w - bw / 2, p.y * h - p.ry * h - 8, bw * r, 5);
    }
    const b = pantalla_barco(sim.x_barco);
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.ellipse(b.x * w, b.y * h, 0.09 * w, 0.06 * h, 0, 0, Math.PI * 2);
    ctx.fill();
    this.trazos = this.trazos.filter((z) => {
      z.edad += dt;
      const o = this.canon(sim.x_barco);
      const f = Math.min(1, z.edad / z.dur);
      const hx = o.x + (z.x - o.x) * f;
      const hy = o.y + (z.y - o.y) * f;
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(o.x * w, o.y * h);
      ctx.lineTo(hx * w, hy * h);
      ctx.stroke();
      ctx.fillStyle = '#fff4c2';
      ctx.beginPath();
      ctx.arc(hx * w, hy * h, 4, 0, Math.PI * 2);
      ctx.fill();
      if (z.edad >= z.dur) this.destellos.push({ x: z.x, y: z.y, t: 0.25, color: z.acierto ? '#fbbf24' : '#bfdbfe' }); // impacto al llegar
      return z.edad < z.dur;
    });
    this.destellos = this.destellos.filter((d) => (d.t -= dt) > 0);
    for (const d of this.destellos) {
      ctx.fillStyle = d.color;
      ctx.globalAlpha = Math.min(1, d.t * 3);
      ctx.beginPath();
      ctx.arc(d.x * w, d.y * h, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Cañón del barco en coordenadas normalizadas. */
  private canon(x_barco: number): { x: number; y: number } {
    const b = pantalla_barco(x_barco);
    return { x: b.x, y: b.y - 0.05 };
  }

  efectos(eventos: evento_sim[], x_barco = this.ultimo?.x_barco ?? 0): void {
    for (const e of eventos) {
      if (e.tipo === 'disparo') {
        this.trazos.push({ x: e.x, y: e.y, edad: 0, dur: 0.14, acierto: e.acierto });
        this.ultimo_trazo = { origen: this.canon(x_barco), destino: { x: e.x, y: e.y } };
      } else if (e.tipo === 'derribo' || e.tipo === 'choque') this.destellos.push({ x: e.x, y: e.y, t: 0.5, color: '#f97316' });
    }
  }

  ultimo_disparo(): disparo_dibujado | null {
    return this.ultimo_trazo;
  }

  sobre_objeto(x: number, y: number): boolean {
    return (this.ultimo?.objetos ?? []).some((o) => {
      const p = proyectar(o);
      return ((x - p.x) / p.rx) ** 2 + ((y - p.y) / p.ry) ** 2 <= 1;
    });
  }

  dispose(): void {
    this.observador.disconnect();
    this.canvas.remove();
  }
}
