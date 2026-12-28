import { useEffect, useMemo, useState } from 'react';
import type { board, orientation } from '../engine/types';
import { create_empty_board, coord_to_label } from '../engine/board';
import { create_fixed_player_fleet, fleet_specs } from '../engine/fleet';
import {
  alive_opponents,
  apply_versus_shot,
  create_versus,
  current_player,
  describe_versus_error,
  find_player,
  max_name_length,
  max_versus_players,
  min_versus_players,
  sanitize_names,
  type versus_state,
} from '../engine/versus';
import { count_ships_remaining } from '../engine/board';
import { is_test_mode } from '../services/test_mode';
import { speak_es } from '../services/radio_speech';
import { play_enemy_fire, play_fire_shot, play_hit, play_splash, play_sunk, play_victory } from '../services/sound_engine';
import FleetPlacement from './FleetPlacement';
import TacticalBoard from './TacticalBoard';
import BattleLog from './BattleLog';
import GeneralAvatar from './GeneralAvatar';
import { use_proteger_partida } from '../hooks/use_proteger_partida';
import type { partida_guardada } from '../services/partida_en_curso';

type stage = 'setup' | 'placement' | 'battle';

const initial_board = (): board => (is_test_mode() ? create_fixed_player_fleet() : create_empty_board());

/** Pantalla intermedia para pasar el dispositivo sin que el siguiente jugador vea la flota del anterior. */
function PassDevice({ name, message, detail, on_ready }: { name: string; message: string; detail?: string; on_ready: () => void }) {
  return (
    <section data-testid="versus-pass" className="panel mx-auto max-w-lg space-y-3 p-8 text-center">
      <div className="text-xs uppercase tracking-[0.3em] text-radar-400">Pase el dispositivo</div>
      <div className="flex justify-center">
        <GeneralAvatar seed={name} level={2} label={`General ${name}`} size={96} testid="versus-avatar" />
      </div>
      <h2 data-testid="versus-pass-name" className="text-3xl font-bold uppercase tracking-widest text-amber-400">
        {name}
      </h2>
      <p className="text-sm text-radar-300">{message}</p>
      {detail && (
        <p data-testid="versus-pass-detail" className="rounded border border-radar-600/60 bg-radar-950/60 px-3 py-2 text-sm text-radar-300">
          {detail}
        </p>
      )}
      <button type="button" data-testid="versus-ready" className="btn" onClick={on_ready}>
        Estoy listo
      </button>
    </section>
  );
}

export interface versus_game_props {
  on_exit: () => void;
  /** Batalla recuperada tras recargar la página (vuelve por la pantalla «Pase el dispositivo»). */
  restaurada?: versus_state | null;
  /** Avisa a la app de lo que hay que conservar al recargar (`null` = nada). */
  on_persistir?: (partida: partida_guardada | null) => void;
}

