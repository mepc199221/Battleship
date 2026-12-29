import { bodega_max, type ruta } from '../../engine/historia';
import type { instantanea_poderes, poder_clave } from './poderes';

export interface instantanea_hud {
  t_ms: number;
  casco: number;
  puntos: number;
  precision: number;
  estrellas: number;
  jefe: { vida: number; max: number } | null;
  /** Radios guardados (0..2) y milisegundos de enfriamiento que faltan para poder usar otro. */
  bodega: number;
  enfria_ms: number;
  /** Reparaciones equipadas que quedan y milisegundos de enfriamiento. */
  reparaciones: number;
  enfria_rep_ms: number;
  /** Último aviso de la ruta (caja recogida o perdida, ráfaga); `null` si ya pasó. */
  mensaje: string | null;
  /** Escudo y poderes elementales (`null` si no se lleva ninguno). */
  poderes: instantanea_poderes | null;
  /** Mira de Rayo o Corrosión mientras se apunta (coordenadas normalizadas de la escena). */
  mira: { poder: Extract<poder_clave, 'rayo' | 'corrosion'>; id: number; x: number; y: number } | null;
}

const estrellas_txt = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);

/** Timeline de la ruta (con marcas de oleadas y jefe), casco, puntos, precisión y estrellas esperadas. */
export default function HudHistoria({ datos, ruta, pais, compacto = false, mostrar_bodega = false }: { datos: instantanea_hud; ruta: ruta; pais: string; compacto?: boolean; mostrar_bodega?: boolean }) {
  const progreso = Math.min(1, datos.t_ms / ruta.duracion_ms);
  const hay_cajas = ruta.cajas.length > 0 || mostrar_bodega;
  const tiempo = (
    <span data-testid="historia-tiempo" className="tabular-nums">
      {Math.floor(datos.t_ms / 1000)} / {ruta.duracion_ms / 1000} s
    </span>
  );
  return (
    <div data-testid="historia-hud" data-compacto={compacto ? 'true' : 'false'} className={`flex flex-col text-sm ${compacto ? 'gap-1' : 'gap-2'}`}>
      {!compacto && (
        <div className="flex items-center justify-between gap-2 text-xs uppercase tracking-widest text-radar-400">
          <span className="truncate">Ruta · {pais}</span>
          {tiempo}
        </div>
      )}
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
      {!compacto && (
      <div data-testid="historia-leyenda" className="flex items-center gap-4 text-[0.7rem] text-radar-300">
        <span className="flex items-center gap-1">
          <span aria-hidden className="inline-block h-3 w-1 bg-amber-300" /> Oleada
        </span>
        <span className="flex items-center gap-1">
          <span aria-hidden className="inline-block h-3 w-1.5 rounded bg-red-500 ring-1 ring-red-200" /> Jefe
        </span>
      </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span data-testid="historia-casco" role="img" aria-label={`Casco ${datos.casco} de 5`} className="text-lg tracking-widest">
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className={i < datos.casco ? 'text-red-500' : 'text-slate-300/80'}>
              {i < datos.casco ? '♥' : '♡'}
            </span>
          ))}
        </span>
        {hay_cajas && (
          <span
            data-testid="historia-bodega"
            data-radios={datos.bodega}
            role="img"
            aria-label={`Bodega de Radio: ${datos.bodega} de ${bodega_max}${datos.enfria_ms > 0 ? ', en enfriamiento' : ''}`}
            title="Radio: ráfaga de 4 misiles (tecla R). Se recoge cambiando al carril de su caja."
            className="flex items-center gap-1 text-xs text-radar-300"
          >
            <span aria-hidden>Radio</span>
            {Array.from({ length: bodega_max }, (_, i) => (
              <span key={i} aria-hidden className={`inline-flex h-6 w-6 items-center justify-center rounded border text-sm ${i < datos.bodega ? 'border-amber-300 bg-amber-600/70 text-white' : 'border-radar-600 text-radar-600'}`}>
                {i < datos.bodega ? '📻' : '·'}
              </span>
            ))}
          </span>
        )}
        {compacto && <span className="text-xs text-radar-400">{tiempo}</span>}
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
