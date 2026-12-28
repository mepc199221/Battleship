// Guion y plan del clip «Reto: Modo historia» (segundo episodio, 1080x1920, 20-28 s): conversación de WhatsApp que reta al amigo,
// intercalada con metraje REAL del modo historia (scripts/grabar_historia.mjs → generado/historia/*.webm + marcas_historia.json).
// Las frases se sintetizan primero y el montaje se ajusta a su duración real (no al revés). Tiempos en segundos del clip.
import { URL_JUEGO } from './plan.mjs';

export const FPS = 30;
export const ANCHO = 1080;
export const ALTO = 1920;
export const FRASES_H = {
  gancho: { texto: '¿Te atreves a conquistar los mares?' },
  mapa: { texto: 'Elige un país. Algunos, bloqueados.' },
  ruta: { texto: 'Navega, dispara y derriba rocas y barcos.' },
  carril: { texto: 'Cambia de carril y esquiva misiles.' },
  jefe: { texto: 'Y al final, el jefe.' },
  victoria: { texto: '¡Conquistado! Mil puntos.' },
  campana: { texto: 'Cada victoria abre más. ¿Me superas?' },
  cierre: { texto: 'Ven y prueba el modo historia. ¡Te reto!' },
};
// Ventanas de metraje (segundos de cada toma) elegidas con las marcas de la grabación. `y` = fila superior (px del metraje 780x1688)
// del recorte que se muestra en el panel (780x621); `cam` mueve ese recorte: [u (0-1 del tramo), y].
const TOMAS = { ruta: 'toma_ruta', victoria: 'toma_victoria' };

