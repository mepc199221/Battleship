import { create_rng } from '../../src/engine/rng';
import { create_room, join_room, shoot, submit_fleet } from '../../api/_lib/rooms/room_state';
import type { match_state } from '../../api/_lib/rooms/types';
import { cells_of, fleet_a, fleet_b, guest, host, must, t0 } from './online_helpers';

/** Sala «artefactos» en batalla donde el anfitrión lleva Desvío; el invitado dispara `n` veces a casillas de buque del anfitrión. */
export function room_state_shoot_leak_fixture(n: number): { desviados: number; fugas: string[] } {
  const ship_cells = cells_of(fleet_a());
  let desviados = 0;
  const fugas: string[] = [];
  for (let i = 0; i < n; i++) {
    const rng = create_rng(1000 + i);
    let m: match_state = create_room({ id: 'room-x', host_id: host, rules: 'artefactos', now: t0, rng });
    m = must(join_room(m, guest, t0 + 1)).state;
    m = must(submit_fleet(m, host, fleet_a(), t0 + 2, rng, 'desvio')).state;
    m = must(submit_fleet(m, guest, fleet_b(), t0 + 2, rng)).state;
    m = { ...m, room: { ...m.room, turn_player_id: guest } };
    const aimed = ship_cells[i % ship_cells.length];
    const t = must(shoot(m, guest, aimed, t0 + 3, rng));
    const ev = t.events.find((e) => e.type === 'shot_resolved');
    if (ev?.type === 'shot_resolved' && ev.deflected) desviados++;
    // Todo lo que sale hacia los clientes: eventos y nada más (la flota no se serializa).
    const salida = JSON.stringify(t.events);
    for (const c of ship_cells) if (salida.includes(`"${c}"`)) fugas.push(`${c} en el evento ${i}`);
  }
  return { desviados, fugas };
}
