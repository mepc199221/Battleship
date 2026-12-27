export const bonus_casco = 100;
export const bonus_precision_max = 200;

export interface datos_puntuacion {
  puntos_objetos: number;
  completada: boolean;
  casco: number;
  disparos: number;
  aciertos: number;
}

export function precision_de(disparos: number, aciertos: number): number {
  return disparos > 0 ? aciertos / disparos : 0;
}

/** Puntos: objetos derribados + (solo si se completa) 100 por casco restante + hasta 200 por precisión. */
export function calcular_puntos(d: datos_puntuacion): number {
  if (!d.completada) return d.puntos_objetos;
  return d.puntos_objetos + d.casco * bonus_casco + Math.round(bonus_precision_max * precision_de(d.disparos, d.aciertos));
}

/** 0 = sin completar; 1 = completar; 2 = casco ≥ 3; 3 = casco 5 y precisión ≥ 70 %. */
export function calcular_estrellas(completada: boolean, casco: number, disparos: number, aciertos: number): 0 | 1 | 2 | 3 {
  if (!completada) return 0;
  if (casco >= 5 && precision_de(disparos, aciertos) >= 0.7) return 3;
  if (casco >= 3) return 2;
  return 1;
}
