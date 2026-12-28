import type { tipo_caja } from '../../engine/historia';

/** Nombre y símbolo de cada recompensa. El símbolo no depende del color (accesibilidad) ni de fuentes de emoji. */
export const info_caja: Record<tipo_caja, { nombre: string; emoji: string; fondo: string; detalle: string }> = {
  reparacion: { nombre: 'Reparación', emoji: '❤', fondo: '#15803d', detalle: '+1 de casco' },
  radio: { nombre: 'Radio', emoji: '📻', fondo: '#b45309', detalle: 'ráfaga de 4 misiles' },
};

/** Rectángulo redondeado con respaldo para navegadores sin `roundRect`. */
function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/**
 * Dibuja el icono de una caja en un cuadrado de `lado` px con esquina superior izquierda en (x, y).
 * Reparación: corazón con cruz. Radio: aparato con antena y altavoz. Solo trazos: no depende de la fuente de emoji.
 */
export function dibujar_icono_caja(ctx: CanvasRenderingContext2D, tipo: tipo_caja, x: number, y: number, lado: number): void {
  const u = lado / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = info_caja[tipo].fondo;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, 6 * u);
  ctx.beginPath();
  rect(ctx, 3 * u, 3 * u, 94 * u, 94 * u, 16 * u);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  if (tipo === 'reparacion') {
    ctx.beginPath();
    ctx.moveTo(50 * u, 80 * u);
    ctx.bezierCurveTo(8 * u, 50 * u, 22 * u, 14 * u, 50 * u, 36 * u);
    ctx.bezierCurveTo(78 * u, 14 * u, 92 * u, 50 * u, 50 * u, 80 * u);
    ctx.fill();
    ctx.strokeStyle = info_caja.reparacion.fondo;
    ctx.lineWidth = 8 * u;
    ctx.beginPath();
    ctx.moveTo(50 * u, 40 * u);
    ctx.lineTo(50 * u, 62 * u);
    ctx.moveTo(39 * u, 51 * u);
    ctx.lineTo(61 * u, 51 * u);
    ctx.stroke();
  } else {
    ctx.lineWidth = 5 * u;
    ctx.beginPath();
    ctx.moveTo(62 * u, 40 * u);
    ctx.lineTo(82 * u, 14 * u);
    ctx.stroke();
    ctx.beginPath();
    rect(ctx, 16 * u, 40 * u, 68 * u, 42 * u, 6 * u);
    ctx.fill();
    ctx.fillStyle = info_caja.radio.fondo;
    ctx.beginPath();
    ctx.arc(37 * u, 61 * u, 12 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = info_caja.radio.fondo;
    ctx.lineWidth = 4 * u;
    ctx.beginPath();
    ctx.moveTo(58 * u, 53 * u);
    ctx.lineTo(76 * u, 53 * u);
    ctx.moveTo(58 * u, 63 * u);
    ctx.lineTo(76 * u, 63 * u);
    ctx.stroke();
  }
  ctx.restore();
}