export function construir_plan_historia(datos, dur) {
  const R = datos.ruta.marcas;
  const V = datos.victoria.marcas;
  const m = (lista, tipo, n = 0) => lista.filter((x) => x.tipo === tipo)[n];
  const t_bloq = m(R, 'mapa').t + 1.8; // clic en Japón (bloqueado) tras 1,8 s
  const tiros = R.filter((x) => x.tipo === 'disparo');
  const primeros = tiros.slice(0, 7); // primeras rocas y barcos derribados
  // Cambio de carril seguido de un misil derribado a los pocos segundos (el orden de aparición varía entre grabaciones)
  const carriles = R.filter((x) => x.tipo === 'carril');
  const carril = carriles.find((c) => tiros.some((x) => x.clase === 'misil' && x.t > c.t && x.t < c.t + 3)) ?? carriles[0];
  const misil = tiros.find((x) => x.clase === 'misil' && x.t > carril.t) ?? tiros.find((x) => x.t > carril.t + 1);
  const t_jefe = m(V, 'objeto', 2).t;
  const t_fin = m(V, 'panel_fin').t;
  const t_mapa2 = m(V, 'mapa_conquista').t;
  const t_abierto = m(V, 'abierto_nuevo').t;
  const defs = [
    { id: 'mapa', toma: 'ruta', ini: m(R, 'mapa').t + 0.7, fin: m(R, 'pais_elegido').t + 0.2, pref: 1.5, frase: 'mapa', rotulo: { num: 1, texto: 'Elige tu país' }, cam: [[0, 430], [0.3, 430], [0.44, 830]] },
    { id: 'roca', toma: 'ruta', ini: primeros[0].t - 0.5, fin: primeros.at(-1).t + 1.2, pref: 1.5, frase: 'ruta', rotulo: { num: 2, texto: 'Derriba obstáculos' }, cam: [[0, 730]] },
    { id: 'carril', toma: 'ruta', ini: carril.t - 0.6, fin: misil.t + 1.4, pref: 1.15, frase: 'carril', rotulo: { num: 3, texto: 'Cambia de carril' }, cam: [[0, 730]], etiqueta: '↔ DESLIZA O USA LAS FLECHAS' },
    { id: 'jefe', toma: 'victoria', ini: t_jefe - 0.35, fin: t_fin - 0.05, pref: 1.0, frase: 'jefe', rotulo: { num: 4, texto: '¡Vence al jefe!' }, cam: [[0, 770]] },
    { id: 'victoria', toma: 'victoria', ini: t_fin + 0.15, fin: t_fin + 3.3, pref: 1.0, frase: 'victoria', rotulo: { num: 5, texto: '¡Victoria!' }, cam: [[0, 430]] },
    { id: 'campana', toma: 'victoria', ini: t_mapa2 + 0.3, fin: t_abierto + 0.1, pref: 1.5, frase: 'campana', rotulo: { num: 5, texto: 'Conquista el mundo' }, cam: [[0, 430], [0.28, 430], [0.42, 830]] },
  ];
  // Mensajes de chat: lado 'r' = rival (izquierda), 'y' = yo (derecha); `off` = segundos tras el inicio del tramo
  const CHAT = {
    gancho: [{ lado: 'r', texto: '¿Te atreves a conquistar los mares? 🧭', off: 0.55 }],
    mapa: [{ lado: 'y', texto: 'Voy por Afganistán ⚓ ¿Cuántos puntos haces tú?', off: 0.4 }],
    roca: [{ lado: 'r', texto: 'Cuidado con rocas y barcos 😅', off: 0.5 }],
    carril: [{ lado: 'y', texto: 'Esquivo con un deslizar 👆', off: 0.5 }],
    jefe: [{ lado: 'r', texto: '¡Ahí viene el jefe final! 👹', off: 0.3 }],
    victoria: [{ lado: 'y', texto: '¡Conquistado! 1000 pts ⭐⭐⭐', off: 0.4 }],
    campana: [{ lado: 'r', texto: 'Cada país abre más 🌍 ¿Me superas?', off: 0.4 }],
  };
  const narraciones = [];
  let nar_fin = 0;
  const poner = (frase, deseado) => {
    const ini = Math.max(deseado, nar_fin + 0.18);
    narraciones.push({ id: frase, inicio: ini, fin: ini + dur[frase], texto: FRASES_H[frase].texto });
    nar_fin = ini + dur[frase];
  };
  poner('gancho', 0.55);
  const chat = [];
  const msg = (id, t0) => {
    for (const c of CHAT[id]) chat.push({ lado: c.lado, texto: c.texto, t: t0 + c.off, escribiendo: Math.max(t0, t0 + c.off - 0.8) });
  };
  const hook_fin = Math.max(2.9, nar_fin + 0.4);
  msg('gancho', 0);
  let cur = hook_fin;
  const segmentos = [];
  for (const s of defs) {
    poner(s.frase, cur + 0.3);
    const largo_fuente = s.fin - s.ini;
    const necesita = nar_fin + 0.3 - cur;
    const largo = Math.max(largo_fuente / s.pref, necesita);
    const vel = largo_fuente / largo;
    segmentos.push({ id: s.id, toma: TOMAS[s.toma], src_ini: s.ini, src_fin: s.fin, vel, out_ini: cur, out_fin: cur + largo, rotulo: s.rotulo, etiqueta: s.etiqueta ?? null, cam: s.cam });
    msg(s.id, cur);
    cur += largo;
  }
  const cierre_ini = cur;
  poner('cierre', cierre_ini + 0.8);
  const total = Math.max(cierre_ini + 4.2, nar_fin + 0.9);

  const seg_de = (tp, toma) => segmentos.find((s) => s.toma === toma && tp >= s.src_ini - 1e-6 && tp <= s.src_fin + 1e-6);
  const salida = (tp, toma) => {
    const s = seg_de(tp, toma);
    return s ? s.out_ini + (tp - s.src_ini) / s.vel : null;
  };
  const sfx = [{ t: 0.1, nombre: 'golpe_intro', vol: 0.9 }, { t: 0.3, nombre: 'whoosh', vol: 0.7 }];
  for (const c of chat) sfx.push({ t: c.t, nombre: 'mensaje', vol: 0.85 });
  for (const s of segmentos) sfx.push({ t: s.out_ini + 0.03, nombre: 'whoosh_corto', vol: 0.8 });
  // Disparos reales del metraje: cañón al tocar, impacto, y explosión cuando el objeto muere (vida 1 antes del disparo)
  for (const x of R.filter((q) => q.tipo === 'disparo')) {
    const t = salida(x.t, 'ruta');
    if (t == null) continue;
    sfx.push({ t, nombre: 'canon', vol: 0.5 });
    sfx.push({ t: t + 0.12, nombre: 'impacto', vol: 0.45 });
    if (x.vida === 1) sfx.push({ t: t + 0.22, nombre: 'explosion', vol: 0.55 });
  }
  const jf = segmentos.find((s) => s.id === 'jefe');
  for (let t = jf.out_ini + 0.3; t < jf.out_fin - 0.5; t += 0.38) sfx.push({ t, nombre: 'canon', vol: 0.38 }, { t: t + 0.1, nombre: 'impacto', vol: 0.4 });
  sfx.push({ t: jf.out_fin - 0.35, nombre: 'explosion', vol: 0.8 });
  const vi = segmentos.find((s) => s.id === 'victoria');
  sfx.push({ t: vi.out_ini + 0.1, nombre: 'ping', vol: 0.7 }, { t: vi.out_ini + 0.9, nombre: 'ping', vol: 0.5 });
  sfx.push({ t: cierre_ini + 0.05, nombre: 'fanfarria', vol: 1 }, { t: cierre_ini + 0.3, nombre: 'whoosh', vol: 0.7 }, { t: cierre_ini + 2.3, nombre: 'ping', vol: 0.6 });
  sfx.sort((a, b) => a.t - b.t);

  const subtitulos = [];
  for (const n of narraciones) {
    const fr = n.texto.match(/[^.!?¡¿]+[.!?]+»?|[¡¿][^.!?]+[.!?]+»?|[^.!?]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [n.texto];
    const tot = fr.reduce((a, f) => a + f.length, 0);
    let t = n.inicio;
    for (const f of fr) {
      const dd = ((n.fin - n.inicio) * f.length) / tot;
      subtitulos.push({ ini: t, fin: t + dd, texto: f });
      t += dd;
    }
  }
  return { fps: FPS, ancho: ANCHO, alto: ALTO, url: URL_JUEGO, duracion: total, frames: Math.ceil(total * FPS), hook: { ini: 0, fin: hook_fin }, segmentos, chat, narraciones, subtitulos, cierre: { ini: cierre_ini, fin: total }, sfx };
}
