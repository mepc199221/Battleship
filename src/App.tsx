import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import WorldMap from './components/WorldMap';
import TargetBriefing from './components/TargetBriefing';
import FleetPlacement from './components/FleetPlacement';
import TacticalBoard from './components/TacticalBoard';
import BattleLog from './components/BattleLog';
import VoiceControls from './components/VoiceControls';
import EndgameModal from './components/EndgameModal';
import BitacoraPanel from './components/BitacoraPanel';
import MusicPlayer from './components/MusicPlayer';
import ArsenalPanel from './components/ArsenalPanel';
import ModeMenu, { type game_mode } from './components/ModeMenu';
import VersusGame from './components/VersusGame';
import HomePage from './components/HomePage';
import InstallButton from './components/InstallButton';
import { GeneralCard } from './components/GeneralAvatar';
import PendingOrder, { type pending_order } from './components/PendingOrder';
import { use_voice_control, VOICE_LANG } from './hooks/use_voice_control';
import { use_battle_game } from './hooks/use_battle_game';
import { use_music } from './hooks/use_music';
import { is_ship_sunk, can_place_ship, coord_key, coord_to_label, create_empty_board, is_in_bounds, place_ship, remove_ship, ship_cells_for } from './engine/board';
import { create_fixed_player_fleet, create_random_fleet, fleet_specs } from './engine/fleet';
import { create_rng, random_seed } from './engine/rng';
import type { board, coord, orientation, ship_id } from './engine/types';
import { level_labels, type country_info } from './services/countries';
import { parse_voice_command, type voice_command } from './services/voice_command_parser';
import { carryover_reward } from './engine/power_ups';
import { load_arsenal, save_arsenal } from './services/arsenal_store';
import GuidedTour, { is_tour_auto_enabled, mark_tour_seen } from './components/GuidedTour';
import { is_arsenal_enabled, is_home_enabled, is_memory_enabled, is_test_mode, is_voice_confirm_default_on } from './services/test_mode';
import { cargar_memoria, guardar_partida, type origen_memoria } from './services/memory_store';
import { construir_partida, crear_memoria_vacia, registrar_partida, type memoria as tipo_memoria } from './engine/memory';
import { cancel_speech, is_narrative_enabled, set_voice_replies_enabled, speak_es } from './services/radio_speech';
import { play_ui_click, set_sound_enabled } from './services/sound_engine';
import { is_online_enabled } from './online/app/online_flag';
import { hay_sesion } from './online/auth/hay_sesion';
import { parse_online_route } from './online/app/online_routes';

// Modo online: solo se descarga si el interruptor está activo (VITE_ONLINE=on o ?online=on en pruebas).
const HistoriaApp = lazy(() => import('./components/historia/HistoriaApp'));
const OnlineApp = lazy(() => import('./online/app/OnlineApp'));

type screen = 'map' | 'placement' | 'battle';

type pending_action =
  | { kind: 'fire'; coord: coord; label: string }
  | { kind: 'place'; ship_id: ship_id; coord: coord; direction: orientation; label: string };

interface pending_state {
  order: pending_order;
  action: pending_action;
  expires_at: number;
}

/** Tiempo que una orden de voz espera confirmación antes de caducar. */
const confirm_timeout_s = 20;

const direction_labels: Record<orientation, string> = { horizontal: 'horizontal', vertical: 'vertical' };

function initial_fleet(): board {
  return is_test_mode() ? create_fixed_player_fleet() : create_empty_board();
}

