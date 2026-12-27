export type game_mode = 'cpu' | 'versus' | 'online' | 'historia';

interface mode_menu_props {
  mode: game_mode;
  on_change: (mode: game_mode) => void;
  /** Muestra la opción «Online» (solo con el interruptor online activo). */
  online_enabled?: boolean;
}

/** Menú de modo de juego: contra la computadora o versus local de 2 a 4 jugadores. */
export default function ModeMenu({ mode, on_change, online_enabled = false }: mode_menu_props) {
  const options: { value: game_mode; title: string; detail: string }[] = [
    { value: 'cpu', title: '🤖 Contra la computadora', detail: 'Elija un país enemigo en el mapa' },
    { value: 'versus', title: '⚔ Versus · 2 a 4 jugadores', detail: 'En el mismo equipo, por turnos' },
    { value: 'historia', title: '🧭 Modo historia', detail: 'Conquista los mares, país por país' },
    ...(online_enabled ? [{ value: 'online' as const, title: '🌐 Online', detail: 'Amigos, salas, chat y ranking' }] : []),
  ];
  return (
    <section data-testid="mode-menu" aria-label="Modo de juego" className="panel p-3">
      <div className="mb-2 text-xs uppercase tracking-[0.25em] text-radar-400">Modo de juego</div>
      <div role="group" className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            data-testid={`mode-${option.value}`}
            aria-pressed={mode === option.value}
            onClick={() => on_change(option.value)}
            className={`rounded border px-3 py-2 text-left transition ${mode === option.value ? 'border-amber-400 bg-amber-400/10 text-amber-400' : 'border-radar-600 hover:bg-radar-700/50'}`}
          >
            <div className="font-bold">{option.title}</div>
            <div className="text-xs text-radar-400">{option.detail}</div>
          </button>
        ))}
      </div>
    </section>
  );
}
