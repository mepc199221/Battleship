import { useCallback, useEffect, useState } from 'react';
import { get_inventario } from '../artefactos/artefactos_api';
import { nombre_item, sala } from '../artefactos/textos';
import { cargas_desvio, id_desvio } from '../../engine/artefactos/desvio';

export interface loadout_picker_props {
  /** Artículo elegido (`null` = sin artículo). */
  value: string | null;
  on_change: (item: string | null) => void;
  /** Cambia cuando una acción falla (p. ej. `not_owned`): se vuelve a consultar el inventario. */
  refresh_key?: string | null;
  disabled?: boolean;
}

type estado = { tipo: 'cargando' } | { tipo: 'error' } | { tipo: 'listo'; existencias: number };

/** «Mi equipo» de una sala «artefactos»: Sin artículo o Desvío (si lo posee). El servidor valida en `ready`. */
export default function LoadoutPicker({ value, on_change, refresh_key = null, disabled = false }: loadout_picker_props) {
  const [estado, set_estado] = useState<estado>({ tipo: 'cargando' });

  const cargar = useCallback(async () => {
    set_estado({ tipo: 'cargando' });
    try {
      const inv = await get_inventario();
      const existencias = inv.items.find((i) => i.item_id === id_desvio)?.qty ?? 0;
      set_estado({ tipo: 'listo', existencias });
      if (existencias < 1) on_change(null);
    } catch {
      set_estado({ tipo: 'error' });
      on_change(null);
    }
    // `on_change` se lee solo al cargar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar, refresh_key]);

  const tiene = estado.tipo === 'listo' && estado.existencias > 0;
  const base = 'flex min-h-11 w-full cursor-pointer items-start gap-2 rounded border p-2 text-left text-sm';

  return (
    <section data-testid="room-equipo" aria-labelledby="room-equipo-titulo" className="panel min-w-0 space-y-2 p-3 text-sm">
      <h3 id="room-equipo-titulo" className="font-bold uppercase tracking-[0.15em] text-radar-300">
        {sala.equipo.titulo}
      </h3>
      <p className="text-xs text-radar-400">{sala.equipo.ayuda}</p>
      {estado.tipo === 'cargando' && (
        <p data-testid="room-equipo-cargando" role="status" className="text-radar-400">
          {sala.equipo.cargando}
        </p>
      )}
      {estado.tipo === 'error' && (
        <div data-testid="room-equipo-error" role="alert" className="space-y-1 text-amber-400">
          <p>{sala.equipo.error}</p>
          <button type="button" data-testid="room-equipo-reintentar" className="btn min-h-11" onClick={() => void cargar()}>
            {sala.equipo.reintentar}
          </button>
        </div>
      )}
      <fieldset disabled={disabled} className="min-w-0 space-y-2">
        <legend className="sr-only">{sala.equipo.titulo}</legend>
        <label className={`${base} ${value === null ? 'border-amber-400 text-radar-200' : 'border-radar-600 text-radar-300'}`}>
          <input type="radio" name="room-equipo" data-testid="room-equipo-ninguno" className="mt-1 h-5 w-5 shrink-0" checked={value === null} onChange={() => on_change(null)} />
          <span>
            <b className="block">{sala.equipo.ninguno}</b>
            <span className="block text-xs text-radar-400">{sala.equipo.ninguno_ayuda}</span>
          </span>
        </label>
        <label className={`${base} ${value === id_desvio ? 'border-amber-400 text-radar-200' : 'border-radar-600 text-radar-300'} ${tiene ? '' : 'cursor-not-allowed opacity-60'}`}>
          <input
            type="radio"
            name="room-equipo"
            data-testid="room-equipo-desvio"
            className="mt-1 h-5 w-5 shrink-0"
            checked={value === id_desvio}
            disabled={!tiene}
            onChange={() => on_change(id_desvio)}
          />
          <span className="min-w-0">
            <b className="block">
              {nombre_item(id_desvio)} · {sala.equipo.desvio_cargas(cargas_desvio)}
            </b>
            <span className="block text-xs text-radar-400" data-testid="room-equipo-desvio-estado">
              {estado.tipo === 'listo' ? (tiene ? sala.equipo.existencias(estado.existencias) : sala.equipo.sin_existencias) : '—'}
            </span>
          </span>
        </label>
      </fieldset>
      <p data-testid="room-equipo-resumen" role="status" className="text-xs text-radar-300">
        {value ? sala.equipo.elegido(nombre_item(value)) : sala.equipo.sin_elegir}
      </p>
    </section>
  );
}