export default function App() {
  const [screen, set_screen] = useState<screen>('map');
  const [selected, set_selected] = useState<country_info | null>(null);
  const [player_fleet, set_player_fleet] = useState<board>(initial_fleet);
  const lang = VOICE_LANG;
  const [feedback, set_feedback] = useState('');
  const [tts_enabled, set_tts_enabled] = useState(is_narrative_enabled);
  const [sound_enabled, set_sound_on] = useState(true);
  const [memoria, set_memoria] = useState<tipo_memoria | null>(null);
  const [memoria_origen, set_memoria_origen] = useState<origen_memoria | null>(null);
  const [memoria_estado, set_memoria_estado] = useState('');
  const [bitacora_abierta, set_bitacora_abierta] = useState(false);
  const [direction, set_direction] = useState<orientation>('horizontal');
  const [confirm_enabled, set_confirm_enabled] = useState(is_voice_confirm_default_on);
  const online_enabled = is_online_enabled();
  const [online_route] = useState(() => (online_enabled ? parse_online_route(window.location.pathname) : null));
  const [mode, set_mode] = useState<game_mode>(online_route ? 'online' : 'cpu');
  // Acceso o ranking global pedidos desde el modo historia: al salir del modo online se vuelve a historia.
  const [online_intent, set_online_intent] = useState<{ login: boolean; tab?: 'global'; home?: boolean } | null>(null);
  const [show_home, set_show_home] = useState(() => is_home_enabled() && !online_route);
  const [recompensa, set_recompensa] = useState('');
  const arsenal_guardado_ref = useRef<number | null>(null);
  const [pending, set_pending] = useState<pending_state | null>(null);
  const [tour_open, set_tour_open] = useState(false);
  // Partida de práctica del tutorial: no toca la memoria ni el arsenal guardados.
  const [practica, set_practica] = useState(false);
  const [seconds_left, set_seconds_left] = useState(confirm_timeout_s);
  const partida_guardada_ref = useRef<number | null>(null);
  const memoria_activa = is_memory_enabled();

  const battle = use_battle_game();
  const { game } = battle;
  const music = use_music(screen === 'battle' && game?.phase === 'battle' && sound_enabled);

  // Carga la memoria (memoria.json vía /api/memoria, o el navegador) al abrir el juego.
  useEffect(() => {
    if (!memoria_activa) return;
    void cargar_memoria().then((resultado) => {
      set_memoria(resultado.memoria);
      set_memoria_origen(resultado.origen);
    });
  }, [memoria_activa]);

  // Al terminar una partida se anota en la bitácora y la IA la usa en la siguiente.
  useEffect(() => {
    if (!game || game.phase === 'battle' || !memoria_activa || practica) return;
    if (partida_guardada_ref.current === game.started_at) return;
    partida_guardada_ref.current = game.started_at;
    const partida = construir_partida(game, Date.now());
    set_memoria((previa) => registrar_partida(previa ?? crear_memoria_vacia(), partida));
    void guardar_partida(partida).then((origen) => {
      set_memoria_origen(origen);
      set_memoria_estado('Partida guardada en la memoria para futuros ataques');
    });
  }, [game, memoria_activa, practica]);

  // Al terminar la partida se guardan las ráfagas (las que sobran + la recompensa) para la siguiente.
  useEffect(() => {
    if (!game || game.phase === 'battle' || !is_arsenal_enabled() || practica) return;
    if (arsenal_guardado_ref.current === game.started_at) return;
    arsenal_guardado_ref.current = game.started_at;
    const intacta = game.player_board.ships.every((s) => !is_ship_sunk(game.player_board, s));
    const premio = carryover_reward(game.phase === 'victory' ? 'victory' : 'defeat', intacta);
    const total = save_arsenal(game.power_ups.salvo + premio);
    if (premio > 0) set_recompensa(`Recompensa: +${premio} ráfaga${premio > 1 ? 's' : ''}${intacta ? ' (victoria sin perder ningún buque)' : ''}. Arsenal para la próxima partida: ${total}.`);
    else if (total > 0) set_recompensa(`Arsenal para la próxima partida: ${total} ráfaga${total > 1 ? 's' : ''}.`);
  }, [game, practica]);

  const select_country = (country: country_info) => {
    play_ui_click();
    set_selected(country);
  };

  const go_to_placement = () => {
    if (!selected) return;
    play_ui_click();
    set_player_fleet(practica ? create_empty_board() : initial_fleet());
    set_screen('placement');
  };

  const begin_battle = () => {
    if (!selected || player_fleet.ships.length !== fleet_specs.length) return;
    set_memoria_estado('');
    battle.start_game({ country_name: selected.name_es, difficulty: selected.level, player_board: player_fleet, memoria: memoria_activa && !practica ? memoria : null, starting_salvos: is_arsenal_enabled() && !practica ? load_arsenal() : 0 });
    set_recompensa('');
    set_screen('battle');
  };

  const start_tour = () => {
    battle.reset();
    set_selected(null);
    set_pending(null);
    set_mode('cpu');
    set_player_fleet(create_empty_board());
    set_screen('map');
    set_practica(true);
    set_show_home(false);
    set_tour_open(true);
  };

  const close_tour = () => {
    mark_tour_seen();
    set_tour_open(false);
    if (screen !== 'battle') set_practica(false);
  };

  const back_to_map = () => {
    set_practica(false);
    battle.reset();
    set_selected(null);
    set_player_fleet(initial_fleet());
    set_screen('map');
  };

  const rematch = () => {
    set_practica(false);
    battle.reset();
    set_player_fleet(initial_fleet());
    set_screen('placement');
  };

  // Una orden pendiente caduca sola (así un «sí» tardío no ejecuta algo olvidado).
  useEffect(() => {
    if (!pending) return;
    const tick = () => {
      const left = Math.ceil((pending.expires_at - Date.now()) / 1000);
      if (left <= 0) {
        set_pending(null);
        set_feedback('Orden caducada sin confirmar.');
        speak_es('Orden caducada.');
      } else {
        set_seconds_left(left);
      }
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [pending]);

  // Al cambiar de fase o terminar la batalla, ninguna orden pendiente sigue vigente.
  const battle_active = screen === 'battle' && game?.phase === 'battle';
  useEffect(() => {
    set_pending((p) => (p && ((p.action.kind === 'fire' && !battle_active) || (p.action.kind === 'place' && screen !== 'placement')) ? null : p));
  }, [screen, battle_active]);

  const open_pending = (action: pending_action, heard: string, summary: string) => {
    set_seconds_left(confirm_timeout_s);
    set_pending({ action, order: { kind: action.kind, heard, summary }, expires_at: Date.now() + confirm_timeout_s * 1000 });
  };

  /** Comprueba una orden de colocación contra el tablero actual (mover un buque ya colocado también vale). */
  const plan_placement = (command: Extract<voice_command, { type: 'place_ship' }>) => {
    const spec = command.ship_id ? fleet_specs.find((s) => s.id === command.ship_id) : fleet_specs.find((s) => !player_fleet.ships.some((p) => p.id === s.id));
    if (!spec) return { ok: false as const, reason: 'Toda la flota ya está desplegada. Indique qué buque desea mover.' };
    const dir = command.direction ?? direction;
    const base = remove_ship(player_fleet, spec.id);
    const label = `${spec.name_es} en ${command.label}, ${direction_labels[dir]}`;
    if (!ship_cells_for(spec, command.coord, dir).every(is_in_bounds)) return { ok: false as const, reason: `${label}: se sale del tablero. Pruebe otra casilla u orientación.` };
    if (!can_place_ship(base, spec, command.coord, dir)) return { ok: false as const, reason: `${label}: choca con otro buque.` };
    return { ok: true as const, spec, dir, label, board: place_ship(base, spec, command.coord, dir) as board };
  };

  const run_action = (action: pending_action, heard: string) => {
    if (action.kind === 'fire') {
      battle.log_message('voice', `Orden confirmada: «${heard}» → Fuego en ${action.label}`);
      battle.fire(action.coord);
      return;
    }
    const plan = plan_placement({ type: 'place_ship', ship_id: action.ship_id, coord: action.coord, label: action.label, direction: action.direction });
    if (!plan.ok) {
      speak_es(plan.reason);
      set_feedback(plan.reason);
      return;
    }
    set_player_fleet(plan.board);
    set_direction(plan.dir);
    const complete = plan.board.ships.length === fleet_specs.length;
    set_feedback(`${plan.label} · desplegado${complete ? ' · flota completa' : ''}`);
    speak_es(`${plan.spec.name_es} desplegado en ${action.label}, ${direction_labels[plan.dir]}.${complete ? ' Flota completa. Diga iniciar batalla.' : ''}`);
  };

  /** Punto único de entrada para órdenes de voz y órdenes escritas. Solo la voz pide confirmación. */
  const handle_command = (text: string, source: 'voice' | 'text' = 'voice') => {
    const command = parse_voice_command(text);
    if (mode === 'versus' && screen === 'map') {
      set_feedback(`«${text}» → órdenes de voz no disponibles en el modo versus`);
      speak_es('En el modo versus se juega con el ratón o el dedo, General.');
      return;
    }
    const in_battle = screen === 'battle' && game !== null;
    const needs_confirm = source === 'voice' && confirm_enabled;
    const note = (message: string) => set_feedback(`«${text}» → ${message}`);

    switch (command.type) {
      case 'fire': {
        if (!in_battle) {
          note(`Fuego en ${command.label}`);
          speak_es('Aún no hay batalla en curso, General.');
          return;
        }
        if (needs_confirm && game.phase === 'battle' && game.turn === 'player' && !(coord_key(command.coord) in game.enemy_board.shots)) {
          note(`Fuego en ${command.label} — esperando confirmación`);
          open_pending({ kind: 'fire', coord: command.coord, label: command.label }, text, `Fuego en ${command.label}`);
          speak_es(`Fuego en ${command.label}. ¿Confirma, General?`);
          return;
        }
        set_pending(null);
        note(`Fuego en ${command.label}`);
        battle.log_message('voice', `Orden recibida: «${text}» → Fuego en ${command.label}`);
        battle.fire(command.coord);
        return;
      }
      case 'place_ship': {
        if (screen !== 'placement') {
          note(`Colocar en ${command.label}`);
          speak_es('Solo puedo desplegar buques durante la fase de despliegue, General.');
          return;
        }
        const plan = plan_placement(command);
        if (!plan.ok) {
          note(plan.reason);
          set_pending(null);
          speak_es(plan.reason);
          return;
        }
        if (needs_confirm) {
          note(`${plan.label} — esperando confirmación`);
          open_pending({ kind: 'place', ship_id: plan.spec.id, coord: command.coord, direction: plan.dir, label: command.label }, text, plan.label);
          speak_es(`Entendí: ${plan.label}. ¿Confirma, General?`);
          return;
        }
        set_pending(null);
        note(plan.label);
        run_action({ kind: 'place', ship_id: plan.spec.id, coord: command.coord, direction: plan.dir, label: command.label }, text);
        return;
      }
      case 'activate_salvo': {
        note('Activar ráfaga');
        if (!in_battle) speak_es('No hay batalla en curso, General.');
        else battle.use_salvo();
        return;
      }
      case 'orientation': {
        if (screen !== 'placement') {
          speak_es('La orientación solo se cambia durante el despliegue.');
          return;
        }
        const next: orientation = command.direction === 'toggle' ? (direction === 'horizontal' ? 'vertical' : 'horizontal') : command.direction;
        set_direction(next);
        note(`Orientación ${direction_labels[next]}`);
        speak_es(`Orientación ${direction_labels[next]}.`);
        return;
      }
      case 'auto_deploy': {
        if (screen !== 'placement') {
          speak_es('El despliegue automático solo está disponible en la fase de despliegue.');
          return;
        }
        set_pending(null);
        set_player_fleet(create_random_fleet(create_rng(random_seed())));
        note('Despliegue automático');
        speak_es('Despliegue automático completado. Diga iniciar batalla cuando esté listo.');
        return;
      }
      case 'confirm': {
        if (!pending) {
          note('sin orden pendiente');
          speak_es('No hay ninguna orden pendiente, General.');
          return;
        }
        set_pending(null);
        note(`Confirmado: ${pending.order.summary}`);
        run_action(pending.action, pending.order.heard);
        return;
      }
      case 'cancel': {
        if (!pending) {
          note('sin orden pendiente');
          speak_es('No hay ninguna orden pendiente, General.');
          return;
        }
        set_pending(null);
        note(`Cancelado: ${pending.order.summary}`);
        speak_es('Orden cancelada.');
        return;
      }
      case 'select_country': {
        note(`Objetivo ${command.country.name_es}`);
        if (screen !== 'map') {
          speak_es('Objetivo ya fijado. Termine la operación en curso.');
          if (in_battle) battle.log_message('voice', `Orden recibida: «${text}» → ignorada (batalla en curso)`);
          return;
        }
        select_country(command.country);
        speak_es(`Objetivo fijado: ${command.country.name_es}. Nivel ${level_labels[command.country.level]}`);
        return;
      }
      case 'deploy': {
        note('Desplegar flota');
        if (screen === 'map' && selected) go_to_placement();
        else speak_es(screen === 'map' ? 'Primero seleccione un país enemigo.' : 'Orden no aplicable ahora.');
        return;
      }
      case 'start_battle': {
        note('Iniciar batalla');
        if (screen === 'placement' && player_fleet.ships.length === fleet_specs.length) begin_battle();
        else speak_es('Despliegue la flota completa antes de iniciar.');
        return;
      }
      default: {
        note('orden no reconocida');
        if (in_battle) battle.log_message('voice', `Orden no reconocida: «${text}»`);
        speak_es('Orden no entendida. Repita, por favor.');
      }
    }
  };

  const voice = use_voice_control({ lang, on_transcript: (transcript) => handle_command(transcript, 'voice') });

  const toggle_tts = useCallback(() => {
    set_tts_enabled((on) => {
      set_voice_replies_enabled(!on);
      if (on) cancel_speech();
      return !on;
    });
  }, []);

  const toggle_sound = useCallback(() => {
    set_sound_on((on) => {
      set_sound_enabled(!on);
      return !on;
    });
  }, []);

  const shots_fired = game ? Object.keys(game.enemy_board.shots).length : 0;

  const in_progress = screen !== 'map' || selected !== null;
  if (show_home) {
    const con_sesion = hay_sesion();
    return (
      <HomePage
        extra_actions={<InstallButton />}
        con_sesion={con_sesion}
        on_login={
          online_enabled
            ? () => {
                set_online_intent({ login: true, home: true });
                set_mode('online');
                if (screen !== 'map') {
                  battle.reset();
                  set_screen('map');
                }
                set_show_home(false);
              }
            : undefined
        }
        in_progress={in_progress}
        on_continue={() => set_show_home(false)}
        on_start_tour={start_tour}
        on_start_online={
          online_enabled
            ? () => {
                set_mode('online');
                if (screen !== 'map') {
                  battle.reset();
                  set_screen('map');
                }
                set_show_home(false);
              }
            : undefined
        }
        on_start_cpu={() => {
          if (is_tour_auto_enabled()) {
            start_tour();
            return;
          }
          set_mode('cpu');
          set_show_home(false);
        }}
        on_start_historia={() => {
          set_mode('historia');
          if (screen !== 'map') {
            battle.reset();
            set_screen('map');
          }
          set_show_home(false);
        }}
        on_start_versus={() => {
          set_mode('versus');
          if (screen !== 'map') {
            battle.reset();
            set_screen('map');
          }
          set_show_home(false);
        }}
      />
    );
  }

  const en_historia = screen === 'map' && mode === 'historia';
  return (
    <div className={`mx-auto flex min-h-screen max-w-7xl flex-col p-4 ${en_historia ? 'gap-2 sm:gap-3' : 'gap-4'}`}>
      <header className={`flex flex-wrap items-center justify-between gap-2 border-b border-radar-600 ${en_historia ? 'pb-1' : 'pb-3'}`}>
        <div>
          <h1 className="text-xl font-bold uppercase tracking-[0.3em] text-radar-400">
            <button
              type="button"
              data-testid="title-home"
              className="uppercase tracking-[0.3em] hover:text-radar-300"
              title="Volver a la página de inicio"
              onClick={() => {
                set_tour_open(false);
                set_show_home(true);
              }}
            >
              Batalla Naval · Centro de mando
            </button>
          </h1>
          {!en_historia && <p className="text-xs text-radar-400/70">General, la flota espera sus órdenes.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider sm:gap-3">
          {en_historia ? (
            // Modo historia: sin panel de voz; el silencio global sigue al alcance en la cabecera.
            <button type="button" data-testid="sound-toggle" aria-pressed={sound_enabled} className="btn px-2 py-1 text-xs" onClick={toggle_sound}>
              Sonido: {sound_enabled ? 'ON' : 'OFF'}
            </button>
          ) : (
            <span data-testid="phase-indicator" data-screen={screen} className="rounded border border-radar-600 px-2 py-1">
              Fase: {screen === 'map' && mode === 'versus' ? 'Versus' : screen === 'map' ? '1 · Objetivo' : screen === 'placement' ? '2 · Despliegue' : '3 · Combate'}
            </span>
          )}
          <button type="button" data-testid="home-button" className="btn px-2 py-1 text-xs" onClick={() => {
              set_tour_open(false);
              set_show_home(true);
            }}
          >
            Inicio
          </button>
          <button type="button" data-testid="tour-open-button" className={`btn px-2 py-1 text-xs ${en_historia ? 'hidden sm:inline-block' : ''}`} onClick={start_tour}>
            Cómo se juega
          </button>
          <button type="button" data-testid="bitacora-button" className={`btn px-2 py-1 text-xs ${en_historia ? 'hidden sm:inline-block' : ''}`} onClick={() => set_bitacora_abierta(true)}>
            Bitácora{memoria_activa && memoria ? ` (${memoria.aprendizaje.partidas_totales})` : ''}
          </button>
        </div>
      </header>

      {!en_historia && (
      <VoiceControls
        help_context={screen === 'battle' ? 'battle' : screen === 'map' ? 'map' : null}
        voice={voice}
        on_text_command={(text) => handle_command(text, 'text')}
        feedback={feedback}
        tts_enabled={tts_enabled}
        on_toggle_tts={toggle_tts}
        sound_enabled={sound_enabled}
        on_toggle_sound={toggle_sound}
        confirm_enabled={confirm_enabled}
        on_toggle_confirm={() => {
          set_confirm_enabled((on) => !on);
          set_pending(null);
        }}
      />
      )}

      {pending && (
        <PendingOrder
          order={pending.order}
          seconds_left={seconds_left}
          on_confirm={() => {
            set_pending(null);
            run_action(pending.action, pending.order.heard);
          }}
          on_cancel={() => {
            set_pending(null);
            set_feedback(`Cancelado: ${pending.order.summary}`);
            speak_es('Orden cancelada.');
          }}
        />
      )}

      {screen === 'map' && mode !== 'online' && mode !== 'historia' && <ModeMenu mode={mode} on_change={set_mode} online_enabled={online_enabled} />}

      {screen === 'map' && mode === 'online' && online_enabled && (
        <main data-testid="screen-online">
          <Suspense fallback={<p data-testid="online-loading" role="status" className="p-4 text-center text-sm text-radar-400">Cargando el modo online…</p>}>
            <OnlineApp
              key={online_intent ? (online_intent.login ? 'login' : 'ranking-global') : 'online'}
              on_exit={() => {
                if (online_intent?.home) set_show_home(true);
                set_mode(online_intent && !online_intent.home ? 'historia' : 'cpu');
                set_online_intent(null);
              }}
              initial_route={online_intent ? null : online_route}
              initial_ranking_tab={online_intent?.tab}
              on_signed_in={
                online_intent?.login
                  ? () => {
                      if (online_intent.home) {
                        set_mode('cpu');
                        set_show_home(true);
                      } else {
                        set_mode('historia');
                      }
                      set_online_intent(null);
                    }
                  : undefined
              }
            />
          </Suspense>
        </main>
      )}

      {screen === 'map' && mode === 'historia' && (
        <main data-testid="screen-historia-modo">
          <Suspense fallback={<p role="status" data-testid="historia-carga" className="p-4 text-center text-sm text-radar-400">Cargando el modo historia…</p>}>
            <HistoriaApp
              on_exit={() => {
                set_mode('cpu');
                set_show_home(true);
              }}
              on_login={
                online_enabled
                  ? () => {
                      set_online_intent({ login: true });
                      set_mode('online');
                    }
                  : undefined
              }
              on_ver_ranking={
                online_enabled
                  ? () => {
                      set_online_intent({ login: false, tab: 'global' });
                      set_mode('online');
                    }
                  : undefined
              }
            />
          </Suspense>
        </main>
      )}

      {screen === 'map' && mode === 'versus' && (
        <main data-testid="screen-versus">
          <VersusGame on_exit={() => set_mode('cpu')} />
        </main>
      )}

      {screen === 'map' && mode === 'cpu' && (
        <main className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]" data-testid="screen-map">
          <WorldMap selected_name={selected?.name_en ?? null} on_select={select_country} />
          <TargetBriefing country={selected} on_deploy={go_to_placement} on_clear={() => set_selected(null)} />
        </main>
      )}

      {screen === 'placement' && selected && (
        <main data-testid="screen-placement">
          <FleetPlacement
            board={player_fleet}
            on_change={set_player_fleet}
            on_start={begin_battle}
            on_back={() => set_screen('map')}
            country_name={selected.name_es}
            direction={direction}
            on_direction_change={set_direction}
            pending={pending?.action.kind === 'place' ? { id: pending.action.ship_id, origin: pending.action.coord, direction: pending.action.direction } : null}
          />
        </main>
      )}

      {screen === 'battle' && game && selected && (
        <main data-testid="screen-battle" className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_20rem]">
          <TacticalBoard
            variant="enemy"
            title={`Radar enemigo — ${game.country_name}`}
            board={game.enemy_board}
            reveal_ships={false}
            interactive={game.phase === 'battle' && game.turn === 'player'}
            last_shot={battle.last_shots.player}
            target={pending?.action.kind === 'fire' ? pending.action.coord : null}
            on_cell_click={(c) => battle.fire(c)}
          />
          <TacticalBoard
            variant="ally"
            title="Flota aliada"
            board={game.player_board}
            reveal_ships
            interactive={false}
            last_shot={battle.last_shots.enemy}
          />
          <div className="flex flex-col gap-4">
            <div className="panel p-3">
              <GeneralCard testid="enemy-general" seed={selected.name_en} level={selected.level} title={`General de ${selected.name_es}`} subtitle="Comandante enemigo" size={64} />
            </div>
            <div
              data-testid="turn-indicator"
              data-turn={game.turn}
              data-phase={game.phase}
              className={`panel px-3 py-2 text-center text-sm uppercase tracking-widest ${game.turn === 'player' ? 'text-radar-400' : 'animate-blink text-alert-400'}`}
            >
              {game.phase !== 'battle' ? 'Combate finalizado' : game.turn === 'player' ? 'Su turno, General' : 'El enemigo maniobra…'}
            </div>
            <div data-testid="last-shots" className="panel flex justify-between px-3 py-2 text-xs text-radar-300">
              <span>
                Su último disparo: <b data-testid="last-shot-player">{battle.last_shots.player ? coord_to_label(battle.last_shots.player) : '—'}</b>
              </span>
              <span>
                Disparo enemigo: <b data-testid="last-shot-enemy">{battle.last_shots.enemy ? coord_to_label(battle.last_shots.enemy) : '—'}</b>
              </span>
            </div>
            <ArsenalPanel power_ups={game.power_ups} can_use={game.phase === 'battle' && game.turn === 'player'} on_activate={() => battle.use_salvo()} />
            <MusicPlayer music={music} />
            <BattleLog entries={game.log} />
          </div>
        </main>
      )}

      {game && game.phase !== 'battle' && screen === 'battle' && (
        <EndgameModal
          result={game.phase === 'victory' ? 'victory' : 'defeat'}
          country_name={game.country_name}
          shots_fired={shots_fired}
          on_back_to_map={back_to_map}
          on_rematch={rematch}
          recompensa={recompensa}
          memoria_estado={practica ? 'Partida de práctica: no se guarda en la memoria' : memoria_activa ? memoria_estado || 'Guardando en la memoria…' : 'Memoria desactivada (modo de prueba)'}
        />
      )}

      {tour_open && <GuidedTour on_close={close_tour} />}

      {bitacora_abierta && (
        <BitacoraPanel memoria={memoria} origen={memoria_origen} habilitada={memoria_activa} on_close={() => set_bitacora_abierta(false)} />
      )}
    </div>
  );
}
