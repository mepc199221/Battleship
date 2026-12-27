import type { ruta } from '../../engine/historia';

export interface instantanea_hud {
  t_ms: number;
  casco: number;
  puntos: number;
  precision: number;
  estrellas: number;
  jefe: { vida: number; max: number } | null;
}

const estrellas_txt = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);

/** Timeline de la ruta (con marcas de oleadas y jefe), casco, puntos, precisión y estrellas esperadas. */
export default function HudHistoria({ datos, ruta, pais }: { datos: instantanea_hud; ruta: ruta; pais: string }) {
  const progreso = Math.min(1, datos.t_ms / ruta.duracion_ms);
  return (
    <div data-testid="historia-hud" className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between gap-2 text-xs uppercase tracking-widest text-radar-400">
        <span className="truncate">Ruta · {pais}</span>
        <span data-testid="historia-tiempo" className="tabular-nums">
          {Math.floor(datos.t_ms / 1000)} / {ruta.duracion_ms / 1000} s
        </span>
      </div>
      <div
        data-testid="historia-timeline"
        role="progressbar"
        aria-label="Progreso de la ruta"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progreso * 100)}
        className="relative h-4 rounded border border-radar-600 bg-radar-950"
      >
        <div className="absolute inset-y-0 left-0 rounded-l bg-radar-500/60" style={{ width: `${progreso * 100}%` }} />
        {ruta.oleadas_ms.map((t, i) => (
          <span key={t} data-testid="historia-marca-oleada" title={`Oleada ${i + 1}`} className="absolute inset-y-0 w-1 -translate-x-1/2 bg-amber-300" style={{ left: `${(t / ruta.duracion_ms) * 100}%` }} />
        ))}
        <span data-testid="historia-marca-jefe" title="Jefe" className="absolute -top-1 bottom-[-4px] w-1.5 -translate-x-1/2 rounded bg-red-500 ring-1 ring-red-200" style={{ left: `${(ruta.jefe_ms / ruta.duracion_ms) * 100}%` }} />
        <span aria-hidden className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-radar-300" style={{ left: `${progreso * 100}%` }} />
      </div>
      <div data-testid="historia-leyenda" className="flex items-center gap-4 text-[0.7rem] text-radar-300">
        <span className="flex items-center gap-1">
          <span aria-hidden className="inline-block h-3 w-1 bg-amber-300" /> Oleada
        </span>
        <span className="flex items-center gap-1">
          <span aria-hidden className="inline-block h-3 w-1.5 rounded bg-red-500 ring-1 ring-red-200" /> Jefe
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span data-testid="historia-casco" role="img" aria-label={`Casco ${datos.casco} de 5`} className="text-lg tracking-widest">
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className={i < datos.casco ? 'text-red-500' : 'text-slate-300/80'}>
              {i < datos.casco ? '♥' : '♡'}
            </span>
          ))}
        </span>
        <span>
          Puntos <b data-testid="historia-puntos" className="tabular-nums text-amber-400">{datos.puntos}</b>
        </span>
        <span>
          Precisión <b data-testid="historia-precision" className="tabular-nums">{Math.round(datos.precision * 100)}%</b>
        </span>
        <span data-testid="historia-estrellas" role="img" aria-label={`Estrellas esperadas: ${datos.estrellas} de 3`} className="text-amber-400">
          {estrellas_txt(datos.estrellas)}
        </span>
      </div>
      {datos.jefe && (
        <div data-testid="historia-jefe-vida" className="text-xs text-red-400">
          Jefe: {datos.jefe.vida} / {datos.jefe.max}
        </div>
      )}
    </div>
  );
}
