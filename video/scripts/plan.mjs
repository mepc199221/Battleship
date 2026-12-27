// Guion y plan de montaje del video. A partir de las marcas del metraje (marcas.json) y de la duración de cada frase narrada
// se calculan los tramos de metraje (con aceleraciones y pausas), la narración, los efectos, las señales (círculos), los zooms y los subtítulos.
// Todo en segundos de la línea de tiempo FINAL del video. Lo usan generar_audio.mjs (audio) y la composición de Remotion (imagen, vía plan.json).

export const FPS = 30;
export const INTRO = 3.2;
export const CIERRE_MIN = 6;
export const URL_JUEGO = 'battleship-online-roan.vercel.app';
export const VOZ = 'Microsoft Helena Desktop';

/** Frases: `texto` es el subtítulo; `voz` es lo que se pronuncia (las casillas se deletrean para que la voz las lea bien). */
export const FRASES = {
  intro: { texto: 'Batalla Naval: ¡usted da las órdenes!', voz: 'Batalla Naval: ¡usted da las órdenes!', rate: 3 },
  paso1: { texto: 'Paso uno. Elige a tu enemigo: toca un país en el mapa. Cada país tiene su propio general.', voz: 'Paso uno. Elige a tu enemigo: toca un país en el mapa. Cada país tiene su propio general.', rate: 3 },
  paso2: { texto: 'Paso dos. Despliega tu flota: toca la casilla de proa de cada buque.', voz: 'Paso dos. Despliega tu flota: toca la casilla de proa de cada buque.', rate: 3 },
  voz1: { texto: '¿Prefieres hablar? Da la orden por voz: «Coloca el crucero en B6, horizontal».', voz: '¿Prefieres hablar? Da la orden por voz: «Coloca el crucero en be seis, horizontal».', rate: 3 },
  inicio: { texto: 'Con la flota lista, pulsa «Iniciar batalla».', voz: 'Con la flota lista, pulsa «Iniciar batalla».', rate: 3 },
  paso3: { texto: 'Paso tres: ¡dispara! Toca una casilla del radar enemigo.', voz: 'Paso tres: ¡dispara! Toca una casilla del radar enemigo.', rate: 3 },
  agua: { texto: 'El punto azul es agua; el rojo, ¡impacto!', voz: 'El punto azul es agua; el rojo, ¡impacto!', rate: 3 },
  hundido: { texto: 'Dos impactos seguidos hunden el destructor.', voz: 'Dos impactos seguidos hunden el destructor.', rate: 3 },
  voz2: { texto: 'También puedes disparar por voz: «Fuego en A7», y confirmar con «sí».', voz: 'También puedes disparar por voz: «Fuego en a siete», y confirmar con «sí».', rate: 3 },
  rafaga: { texto: 'Sigue atacando hasta hundir los cinco buques enemigos.', voz: 'Sigue atacando hasta hundir los cinco buques enemigos.', rate: 3 },
  victoria: { texto: '¡Victoria, General! La flota enemiga ha sido destruida.', voz: '¡Victoria, General! La flota enemiga ha sido destruida.', rate: 3 },
  cierre: { texto: 'Ven y prueba. Te reto a una batalla naval.', voz: 'Ven y prueba. Te reto a una batalla naval.', rate: 1 },
};

