// Guion y plan del clip vertical (1080x1920, ~18 s) para compartir el reto por WhatsApp.
// Las frases se sintetizan primero y el guion se ajusta a su duración real (no al revés). Tiempos en segundos del clip.
import { URL_JUEGO } from './plan.mjs';

export const FPS = 30;
export const ANCHO = 1080;
export const ALTO = 1920;
export const FRASES_V = {
  gancho: { texto: '¿Te animas a una batalla naval?' },
  jugada1: { texto: 'Toca el radar y dispara: agua, impacto, ¡hundido!' },
  jugada2: { texto: 'Sigue atacando hasta hundir toda la flota.' },
  victoria: { texto: '¡Victoria, General!' },
  cierre: { texto: 'Ven y prueba. Te reto a una batalla naval.' },
};
// Cámara (coordenadas del metraje 1280x720): el radar enemigo ocupa x 40-450, y 300-714.
const RADAR = { cx: 240, cy: 470, escala: 2.25 };

export function construir_plan_vertical(datos, dur) {
  const m = datos.marcas;
  const clic = (id, n = 0) => m.filter((x) => x.tipo === 'clic' && x.testid === id)[n];
  const disp = m.filter((x) => x.tipo === 'disparo');
  const d = (c) => disp.find((x) => x.casilla === c);
  const victoria = m.find((x) => x.tipo === 'escena' && x.globo.includes('Victoria'));
  const t_j10 = d('J10').t;
  const t_b9 = d('B9').t;
  const voz_si = m.filter((x) => x.tipo === 'voz').at(-1).t;
  const raf = disp.filter((x) => x.t > voz_si + 0.5);
  const defs = [
    { id: 's1', ini: t_j10 - 0.5, fin: t_b9 + 1.0, vel: 1, frase: 'jugada1', rotulo: { num: 1, texto: '¡Dispara!' } },
    { id: 's2', ini: raf[0].t - 0.5, fin: raf.at(-1).t + 0.4, vel: 3.6, frase: 'jugada2', rotulo: { num: 2, texto: '¡Sigue atacando!' }, etiqueta: 'x3 ACELERADO' },
    { id: 's3', ini: victoria.t, fin: Math.min(datos.duracion - 0.1, victoria.t + 2.2), vel: 1, frase: 'victoria', rotulo: { num: 3, texto: '¡Victoria!' } },
  ];
  const HOOK = 2.6;
  const narraciones = [];
  let nar_fin = 0;
  const poner = (frase, deseado) => {
    const ini = Math.max(deseado, nar_fin + 0.15);
    narraciones.push({ id: frase, inicio: ini, fin: ini + dur[frase], texto: FRASES_V[frase].texto });
    nar_fin = ini + dur[frase];
  };
  poner('gancho', 0.25);
  let cur = Math.max(HOOK, nar_fin + 0.2);
  const hook = { ini: 0, fin: cur };
  const segmentos = [];
  for (const s of defs) {
    poner(s.frase, cur + 0.15);
    const largo_fuente = s.fin - s.ini;
    const necesita = nar_fin + 0.25 - cur;
    const natural = largo_fuente / s.vel;
    const largo = Math.max(natural, necesita);
    segmentos.push({ id: s.id, src_ini: s.ini, src_fin: s.fin, vel: s.vel, out_ini: cur, out_fin: cur + largo, espera: largo - natural, rotulo: s.rotulo, etiqueta: s.etiqueta ?? null });
    cur += largo;
  }
  const cierre_ini = cur;
  poner('cierre', cierre_ini + 1.2);
  const cierre_fin = Math.max(cierre_ini + 4.2, nar_fin + 0.9);
  const total = cierre_fin;

  const salida = (t) => {
    for (const s of segmentos) {
      if (t >= s.src_ini - 1e-6 && t <= s.src_fin + 1e-6) return s.out_ini + Math.min(s.out_fin - s.out_ini, (t - s.src_ini) / s.vel);
      if (t < s.src_ini) return s.out_ini;
    }
    return cierre_ini;
  };
  const en_seg = (t) => segmentos.some((s) => t >= s.src_ini - 1e-6 && t <= s.src_fin + 1e-6);

  const senales = [];
  for (const c of ['J10', 'A9', 'B9']) {
    const k = clic(`enemy-cell-${c}`);
    const t = salida(k.t);
    senales.push({ ini: t - 0.7, fin: t + 0.9, caja: k.caja });
  }
  const t_zoom = salida(t_b9);
  const s3 = segmentos[2];
  const camara = [
    { t: 0, ...RADAR },
    { t: t_zoom - 0.35, ...RADAR },
    { t: t_zoom + 0.2, cx: 150, cy: 600, escala: 3.1 },
    { t: t_zoom + 1.0, cx: 150, cy: 600, escala: 3.1 },
    { t: t_zoom + 1.6, ...RADAR },
    { t: s3.out_ini - 0.05, ...RADAR },
    { t: s3.out_ini + 0.5, cx: 640, cy: 380, escala: 1.7 },
  ];

  const sfx = [{ t: 0.1, nombre: 'golpe_intro', vol: 1 }, { t: 0.35, nombre: 'whoosh', vol: 0.8 }];
  for (const s of segmentos) sfx.push({ t: s.out_ini + 0.03, nombre: 'whoosh_corto', vol: 0.9 });
  for (const k of m) {
    if (k.tipo !== 'clic' || !k.testid.startsWith('enemy-cell-') || !en_seg(k.t)) continue;
    const x = disp.find((q) => q.casilla === k.testid.slice(11));
    const rafaga = k.t >= raf[0].t - 0.5;
    const t = salida(k.t);
    sfx.push({ t, nombre: 'canon', vol: rafaga ? 0.5 : 1 });
    if (x.resultado === 'miss' || x.resultado === 'water') sfx.push({ t: t + 0.05, nombre: 'agua', vol: 1 });
    else {
      sfx.push({ t: salida(k.t + 0.3), nombre: 'impacto', vol: rafaga ? 0.55 : 1 });
      if (x.resultado === 'sunk') {
        sfx.push({ t: salida(k.t + 0.4), nombre: 'explosion', vol: rafaga ? 0.65 : 1 });
        if (!rafaga || k === clic('enemy-cell-C5')) sfx.push({ t: salida(k.t + 0.9), nombre: 'hundimiento', vol: rafaga ? 0.6 : 1 });
      }
    }
  }
  sfx.push({ t: cierre_ini + 0.05, nombre: 'fanfarria', vol: 1 }, { t: cierre_ini + 0.3, nombre: 'whoosh', vol: 0.7 }, { t: cierre_ini + 2.3, nombre: 'ping', vol: 0.6 });
  sfx.sort((a, b) => a.t - b.t);

  const subtitulos = [];
  for (const n of narraciones) {
    const fr = n.texto.match(/[^.!?]+[.!?]+»?|[^.!?]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [n.texto];
    const tot = fr.reduce((a, f) => a + f.length, 0);
    let t = n.inicio;
    for (const f of fr) {
      const dd = ((n.fin - n.inicio) * f.length) / tot;
      subtitulos.push({ ini: t, fin: t + dd, texto: f });
      t += dd;
    }
  }
  return { fps: FPS, ancho: ANCHO, alto: ALTO, url: URL_JUEGO, duracion: total, frames: Math.ceil(total * FPS), hook, segmentos, narraciones, subtitulos, senales, camara, cierre: { ini: cierre_ini, fin: total }, sfx };
}
