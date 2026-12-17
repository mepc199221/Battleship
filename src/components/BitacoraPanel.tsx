import { resumir_memoria, type memoria } from '../engine/memory';
import type { origen_memoria } from '../services/memory_store';

interface bitacora_panel_props {
  memoria: memoria | null;
  origen: origen_memoria | null;
  habilitada: boolean;
  on_close: () => void;
}

const pct = (v: number) => `${Math.round(v * 100)} %`;

const origen_texto: Record<origen_memoria, string> = {
  archivo: 'Memoria para futuros ataques',
  navegador: 'Memoria para futuros ataques (este navegador)',
  nueva: 'sin partidas todavía',
};

function MapaCalor({ id, titulo, matriz }: { id: string; titulo: string; matriz: number[][] }) {
  const maximo = Math.max(1, ...matriz.flat());
  return (
    <figure data-testid={id} className="min-w-0">
      <figcaption className="mb-1 text-xs text-radar-400">{titulo}</figcaption>
      <div className="grid aspect-square w-full max-w-[14rem] grid-cols-10 gap-px">
        {matriz.flat().map((veces, i) => (
          <span
            key={i}
            title={`${'ABCDEFGHIJ'[i % 10]}${Math.floor(i / 10) + 1}: ${veces}`}
            className="aspect-square border border-radar-600/40"
            style={{ backgroundColor: `rgba(251, 191, 36, ${veces / maximo})` }}
          />
        ))}
      </div>
    </figure>
  );
}

export default function BitacoraPanel({ memoria, origen, habilitada, on_close }: bitacora_panel_props) {
  const resumen = memoria ? resumir_memoria(memoria) : null;
  const ultimas = memoria ? [...memoria.partidas].reverse().slice(0, 10) : [];

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/70 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="bitacora-titulo" data-testid="bitacora-panel" className="panel mt-8 w-full max-w-3xl">
        <div className="panel-title flex items-center justify-between">
          <span id="bitacora-titulo">Bitácora de partidas · memoria de la IA</span>
          <button type="button" data-testid="bitacora-close" className="btn px-2 py-0" onClick={on_close}>
            Cerrar
          </button>
        </div>

        <div className="space-y-4 p-4 text-sm">
          {!habilitada && (
            <p data-testid="memoria-desactivada" className="text-amber-400">
              La memoria está desactivada en modo de prueba (<code>?test_mode=true</code>) para que las partidas sean deterministas. Añade <code>&amp;memoria=on</code> para activarla.
            </p>
          )}

          {habilitada && resumen && (
            <>
              <dl data-testid="memoria-stats" className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                <dt className="text-radar-400">Partidas</dt>
                <dd data-testid="memoria-total">{resumen.partidas_totales}</dd>
                <dt className="text-radar-400">Victorias del General</dt>
                <dd>
                  {resumen.victorias_jugador} ({pct(resumen.tasa_victoria_jugador)})
                </dd>
                <dt className="text-radar-400">Confianza de la IA</dt>
                <dd data-testid="memoria-confianza">{pct(resumen.confianza)}</dd>
                <dt className="text-radar-400">Precisión del General</dt>
                <dd>{pct(resumen.precision_jugador)}</dd>
                <dt className="text-radar-400">Precisión de la IA</dt>
                <dd>{pct(resumen.precision_enemigo)}</dd>
                <dt className="text-radar-400">Guardada en</dt>
                <dd data-testid="memoria-origen">{origen ? origen_texto[origen] : '—'}</dd>
              </dl>

              <p className="text-xs text-radar-400">
                La IA aprende dónde suele esconder tus barcos (para buscarlos antes) y dónde sueles disparar (para esconder los suyos lejos). Su confianza crece con cada partida hasta las 10.
              </p>

              {resumen.partidas_totales > 0 && memoria && (
                <div className="flex flex-wrap gap-4">
                  <MapaCalor id="heatmap-barcos" titulo="Dónde colocas tus barcos" matriz={memoria.aprendizaje.mapa_barcos_jugador} />
                  <MapaCalor id="heatmap-disparos" titulo="Dónde sueles disparar" matriz={memoria.aprendizaje.mapa_disparos_jugador} />
                </div>
              )}

              <div>
                <h3 className="mb-1 text-xs uppercase tracking-widest text-radar-400">Últimas partidas</h3>
                {ultimas.length === 0 ? (
                  <p data-testid="bitacora-vacia" className="text-radar-300/70">
                    Aún no hay partidas. Termina una batalla y quedará registrada aquí.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="text-radar-400">
                      <tr>
                        <th className="py-1">Fecha</th>
                        <th>País</th>
                        <th>Nivel</th>
                        <th>Resultado</th>
                        <th>Disparos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ultimas.map((p) => (
                        <tr key={p.id} data-testid="bitacora-row" data-resultado={p.resultado} className="border-t border-radar-600/40">
                          <td className="py-1">{p.fin.slice(0, 16).replace('T', ' ')}</td>
                          <td>{p.pais}</td>
                          <td>{p.nivel}</td>
                          <td className={p.resultado === 'victoria' ? 'text-radar-400' : 'text-alert-400'}>{p.resultado}</td>
                          <td>{p.turnos}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
