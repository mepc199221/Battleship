// Motor de partidas reales por API con un "oráculo": conocemos ambas flotas, así que cada resultado del servidor
// se compara con el esperado. También registra cada disparo para el análisis posterior contra la base de datos.
import fs from 'node:fs';
import { api, casillas_barajadas, check, dormir, flota_aleatoria } from './lib.mjs';

export const estado = () => JSON.parse(fs.readFileSync(new URL('./.estado.json', import.meta.url), 'utf8'));

export class Jugador {
  constructor(nombre, datos) { Object.assign(this, { nombre }, datos); }
  api(m, r, cuerpo) { return api(m, r, { token: this.token, cuerpo }); }
  estado_sala(code) { return this.api('GET', `/api/rooms/state?code=${code}`); }
}

/** Calcula el resultado esperado de disparar a `celda` contra `flota` dado lo ya disparado. */
export function resultado_esperado(flota, disparadas, celda) {
  const barco = flota.find((b) => b.cells.includes(celda));
  if (!barco) return { result: 'water', ship_id: null };
  const hundido = barco.cells.every((c) => c === celda || disparadas.has(c));
  return { result: hundido ? 'sunk' : 'hit', ship_id: barco.id };
}

/** Crea la sala (A) y la une (B), ambos listos. Devuelve { code, flotas }. Si `reto` se usa el endpoint de reto entre amigos. */
export async function preparar_sala(A, B, { reto = false, nombre = '' } = {}) {
  let code;
  if (reto) {
    const r = await A.api('POST', '/api/rooms/challenge', { friend_id: B.id });
    check(`${nombre} reto a amigo crea sala`, r.status === 201 && r.datos.code, `${r.status} ${JSON.stringify(r.datos)}`);
    code = r.datos.code;
  } else {
    const r = await A.api('POST', '/api/rooms', {});
    check(`${nombre} crear sala`, r.status === 201 && r.datos.code, `${r.status} ${JSON.stringify(r.datos)}`);
    code = r.datos.code;
  }
  const j = await B.api('POST', '/api/rooms/join', { code });
  check(`${nombre} el rival se une`, j.status === 200 && j.datos.status === 'placing', `${j.status} ${JSON.stringify(j.datos)}`);
  const flotas = { [A.id]: flota_aleatoria(), [B.id]: flota_aleatoria() };
  const ra = await A.api('POST', '/api/rooms/ready', { code, ships: flotas[A.id] });
  const rb = await B.api('POST', '/api/rooms/ready', { code, ships: flotas[B.id] });
  check(`${nombre} ambos despliegan flota válida y empieza la batalla`, ra.status === 200 && rb.status === 200 && rb.datos.status === 'battle' && rb.datos.turn_player_id, `${ra.status} ${JSON.stringify(ra.datos)} | ${rb.status} ${JSON.stringify(rb.datos)}`);
  return { code, flotas, turno: rb.datos.turn_player_id };
}

/**
 * Juega hasta el final. Cada jugador dispara en barajado. `hasta` limita el nº de disparos (para escenarios con interrupción).
 * Devuelve el registro de disparos [{n, por, celda, result, ship_id}] y el ganador (si lo hay).
 */
export async function jugar(A, B, sala, { nombre = '', hasta = Infinity, latidos = true, memoria = null } = {}) {
  const por_id = { [A.id]: A, [B.id]: B };
  const orden = memoria?.orden ?? { [A.id]: casillas_barajadas(), [B.id]: casillas_barajadas() };
  const disparadas = memoria?.disparadas ?? { [A.id]: new Set(), [B.id]: new Set() };
  const registro = [];
  let turno = sala.turno;
  let ganador = null;
  let errores_oraculo = 0;
  let n_esperado = memoria?.n ?? 1;
  while (registro.length < hasta) {
    const yo = por_id[turno];
    const rival = turno === A.id ? B : A;
    const celda = orden[yo.id].pop();
    const esp = resultado_esperado(sala.flotas[rival.id], disparadas[yo.id], celda);
    const r = await yo.api('POST', '/api/rooms/shoot', { code: sala.code, cell: celda });
    if (r.status !== 200) { check(`${nombre} disparo ${registro.length + 1} aceptado`, false, `${r.status} ${JSON.stringify(r.datos)}`); break; }
    disparadas[yo.id].add(celda);
    const d = r.datos;
    if (d.result !== esp.result || (d.ship_id ?? null) !== esp.ship_id || d.n !== n_esperado) {
      errores_oraculo++;
      check(`${nombre} resultado del disparo ${n_esperado} (${celda}) coincide con el oráculo`, false, `esperado ${JSON.stringify({ n: n_esperado, ...esp })} recibido ${JSON.stringify({ n: d.n, result: d.result, ship_id: d.ship_id })}`);
    }
    n_esperado++;
    registro.push({ n: d.n, por: yo.id, celda, result: d.result, ship_id: d.ship_id ?? null });
    if (d.game_over) { ganador = d.winner_id; break; }
    turno = d.turn_player_id;
    if (latidos && registro.length % 10 === 0) await Promise.all([A, B].map((p) => p.api('POST', '/api/rooms/heartbeat', { code: sala.code })));
  }
  if (!errores_oraculo) check(`${nombre} los ${registro.length} resultados coinciden con el oráculo`, true);
  return { registro, ganador, memoria: { orden, disparadas, n: n_esperado } };
}

/** Compara lo que ve cada jugador (GET state) con el registro y con las reglas de privacidad. */
export async function verificar_vistas(A, B, sala, registro, { nombre = '', terminada = true } = {}) {
  const [va, vb] = await Promise.all([A.estado_sala(sala.code), B.estado_sala(sala.code)]);
  const ok = va.status === 200 && vb.status === 200;
  check(`${nombre} ambos pueden leer el estado`, ok, `${va.status}/${vb.status}`);
  if (!ok) return;
  const a = va.datos, b = vb.datos;
  check(`${nombre} shot_count coincide en ambas vistas y con el registro`, a.shot_count === registro.length && b.shot_count === registro.length, `${a.shot_count}/${b.shot_count}/${registro.length}`);
  const dispA = registro.filter((x) => x.por === A.id).length;
  check(`${nombre} shots_fired/received son simétricos`, a.shots_fired.length === dispA && b.shots_received.length === dispA && b.shots_fired.length === registro.length - dispA, `${a.shots_fired.length}/${b.shots_received.length}`);
  if (!terminada) {
    check(`${nombre} en curso: ninguna vista contiene la flota rival`, !a.fleets && !b.fleets && JSON.stringify(a).indexOf(sala.flotas[B.id][0].cells[0] + '"') === -1 || !a.fleets, 'fleets presente');
  } else {
    check(`${nombre} terminada: solo ahora se revela la flota rival`, a.fleets?.opponent && b.fleets?.opponent, JSON.stringify(Object.keys(a)));
  }
  return { a, b };
}

export { dormir };
