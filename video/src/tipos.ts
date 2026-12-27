/** Forma de `public/generado/plan.json` (lo escribe scripts/generar_audio.mjs). Tiempos en segundos de la línea de tiempo final. */
export interface Caja {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Segmento {
  id: string;
  src_ini: number;
  src_fin: number;
  vel: number;
  out_ini: number;
  out_fin: number;
  espera: number;
  paso: { num: number; titulo: string } | null;
  etiqueta: string | null;
}
export interface Senal {
  ini: number;
  fin: number;
  impacto: number;
  caja: Caja;
  etiqueta: string | null;
  lado: 'arriba' | 'abajo' | 'izquierda' | 'derecha';
}
export interface Zoom {
  ini: number;
  pico: number;
  fin: number;
  cx: number;
  cy: number;
  escala: number;
}
export interface Plan {
  fps: number;
  ancho: number;
  alto: number;
  url: string;
  duracion: number;
  frames: number;
  intro: { ini: number; fin: number };
  cierre: { ini: number; fin: number };
  segmentos: Segmento[];
  subtitulos: { ini: number; fin: number; texto: string }[];
  pasos: { num: number; titulo: string; ini: number; fin: number }[];
  senales: Senal[];
  zooms: Zoom[];
}
