import { useCallback, useEffect, useRef, useState } from 'react';
import WorldMap from './components/WorldMap';
import TargetBriefing from './components/TargetBriefing';
import FleetPlacement from './components/FleetPlacement';
import TacticalBoard from './components/TacticalBoard';
import BattleLog from './components/BattleLog';
import VoiceControls from './components/VoiceControls';
import EndgameModal from './components/EndgameModal';
import BitacoraPanel from './components/BitacoraPanel';
import MusicPlayer from './components/MusicPlayer';
import { use_voice_control } from './hooks/use_voice_control';
import { use_battle_game } from './hooks/use_battle_game';
import { use_music } from './hooks/use_music';
import { create_empty_board } from './engine/board';
import { create_fixed_player_fleet, fleet_specs } from './engine/fleet';
import type { board } from './engine/types';
import { level_labels, type country_info } from './services/countries';
import { parse_voice_command } from './services/voice_command_parser';
import { is_memory_enabled, is_test_mode } from './services/test_mode';
import { cargar_memoria, guardar_partida, type origen_memoria } from './services/memory_store';
import { construir_partida, crear_memoria_vacia, registrar_partida, type memoria as tipo_memoria } from './engine/memory';
import { cancel_speech, set_voice_replies_enabled, speak_es } from './services/radio_speech';
import { play_ui_click, set_sound_enabled } from './services/sound_engine';

type screen = 'map' | 'placement' | 'battle';

function initial_fleet(): board {
  return is_test_mode() ? create_fixed_player_fleet() : create_empty_board();
}

export default function App() {
  const [screen, set_screen] = useState<screen>('map');
  const [selected, set_selected] = useState<country_info | null>(null);
  const [player_fleet, set_player_fleet] = useState<board>(initial_fleet);
  const [lang, set_lang] = useState('es-ES');
  const [feedback, set_feedback] = useState('');
  const [tts_enabled, set_tts_enabled] = useState(true);
  const [sound_enabled, set_sound_on] = useState(true);
  const [memoria, set_memoria] = useState<tipo_memoria | null>(null);
  const [memoria_origen, set_memoria_origen] = useState<origen_memoria | null>(null);
  const [memoria_estado, set_memoria_estado] = useState('');
  const [bitacora_abierta, set_bitacora_abierta] = useState(false);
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
    if (!game || game.phase === 'battle' || !memoria_activa) return;
    if (partida_guardada_ref.current === game.started_at) return;
    partida_guardada_ref.current = game.started_at;
    const partida = construir_partida(game, Date.now());
    set_memoria((previa) => registrar_partida(previa ?? crear_memoria_vacia(), partida));
    void guardar_partida(partida).then((origen) => {
      set_memoria_origen(origen);
      set_memoria_estado(origen === 'archivo' ? 'Partida registrada en memoria.json' : 'Partida registrada en el navegador');
    });
  }, [game, memoria_activa]);

  const select_country = (country: country_info) => {
    play_ui_click();
    set_selected(country);
  };

  const go_to_placement = () => {
    if (!selected) return;
    play_ui_click();
    set_player_fleet(initial_fleet());
    set_screen('placement');
  };

  const begin_battle = () => {
    if (!selected || player_fleet.ships.length !== fleet_specs.length) return;
    set_memoria_estado('');
    battle.start_game({ country_name: selected.name_es, difficulty: selected.level, player_board: player_fleet, memoria: memoria_activa ? memoria : null });
    set_screen('battle');
  };

  const back_to_map = () => {
    battle.reset();
    set_selected(null);
    set_player_fleet(initial_fleet());
    set_screen('map');
  };

  const rematch = () => {
    battle.reset();
    set_player_fleet(initial_fleet());
    set_screen('placement');
  };

  /** Punto único de entrada para órdenes de voz y órdenes escritas. */
  const handle_command = (text: string) => {
    const command = parse_voice_command(text);
    const in_battle = screen === 'battle' && game !== null;
    const note = (message: string) => set_feedback(`«${text}» → ${message}`);

    switch (command.type) {
      case 'fire': {
        note(`Fuego en ${command.label}`);
        if (!in_battle) {
          speak_es('Aún no hay batalla en curso, General.');
          return;
        }
        battle.log_message('voice', `Orden recibida: «${text}» → Fuego en ${command.label}`);
        battle.fire(command.coord);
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

  const voice = use_voice_control({ lang, on_transcript: handle_command });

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

  return (
    <div className="mx-auto flex min-h-screen max-w-7xl flex-col gap-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-radar-600 pb-3">
        <div>
          <h1 className="text-xl font-bold uppercase tracking-[0.3em] text-radar-400">Batalla Naval · Centro de mando</h1>
          <p className="text-xs text-radar-400/70">General, la flota espera sus órdenes.</p>
        </div>
        <div className="flex items-center gap-3 text-xs uppercase tracking-wider">
          <span data-testid="phase-indicator" data-screen={screen} className="rounded border border-radar-600 px-2 py-1">
            Fase: {screen === 'map' ? '1 · Objetivo' : screen === 'placement' ? '2 · Despliegue' : '3 · Combate'}
          </span>
          <button type="button" data-testid="bitacora-button" className="btn px-2 py-1 text-xs" onClick={() => set_bitacora_abierta(true)}>
            Bitácora{memoria_activa && memoria ? ` (${memoria.aprendizaje.partidas_totales})` : ''}
          </button>
          <span data-testid="control-mode" className="rounded border border-radar-600 px-2 py-1">
            Control: {voice.listening ? 'Clic + Voz' : 'Clic'}
          </span>
        </div>
      </header>

      <VoiceControls
        voice={voice}
        lang={lang}
        on_lang_change={set_lang}
        on_text_command={handle_command}
        feedback={feedback}
        tts_enabled={tts_enabled}
        on_toggle_tts={toggle_tts}
        sound_enabled={sound_enabled}
        on_toggle_sound={toggle_sound}
      />

      {screen === 'map' && (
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
            <div
              data-testid="turn-indicator"
              data-turn={game.turn}
              data-phase={game.phase}
              className={`panel px-3 py-2 text-center text-sm uppercase tracking-widest ${game.turn === 'player' ? 'text-radar-400' : 'animate-blink text-alert-400'}`}
            >
              {game.phase !== 'battle' ? 'Combate finalizado' : game.turn === 'player' ? 'Su turno, General' : 'El enemigo maniobra…'}
            </div>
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
          memoria_estado={memoria_activa ? memoria_estado || 'Guardando en la memoria…' : 'Memoria desactivada (modo de prueba)'}
        />
      )}

      {bitacora_abierta && (
        <BitacoraPanel memoria={memoria} origen={memoria_origen} habilitada={memoria_activa} on_close={() => set_bitacora_abierta(false)} />
      )}
    </div>
  );
}
