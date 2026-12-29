/**
 * Bolívares (VES): conversión desde USD, lectura de tasas y montos, validación de referencias y fechas. Todo puro y determinista.
 *
 * Convención de redondeo (documentada en RECARGAS.md): importe VES (céntimos) = ⌈ USD_céntimos × tasa × (1 + margen) ⌉, es decir, con
 * 2 decimales y SIEMPRE hacia arriba (el comercio nunca recibe menos de lo que vale el paquete). El cálculo usa enteros y BigInt para
 * que no haya errores de coma flotante: la tasa se guarda en micro-bolívares por dólar (6 decimales) y el margen en puntos básicos.
 */
export const micro = 1_000_000;

/** Céntimos de VES = techo(usd_minor × tasa × (1 + margen)). */
export function convertir_usd_a_ves_minor(usd_minor: number, tasa_micro: number, margen_bps = 0): number {
  if (!Number.isInteger(usd_minor) || usd_minor <= 0 || !Number.isSafeInteger(tasa_micro) || tasa_micro <= 0 || !Number.isInteger(margen_bps) || margen_bps < 0) {
    throw new Error('conversion_invalida');
  }
  const num = BigInt(usd_minor) * BigInt(tasa_micro) * BigInt(10_000 + margen_bps);
  const den = BigInt(micro) * 10_000n;
  return Number((num + den - 1n) / den);
}

/** Texto numérico (punto o coma decimal) o número → micro-bolívares por USD; `null` si no es un número razonable. */
export function parsear_tasa(valor: unknown): number | null {
  let n: number;
  if (typeof valor === 'number') n = valor;
  else if (typeof valor === 'string') {
    let s = valor.trim().replace(/\s+/g, '');
    if (!/^\d[\d.,]*$/.test(s)) return null;
    const ultimo = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    s = ultimo < 0 ? s : `${s.slice(0, ultimo).replace(/[.,]/g, '')}.${s.slice(ultimo + 1)}`;
    n = Number(s);
  } else return null;
  if (!Number.isFinite(n) || n <= 0 || n >= 1_000_000) return null;
  const m = Math.round(n * micro);
  return m > 0 ? m : null;
}

/** «36.5000»: micro-bolívares por USD en texto con 2 a 6 decimales (sin ceros sobrantes). */
export function texto_tasa(tasa_micro: number): string {
  const ent = Math.floor(tasa_micro / micro);
  const dec = String(tasa_micro % micro).padStart(6, '0').replace(/0+$/, '').padEnd(2, '0');
  return `${ent}.${dec}`;
}

/** «1234.56» (o «1234,56») → céntimos; `null` si el formato no es válido. */
export function parsear_monto_ves(valor: unknown): number | null {
  const s = typeof valor === 'string' ? valor.trim() : typeof valor === 'number' && Number.isFinite(valor) ? String(valor) : '';
  const m = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const c = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0');
  return Number.isSafeInteger(c) && c > 0 ? c : null;
}

/** Referencia bancaria normalizada (mayúsculas, sin espacios ni guiones); `null` si no es plausible. */
export function normalizar_referencia(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const s = valor.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-Z0-9]{4,24}$/.test(s) ? s : null;
}

const dia_ms = 86_400_000;

/** Fecha `AAAA-MM-DD` real, no anterior al día del pedido (−1 por la zona horaria) ni posterior a mañana. */
export function fecha_de_pago_valida(fecha: unknown, ahora_ms: number, creado_ms: number): boolean {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const t = Date.parse(`${fecha}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== fecha) return false;
  const dia = (ms: number) => Math.floor(ms / dia_ms) * dia_ms;
  return t >= dia(creado_ms) - dia_ms && t <= dia(ahora_ms) + dia_ms;
}

/** ¿El monto recibido cubre lo cotizado, descontando la tolerancia (por comisiones bancarias)? */
export function monto_cubre_cotizacion(recibido_minor: number, cotizado_minor: number, tolerancia_pct: number): boolean {
  const minimo = Math.ceil((cotizado_minor * (100 - tolerancia_pct)) / 100);
  return recibido_minor >= minimo;
}
