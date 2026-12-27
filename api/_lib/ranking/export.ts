import { fleet_specs } from '../../../src/engine/fleet.js';
import type { barco_registrado, disparo_registrado, partida_registrada, resultado_disparo } from '../../../src/engine/memory';
import { fail, ok, type result } from '../errors.js';
import type { match_state, stored_fleet } from '../rooms/types';
import type { match_result_record } from './types';

const nombre_resultado: Record<string, resultado_disparo> = { water: 'agua', hit: 'impacto', sunk: 'hundido' };
/** Las partidas online no tienen nivel de IA; se usa el intermedio solo para cumplir el formato de la bitácora. */
const nivel_online = 2;

const to_barcos = (fleet: stored_fleet | undefined): barco_registrado[] =>
  (fleet ?? []).map((s) => {
    const spec = fleet_specs.find((f) => f.id === s.id);
    return { id: s.id, nombre: spec?.name_es ?? s.id, celdas: [...s.cells] };
  });

/**
 * Convierte una partida online terminada al formato de la bitácora (`partida_registrada`, listo
 * para `nota_partida`). Usa solo datos de la propia partida: la flota del rival se incluye
 * únicamente si la sala ya terminó; antes queda vacía. Un ajeno recibe `not_in_match`.
 * No toca `memoria.json` del juego local.
 */
export function export_match(
  m: match_state,
  record: match_result_record,
  user_id: string,
  nicknames: Readonly<Record<string, string>> = {},
): result<partida_registrada> {
  const participated = record.winner_id === user_id || record.loser_id === user_id;
  if (!participated || record.room_id !== m.room.id) return fail('not_in_match');
  const opponent_id = record.winner_id === user_id ? record.loser_id : record.winner_id;
  const over = m.room.status === 'finished' || m.room.status === 'abandoned';
  const own_shots = m.shots.filter((s) => s.shooter_id === user_id).length;
  const disparos = [...m.shots]
    .sort((a, b) => a.n - b.n)
    .map((s): disparo_registrado => {
      const barco = s.ship_id ? fleet_specs.find((f) => f.id === s.ship_id)?.name_es : undefined;
      return { n: s.n, quien: s.shooter_id === user_id ? 'jugador' : 'enemigo', celda: s.cell, resultado: nombre_resultado[s.result], ...(barco ? { barco } : {}) };
    });
  return ok({
    id: m.room.id,
    inicio: new Date(m.room.created_at).toISOString(),
    fin: new Date(record.finished_at).toISOString(),
    pais: `Online · ${nicknames[opponent_id] ?? 'rival'}`,
    nivel: nivel_online,
    resultado: record.winner_id === user_id ? 'victoria' : 'derrota',
    turnos: own_shots,
    flota_jugador: to_barcos(m.boards[user_id]),
    flota_enemiga: over ? to_barcos(m.boards[opponent_id]) : [],
    disparos,
  });
}
