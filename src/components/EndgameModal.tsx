interface endgame_modal_props {
  result: 'victory' | 'defeat';
  country_name: string;
  shots_fired: number;
  on_back_to_map: () => void;
  on_rematch: () => void;
  memoria_estado?: string;
  /** Recompensa de ráfagas para la siguiente partida. */
  recompensa?: string;
}

export default function EndgameModal({ result, country_name, shots_fired, on_back_to_map, on_rematch, memoria_estado, recompensa }: endgame_modal_props) {
  const victory = result === 'victory';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="endgame-title"
        data-testid={victory ? 'victory-modal' : 'defeat-modal'}
        className={`panel w-full max-w-md p-6 text-center ${victory ? 'border-radar-400' : 'border-alert-500'}`}
      >
        <h2 id="endgame-title" className={`text-3xl font-bold uppercase tracking-widest ${victory ? 'text-radar-400' : 'text-alert-400'}`}>
          {victory ? '¡Victoria!' : 'Derrota'}
        </h2>
        <p className="mt-3 text-sm text-radar-300">
          {victory
            ? `La flota de ${country_name} ha sido destruida, General.`
            : `La flota de ${country_name} ha hundido todos nuestros buques.`}
        </p>
        <p className="mt-1 text-xs text-radar-400">
          Misiles lanzados: <b data-testid="endgame-shots">{shots_fired}</b>
        </p>
        {recompensa && (
          <p data-testid="endgame-reward" className="mt-2 text-sm font-bold text-amber-400">
            {recompensa}
          </p>
        )}
        {memoria_estado && (
          <p data-testid="memoria-status" className="mt-1 text-xs text-amber-400">
            {memoria_estado}
          </p>
        )}
        <div className="mt-5 flex justify-center gap-3">
          <button type="button" data-testid="back-to-map-button" className="btn" onClick={on_back_to_map}>
            Volver al mapa mundial
          </button>
          <button type="button" data-testid="rematch-button" className="btn" onClick={on_rematch}>
            Revancha
          </button>
        </div>
      </div>
    </div>
  );
}
