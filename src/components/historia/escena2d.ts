import { pantalla_barco, proyectar, proyectar_caja, type evento_sim, type Simulacion, type tipo_objeto } from '../../engine/historia';
import { dibujar_icono_caja } from './cajas';
import type { disparo_dibujado, opciones_vista, rafaga_dibujada, vista_historia } from './vista';

const colores: Record<tipo_objeto, string> = { roca: '#78716c', barco: '#94a3b8', misil: '#ef4444', jefe: '#b91c1c' };

/** Vista 2D (canvas) de respaldo cuando el navegador no tiene WebGL: misma simulación, mismas coordenadas. */
export class Escena2D implements vista_historia {
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private observador: ResizeObserver;
  private destellos: { x: number; y: number; t: number; color: string }[] = [];
  private ultimo: Simulacion | null = null;
  /** Proyectiles en vuelo: salen del cañón (que sigue al barco) y llegan al punto de impacto. */
  private trazos: { x: number; y: number; edad: number; dur: number; acierto: boolean; radio?: boolean }[] = [];
  private ultimo_trazo: disparo_dibujado | null = null;
  private ultima_rafaga_dibujada: rafaga_dibujada | null = null;
  /** Anillos de recogida de una caja y fogonazo de la ráfaga (segundos restantes). */
  private recogidas: { x: number; y: number; t: number }[] = [];
  private fogonazo = 0;
  private reloj = 0;
  /** Arcos del Rayo (puntos de pantalla, de cañón a cada impacto) y anillos de los poderes (Escudo, Corrosión, Fuego, Hielo). */
  private arcos: { puntos: { x: number; y: number }[]; t: number }[] = [];
  private anillos: { x: number; y: number; t: number; dur: number; color: string; r: number }[] = [];