export default function VersusGame({ on_exit, restaurada = null, on_persistir }: versus_game_props) {
  const [stage, set_stage] = useState<stage>(restaurada ? 'battle' : 'setup');
  const [count, set_count] = useState(restaurada ? restaurada.players.length : 2);
  const [names, set_names] = useState<string[]>(() => ['', '', '', ''].map((_, i) => restaurada?.players[i]?.name ?? ''));
  const [boards, set_boards] = useState<board[]>([]);
  const [placing, set_placing] = useState(0);
  const [placing_ready, set_placing_ready] = useState(false);
  const [direction, set_direction] = useState<orientation>('horizontal');
  const [game, set_game] = useState<versus_state | null>(restaurada);
  const [acknowledged, set_acknowledged] = useState(-1);
  const [target_id, set_target_id] = useState<number | null>(null);
  const [error, set_error] = useState('');
  const [draft, set_draft] = useState<board>(initial_board);

  // Anti-recarga: el despliegue (varias flotas en secreto) no se guarda, pero sí se avisa antes de perderlo.
  use_proteger_partida(stage === 'placement' || (stage === 'battle' && game?.phase === 'battle'));

  const persistible = stage === 'battle' && game !== null && game.phase === 'battle' ? game : null;
  useEffect(() => {
    on_persistir?.(persistible ? { modo: 'versus', juego: persistible } : null);
  }, [persistible, on_persistir]);
  useEffect(() => () => on_persistir?.(null), [on_persistir]);

  const final_names = useMemo(() => sanitize_names(names.slice(0, count)), [names, count]);

  /* ── Configuración ── */
  const start_placement = () => {
    set_boards([]);
    set_placing(0);
    set_placing_ready(false);
    set_draft(initial_board());
    set_stage('placement');
  };

  /* ── Despliegue (un jugador cada vez) ── */
  const confirm_fleet = () => {
    if (draft.ships.length !== fleet_specs.length) return;
    const all = [...boards, draft];
    if (all.length < count) {
      set_boards(all);
      set_placing(all.length);
      set_placing_ready(false);
      set_draft(initial_board());
      return;
    }
    const state = create_versus(final_names, all, Date.now());
    set_game(state);
    set_acknowledged(-1);
    set_target_id(null);
    set_error('');
    set_stage('battle');
  };

  /* ── Batalla ── */
  const fire = (label_target: { row: number; col: number }) => {
    if (!game || game.phase !== 'battle') return;
    const attacker = current_player(game);
    const target = target_id !== null && alive_opponents(game, attacker.id).some((p) => p.id === target_id) ? target_id : alive_opponents(game, attacker.id)[0]?.id;
    if (target === undefined) return;
    const outcome = apply_versus_shot(game, attacker.id, target, label_target, Date.now());
    if (!outcome.ok) {
      set_error(describe_versus_error(outcome.error));
      return;
    }
    set_error('');
    set_game(outcome.state);
    set_target_id(null);
    play_fire_shot();
    if (outcome.result.outcome === 'water') play_splash();
    else if (outcome.result.outcome === 'hit') play_hit();
    else play_sunk();
    if (outcome.state.phase === 'finished') setTimeout(play_victory, 900);
    else setTimeout(play_enemy_fire, 350);
    speak_es(outcome.message);
  };

  const back_to_setup = () => {
    set_game(null);
    set_stage('setup');
  };

  /* ── Vistas ── */
  if (stage === 'setup') {
    return (
      <section data-testid="versus-setup" className="panel mx-auto w-full max-w-xl space-y-4 p-5">
        <h2 className="text-lg font-bold uppercase tracking-widest text-radar-400">Versus local</h2>
        <p className="text-xs text-radar-400">
          De {min_versus_players} a {max_versus_players} jugadores en el mismo equipo. En cada turno elige <b>un</b> tablero rival y dispara una vez en él. Gana el último con flota.
        </p>

        <div role="group" aria-label="Número de jugadores" className="flex gap-2">
          {[2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              data-testid={`versus-count-${n}`}
              aria-pressed={count === n}
              onClick={() => set_count(n)}
              className={`flex-1 rounded border px-3 py-2 ${count === n ? 'border-amber-400 bg-amber-400/10 text-amber-400' : 'border-radar-600 hover:bg-radar-700/50'}`}
            >
              {n} jugadores
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {Array.from({ length: count }, (_, i) => (
            <label key={i} className="flex items-center gap-2 text-sm">
              <span className="w-20 text-radar-400">Jugador {i + 1}</span>
              <input
                data-testid={`versus-name-${i + 1}`}
                value={names[i]}
                maxLength={max_name_length}
                placeholder={`Jugador ${i + 1}`}
                onChange={(e) => set_names((prev) => prev.map((n, j) => (j === i ? e.target.value : n)))}
                className="min-w-0 flex-1 rounded border border-radar-600 bg-radar-950 px-2 py-1 text-radar-300 placeholder:text-radar-600"
              />
            </label>
          ))}
        </div>

        <button type="button" data-testid="versus-continue" className="btn w-full" onClick={start_placement}>
          Continuar al despliegue
        </button>
      </section>
    );
  }

  if (stage === 'placement') {
    const name = final_names[placing];
    if (!placing_ready) {
      return (
        <PassDevice
          name={name}
          message={`Despliegue de flota ${placing + 1} de ${count}. Los demás jugadores no deben mirar la pantalla.`}
          on_ready={() => set_placing_ready(true)}
        />
      );
    }
    const last = placing === count - 1;
    return (
      <main data-testid="versus-placement" data-player={placing + 1}>
        <FleetPlacement
          board={draft}
          on_change={set_draft}
          on_start={confirm_fleet}
          on_back={() => (placing === 0 ? set_stage('setup') : set_placing_ready(false))}
          country_name=""
          heading={`${name} — despliegue de flota ${placing + 1} de ${count}`}
          board_title={`Flota de ${name}`}
          start_label={last ? 'Confirmar flota y comenzar' : 'Confirmar flota'}
          back_label="Volver"
          direction={direction}
          on_direction_change={set_direction}
        />
      </main>
    );
  }

  // Batalla
  if (!game) return null;
  const attacker = current_player(game);
  const opponents = alive_opponents(game, attacker.id);
  const active_target = (target_id !== null ? opponents.find((p) => p.id === target_id) : undefined) ?? opponents[0];

  if (game.phase === 'finished') {
    const winner = game.winner_id ? find_player(game, game.winner_id) : undefined;
    return (
      <section data-testid="versus-winner" role="dialog" aria-modal="true" className="panel mx-auto max-w-lg space-y-3 border-amber-400 p-8 text-center">
        <div className="text-xs uppercase tracking-[0.3em] text-radar-400">Fin de la partida</div>
        <h2 data-testid="versus-winner-name" className="text-3xl font-bold uppercase tracking-widest text-amber-400">
          🏆 {winner?.name}
        </h2>
        <p className="text-sm text-radar-300">¡Es el último con flota! Disparos totales: {game.shots}.</p>
        <ul className="text-xs text-radar-400">
          {game.players.map((p) => (
            <li key={p.id}>
              {p.name}: {p.eliminated ? 'eliminado' : `${count_ships_remaining(p.board)} buques a flote`}
            </li>
          ))}
        </ul>
        <div className="flex justify-center gap-3">
          <button type="button" data-testid="versus-rematch" className="btn" onClick={() => start_placement()}>
            Revancha (mismos jugadores)
          </button>
          <button type="button" data-testid="versus-new" className="btn" onClick={back_to_setup}>
            Nueva partida
          </button>
          <button type="button" data-testid="versus-exit" className="btn btn-danger" onClick={on_exit}>
            Salir al menú
          </button>
        </div>
      </section>
    );
  }

  if (acknowledged !== game.shots) {
    const last = game.last_shot;
    const detail = last
      ? `${find_player(game, last.attacker_id)?.name} disparó a ${find_player(game, last.target_id)?.name} en ${coord_to_label(last.coord)}: ${
          last.outcome === 'water' ? 'agua' : last.outcome === 'hit' ? '¡impacto!' : `¡${last.ship_name} hundido!`
        }`
      : undefined;
    return <PassDevice name={attacker.name} message="Es su turno. Elija un tablero rival y dispare." detail={detail} on_ready={() => set_acknowledged(game.shots)} />;
  }

  const last_on_target = game.last_shot && active_target && game.last_shot.target_id === active_target.id ? game.last_shot.coord : null;
  return (
    <main data-testid="versus-battle" className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_20rem]">
      <div className="space-y-3 xl:col-span-3">
        <div data-testid="versus-turn" data-player={attacker.id} className="panel px-3 py-2 text-center text-sm uppercase tracking-widest text-amber-400">
          Turno de {attacker.name} — elija un tablero rival (uno a la vez)
        </div>
        <div role="group" aria-label="Tablero rival a atacar" className="flex flex-wrap gap-2">
          {game.players
            .filter((p) => p.id !== attacker.id)
            .map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`versus-target-${p.id}`}
                data-eliminated={p.eliminated ? 'true' : 'false'}
                aria-pressed={active_target?.id === p.id}
                disabled={p.eliminated}
                onClick={() => set_target_id(p.id)}
                className={`rounded border px-3 py-2 text-sm ${p.eliminated ? 'border-radar-700 text-radar-600 line-through' : active_target?.id === p.id ? 'border-amber-400 bg-amber-400/10 text-amber-400' : 'border-radar-600 hover:bg-radar-700/50'}`}
              >
                {p.name} · {p.eliminated ? 'eliminado' : `${count_ships_remaining(p.board)}/${p.board.ships.length} buques`}
              </button>
            ))}
        </div>
        {error && (
          <p role="alert" data-testid="versus-error" className="text-xs text-alert-400">
            {error}
          </p>
        )}
      </div>

      {active_target && (
        <TacticalBoard
          variant="enemy"
          title={`Radar — flota de ${active_target.name}`}
          board={active_target.board}
          reveal_ships={false}
          interactive
          last_shot={last_on_target}
          on_cell_click={fire}
        />
      )}
      <TacticalBoard variant="ally" title={`Su flota — ${attacker.name}`} board={attacker.board} reveal_ships interactive={false} />
      <div className="flex flex-col gap-4">
        <BattleLog entries={game.log} />
      </div>
    </main>
  );
}