export function construir_plan(datos, duraciones) {
  const marcas = datos.marcas;
  const clics = (id) => marcas.filter((m) => m.tipo === 'clic' && m.testid === id);
  const clic1 = (id, n = 0) => {
    const m = clics(id)[n];
    if (!m) throw new Error(`Falta la marca de clic «${id}» (#${n})`);
    return m;
  };
  const disp = marcas.filter((m) => m.tipo === 'disparo');
  const voces = marcas.filter((m) => m.tipo === 'voz');
  const dis = (casilla) => disp.find((d) => d.casilla === casilla) ?? (() => { throw new Error(`Falta el disparo ${casilla}`); })();
  const victoria = marcas.find((m) => m.tipo === 'escena' && m.globo.includes('Victoria'));
  const dur_fuente = datos.duracion;

  const t_cpu = clic1('home-start-cpu').t;
  const t_deploy = clic1('deploy-fleet-button').t;
  const t_b4 = clic1('ally-cell-B4').t;
  const t_mic1 = clic1('mic-button', 0).t;
  const t_h10 = clic1('ally-cell-H10').t;
  const t_start = clic1('start-battle-button').t;
  const t_j10 = dis('J10').t;
  const t_a9 = dis('A9').t;
  const t_b9 = dis('B9').t;
  const t_mic3 = clic1('mic-button', 2).t;
  const t_voz4 = voces.at(-1).t; // el «sí» que confirma «Fuego en A7»
  const rafaga = disp.filter((d) => d.t > t_voz4 + 0.5);
  const t_rafaga0 = rafaga[0].t;
  const t_rafaga1 = rafaga.at(-1).t;

  // Tramos de metraje: [id, fuente_ini, fuente_fin, velocidad, [[frase, desfase]...], paso]
  const defs = [
    { id: 's1', ini: t_cpu - 0.9, fin: t_deploy + 0.8, vel: 1, narra: [['paso1', 0.2]], paso: { num: 1, titulo: 'Elige al enemigo' } },
    { id: 's2', ini: t_deploy + 0.8, fin: t_mic1 - 0.4, vel: 1, narra: [['paso2', 0.2]], paso: { num: 2, titulo: 'Despliega tu flota' } },
    { id: 's3', ini: t_mic1 - 0.4, fin: t_h10 - 0.4, vel: 1.4, narra: [['voz1', 0.2]], etiqueta: 'POR VOZ' },
    { id: 's4', ini: t_h10 - 0.4, fin: t_start + 2.0, vel: 1.3, narra: [['inicio', 0.2]] },
    { id: 's5a', ini: t_start + 2.0, fin: t_j10 + 1.2, vel: 1, narra: [['paso3', 0.1]], paso: { num: 3, titulo: '¡Dispara!' } },
    { id: 's5b', ini: t_j10 + 1.2, fin: t_a9 + 1.0, vel: 1, narra: [['agua', 0.1]] },
    { id: 's5c', ini: t_a9 + 1.0, fin: t_b9 + 2.0, vel: 1, narra: [['hundido', 0.1]] },
    { id: 's6', ini: t_mic3 - 0.4, fin: t_voz4 + 1.6, vel: 1.1, narra: [['voz2', 0.2]], etiqueta: 'POR VOZ' },
    { id: 's7', ini: t_rafaga0 - 0.7, fin: t_rafaga1 + 0.5, vel: 3.3, narra: [['rafaga', 0.1]], etiqueta: 'x3 ACELERADO' },
    { id: 's8', ini: victoria.t, fin: Math.min(dur_fuente - 0.1, victoria.t + 3.6), vel: 1, narra: [['victoria', 0.2]] },
  ];

  const narraciones = [];
  const poner = (frase, deseado, tope) => {
    const d = duraciones[frase];
    const inicio = Math.max(deseado, tope + 0.2);
    narraciones.push({ id: frase, inicio, fin: inicio + d, texto: FRASES[frase].texto });
    return inicio + d;
  };
  let nar_fin = poner('intro', 0.9, 0);
  let intro = Math.max(INTRO, 0); // el título dura lo que dura la presentación; la narración puede entrar al metraje
  let cur = intro;
  const segmentos = [];
  for (const d of defs) {
    const largo_fuente = d.fin - d.ini;
    let necesita = 0;
    for (const [frase, off] of d.narra) {
      nar_fin = poner(frase, cur + off, nar_fin);
      necesita = Math.max(necesita, nar_fin + 0.3 - cur);
    }
    const vel = Math.min(d.vel, Math.max(0.8, largo_fuente / Math.max(necesita, 0.01)));
    const natural = largo_fuente / vel;
    const largo = Math.max(natural, necesita);
    segmentos.push({ id: d.id, src_ini: d.ini, src_fin: d.fin, vel, out_ini: cur, out_fin: cur + largo, espera: largo - natural, paso: d.paso ?? null, etiqueta: d.etiqueta ?? null });
    cur += largo;
  }
  // Cierre
  const cierre_ini = cur;
  const cierre_voz = poner('cierre', cierre_ini + 1.7, nar_fin);
  const cierre_dur = Math.max(CIERRE_MIN, cierre_voz + 1.6 - cierre_ini);
  const total = cierre_ini + cierre_dur;

  // Fuente -> línea de tiempo final
  const salida = (t) => {
    for (const s of segmentos) {
      if (t >= s.src_ini - 1e-6 && t <= s.src_fin + 1e-6) return s.out_ini + Math.min(s.out_fin - s.out_ini, (t - s.src_ini) / s.vel);
      if (t < s.src_ini) return s.out_ini;
    }
    return cierre_ini;
  };
  const seg_de = (t) => segmentos.find((s) => t >= s.src_ini - 1e-6 && t <= s.src_fin + 1e-6) ?? null;

  // Señales (círculos + etiqueta) sobre los controles relevantes
  const sen = [];
  const senal = (marca, etiqueta, opciones = {}) => {
    const s = seg_de(marca.t);
    if (!s) return;
    const t = salida(marca.t);
    sen.push({
      ini: Math.max(s.out_ini, t - (opciones.antes ?? 0.9)),
      fin: Math.min(s.out_fin, t + (opciones.despues ?? 0.8)),
      impacto: t,
      caja: marca.caja,
      etiqueta,
      lado: opciones.lado ?? 'arriba',
      radio: opciones.radio ?? 1,
    });
  };
  senal(clic1('home-start-cpu'), 'Jugar contra la computadora', { lado: 'abajo' });
  senal(clic1('country-brazil'), 'Toca un país', { lado: 'derecha' });
  senal(clic1('deploy-fleet-button'), 'Desplegar flota', { lado: 'arriba' });
  senal(clic1('ally-cell-B2'), 'Casilla de proa', { lado: 'derecha', radio: 1.2 });
  senal(clic1('ally-cell-B4'), null, { radio: 1.2 });
  senal(clic1('mic-button', 0), 'Activa el micrófono', { lado: 'abajo', radio: 0.6 });
  senal(clic1('ally-cell-H10'), 'Último buque', { lado: 'izquierda', radio: 1.2 });
  senal(clic1('start-battle-button'), 'Iniciar batalla', { lado: 'arriba', radio: 0.55 });
  senal({ t: t_j10 - 0.1, caja: clic1('enemy-cell-J10').caja }, 'Agua', { lado: 'izquierda', radio: 1.2, antes: 1.1, despues: 1.1 });
  senal({ t: t_a9 - 0.1, caja: clic1('enemy-cell-A9').caja }, 'Impacto', { lado: 'derecha', radio: 1.2, antes: 1.0, despues: 1.1 });
  senal({ t: t_b9 - 0.1, caja: clic1('enemy-cell-B9').caja }, null, { radio: 1.2, antes: 0.8, despues: 1.4 });
  senal(clic1('mic-button', 2), 'Dispara por voz', { lado: 'abajo', radio: 0.6 });

  // Zoom suave sobre el impacto que hunde el destructor (y un acercamiento menor al primer impacto)
  const zooms = [];
  const zoom = (t_src, cx, cy, escala, antes, despues) => {
    const t = salida(t_src);
    const s = seg_de(t_src);
    zooms.push({ ini: Math.max(s.out_ini, t - antes), pico: t + 0.15, fin: Math.min(s.out_fin, t + despues), cx, cy, escala });
  };
  zoom(t_a9, 170, 560, 1.35, 0.5, 1.3);
  zoom(t_b9, 200, 540, 1.6, 0.5, 1.7);

  // Efectos de sonido sobre lo que se ve
  const sfx = [{ t: 0.25, nombre: 'golpe_intro', vol: 1 }, { t: 0.55, nombre: 'whoosh', vol: 0.8 }, { t: 1.75, nombre: 'ping', vol: 0.7 }];
  const pasos = [];
  for (const s of segmentos) {
    if (s.paso) {
      pasos.push({ num: s.paso.num, titulo: s.paso.titulo, ini: s.out_ini, fin: s.out_ini + 3.4 });
      sfx.push({ t: s.out_ini + 0.05, nombre: 'whoosh_corto', vol: 0.9 });
    }
    if (s.etiqueta) sfx.push({ t: s.out_ini + 0.05, nombre: 'whoosh_corto', vol: 0.7 });
  }
  for (const m of marcas) {
    if (m.tipo === 'clic') {
      if (!seg_de(m.t)) continue;
      const t = salida(m.t);
      if (m.testid.startsWith('enemy-cell-')) {
        const d = disp.find((x) => x.casilla === m.testid.slice(11));
        const en_rafaga = m.t >= t_rafaga0 - 0.7;
        sfx.push({ t, nombre: 'canon', vol: en_rafaga ? 0.55 : 1 });
        const res = d?.resultado;
        if (res === 'miss' || res === 'water') sfx.push({ t: t + 0.05, nombre: 'agua', vol: 1 });
        else {
          sfx.push({ t: salida(m.t + 0.3), nombre: 'impacto', vol: en_rafaga ? 0.6 : 1 });
          if (res === 'sunk') {
            sfx.push({ t: salida(m.t + 0.4), nombre: 'explosion', vol: en_rafaga ? 0.7 : 1 });
            if (!en_rafaga || m.t === t_rafaga1 || m === clic1('enemy-cell-C5')) sfx.push({ t: salida(m.t + 0.9), nombre: 'hundimiento', vol: en_rafaga ? 0.7 : 1 });
          }
        }
      } else if (m.testid === 'mic-button') sfx.push({ t, nombre: 'ping', vol: 0.55 });
      else sfx.push({ t, nombre: 'clic', vol: 1 });
    } else if (m.tipo === 'voz' && seg_de(m.t)) sfx.push({ t: salida(m.t), nombre: 'radio', vol: 1 });
  }
  const s8 = segmentos.at(-1);
  sfx.push({ t: s8.out_ini + 0.05, nombre: 'whoosh_corto', vol: 0.8 });
  sfx.push({ t: cierre_ini + 0.05, nombre: 'fanfarria', vol: 1 });
  sfx.push({ t: cierre_ini + 0.35, nombre: 'whoosh', vol: 0.7 });
  sfx.push({ t: cierre_ini + 2.4, nombre: 'ping', vol: 0.6 });
  sfx.sort((a, b) => a.t - b.t);

  // Subtítulos: una línea por oración, repartidas por longitud dentro de cada narración
  const subtitulos = [];
  for (const n of narraciones) {
    const frases = n.texto.match(/[^.!?]+[.!?]+»?|[^.!?]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [n.texto];
    const total_car = frases.reduce((a, f) => a + f.length, 0);
    let t = n.inicio;
    for (const f of frases) {
      const d = ((n.fin - n.inicio) * f.length) / total_car;
      subtitulos.push({ ini: t, fin: t + d, texto: f });
      t += d;
    }
  }

  return {
    fps: FPS,
    ancho: 1280,
    alto: 720,
    url: URL_JUEGO,
    duracion: total,
    frames: Math.ceil(total * FPS),
    intro: { ini: 0, fin: intro },
    cierre: { ini: cierre_ini, fin: total },
    segmentos,
    narraciones,
    subtitulos,
    pasos,
    senales: sen,
    zooms,
    sfx,
  };
}