  constructor(private contenedor: HTMLElement, private opciones: opciones_vista) {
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
      // Estados de los poderes: símbolo distinto por efecto (▲ Fuego, ◆ Corrosión, ❄ Hielo), no solo color.
      const marcas: [boolean, string, string][] = [
        [o.quema_prox_ms !== undefined, '▲', '#fb923c'],
        [(o.corr_restantes ?? 0) > 0, '◆', '#a3e635'],
        [sim.hielo_activo && !o.inmune_hielo, '❄', '#67e8f9'],
      ];
      ctx.font = `${Math.max(12, Math.round(p.rx * w * 0.9))}px sans-serif`;
      ctx.textAlign = 'center';
      let k = 0;
      for (const [on, glifo, color] of marcas) {
        if (!on) continue;
        ctx.fillStyle = color;
        ctx.fillText(glifo, p.x * w - bw / 2 + 8 + k * Math.max(16, p.rx * w * 0.9), p.y * h - p.ry * h - 12);
        k++;
      }
    }
    this.reloj += dt;
    // Cajas de recompensa: no se disparan; se recogen yendo a su carril. Cuadrado con símbolo (no solo color).
    for (const caja of [...sim.cajas].sort((a, b) => b.z - a.z)) {
      const p = proyectar_caja(caja);
      const lado = p.rx * w * 2.2;
      const flota = Math.sin(this.reloj * 3 + caja.id) * lado * 0.06;
      dibujar_icono_caja(ctx, caja.tipo, p.x * w - lado / 2, p.y * h - lado / 2 + flota, lado);
    }
    const b = pantalla_barco(sim.x_barco);
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.ellipse(b.x * w, b.y * h, 0.09 * w, 0.06 * h, 0, 0, Math.PI * 2);
    ctx.fill();
    // Escudo: elipse alrededor del barco, continua con 2 impactos y discontinua (ámbar) con 1.
    if (sim.escudo_restante > 0) {
      const pulso = this.opciones.reducido ? 1 : 1 + Math.sin(this.reloj * 4) * 0.04;
      ctx.strokeStyle = sim.escudo_restante >= 2 ? '#7dd3fc' : '#fbbf24';
      ctx.lineWidth = 3;
      ctx.setLineDash(sim.escudo_restante >= 2 ? [] : [8, 6]);
      ctx.beginPath();
      ctx.ellipse(b.x * w, (b.y - 0.01) * h, 0.12 * w * pulso, 0.085 * h * pulso, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    this.trazos = this.trazos.filter((z) => {
      z.edad += dt;
      if (z.edad < 0) return true; // misil de la ráfaga que aún no salió
      const o = this.canon(sim.x_barco);
      const f = Math.min(1, z.edad / z.dur);
      const hx = o.x + (z.x - o.x) * f;
      const hy = o.y + (z.y - o.y) * f;
      ctx.strokeStyle = z.radio ? '#67e8f9' : '#fde68a';
      ctx.lineWidth = z.radio ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(o.x * w, o.y * h);
      ctx.lineTo(hx * w, hy * h);
      ctx.stroke();
      ctx.fillStyle = z.radio ? '#ecfeff' : '#fff4c2';
      ctx.beginPath();
      ctx.arc(hx * w, hy * h, z.radio ? 6 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (z.edad >= z.dur) this.destellos.push({ x: z.x, y: z.y, t: z.radio ? 0.45 : 0.25, color: z.radio ? '#22d3ee' : z.acierto ? '#fbbf24' : '#bfdbfe' }); // impacto al llegar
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
    this.anillos = this.anillos.filter((a) => (a.t += dt) < a.dur);
    for (const a of this.anillos) {
      const f = a.t / a.dur;
      ctx.strokeStyle = a.color;
      ctx.globalAlpha = 1 - f;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(a.x * w, a.y * h, a.r + (this.opciones.reducido ? 0 : f * 0.08 * w), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    this.arcos = this.arcos.filter((a) => (a.t += dt) < 0.3);
    for (const a of this.arcos) {
      // Parpadea cada 0,05 s salvo con movimiento reducido; el trazo es quebrado para leerse como rayo.
      if (!this.opciones.reducido && Math.floor(a.t / 0.05) % 2 === 1) continue;
      ctx.strokeStyle = '#fffbeb';
      ctx.lineWidth = 3;
      ctx.beginPath();
      a.puntos.forEach((q, i) => {
        if (i === 0) return ctx.moveTo(q.x * w, q.y * h);
        const p0 = a.puntos[i - 1];
        const mx = (p0.x + q.x) / 2 + (this.opciones.reducido ? 0 : Math.sin(a.t * 90 + i) * 0.02);
        ctx.lineTo(mx * w, ((p0.y + q.y) / 2) * h);
        ctx.lineTo(q.x * w, q.y * h);
      });
      ctx.stroke();
    }
    this.recogidas = this.recogidas.filter((r) => (r.t -= dt) > 0);
    for (const r of this.recogidas) {
      ctx.strokeStyle = '#bbf7d0';
      ctx.globalAlpha = Math.min(1, r.t * 2);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x * w, r.y * h, (0.6 - r.t) * 0.15 * w + 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (this.fogonazo > 0) {
      this.fogonazo -= dt;
      ctx.globalAlpha = Math.max(0, this.fogonazo) * 0.9;
      ctx.fillStyle = '#a5f3fc';
      ctx.fillRect(0, 0, w, h);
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
      } else if (e.tipo === 'radio') {
        // Ráfaga: un misil por impacto, escalonados 0,08 s; los derribos del mismo paso se dibujan al llegar.
        const o = this.canon(x_barco);
        e.impactos.forEach((im, i) => this.trazos.push({ x: im.x, y: im.y, edad: -i * 0.08, dur: 0.3, acierto: true, radio: true }));
        this.ultima_rafaga_dibujada = { misiles: e.impactos.map((im) => ({ origen: o, destino: { x: im.x, y: im.y } })) };
        this.fogonazo = 0.25;
      } else if (e.tipo === 'recogida') this.recogidas.push({ x: e.x, y: e.y, t: 0.6 });
      else if (e.tipo === 'derribo' || e.tipo === 'choque') this.destellos.push({ x: e.x, y: e.y, t: 0.5, color: '#f97316' });
      else if (e.tipo === 'escudo_activado') {
        const b = pantalla_barco(x_barco);
        this.anillos.push({ x: b.x, y: b.y, t: 0, dur: 0.5, color: '#7dd3fc', r: 0.1 * this.canvas.width });
      } else if (e.tipo === 'escudo_absorbe') this.anillos.push({ x: e.x, y: e.y, t: 0, dur: 0.45, color: '#7dd3fc', r: 14 });
      else if (e.tipo === 'fuego_activado') {
        const o = this.canon(x_barco);
        this.anillos.push({ x: o.x, y: o.y, t: 0, dur: 0.5, color: '#fb923c', r: 10 });
      } else if (e.tipo === 'hielo_activado') {
        const b = pantalla_barco(x_barco);
        this.anillos.push({ x: b.x, y: b.y, t: 0, dur: 0.6, color: '#67e8f9', r: 0.15 * this.canvas.width });
      } else if (e.tipo === 'rayo') this.arcos.push({ puntos: [this.canon(x_barco), ...e.impactos.map((im) => ({ x: im.x, y: im.y }))], t: 0 });
      else if (e.tipo === 'corrosion_activada') this.anillos.push({ x: e.x, y: e.y, t: 0, dur: 0.5, color: '#a3e635', r: 14 });
      else if (e.tipo === 'quemadura') this.destellos.push({ x: e.x, y: e.y, t: 0.35, color: '#fb923c' });
      else if (e.tipo === 'corrosion_dano') this.destellos.push({ x: e.x, y: e.y, t: 0.35, color: '#a3e635' });
    }
  }

  ultimo_disparo(): disparo_dibujado | null {
    return this.ultimo_trazo;
  }

  ultima_rafaga(): rafaga_dibujada | null {
    return this.ultima_rafaga_dibujada;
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
