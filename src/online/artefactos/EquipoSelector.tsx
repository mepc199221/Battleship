import { useCallback, useEffect, useState } from 'react';
import { get_inventario } from './artefactos_api';
import { items, t } from './textos';
import type { linea_equipo_api } from './types';
import { equipables_historia, max_equipo_por_id, max_equipo_total } from '../../engine/artefactos/equipo';

export interface equipo_selector_props {
  /** Selección actual (id → unidades). */
  value: linea_equipo_api[];
  on_change: (equipo: linea_equipo_api[]) => void;
}

type estado = { tipo: 'cargando' } | { tipo: 'error' } | { tipo: 'listo'; existencias: Record<string, number> };

/** «Mi equipo»: consumibles a llevar a una ruta de historia, siempre con «Sin artículos» y dentro de los límites del contrato. */
export default function EquipoSelector({ value, on_change }: equipo_selector_props) {
  const [estado, set_estado] = useState<estado>({ tipo: 'cargando' });

  const cargar = useCallback(async () => {
    set_estado({ tipo: 'cargando' });
    try {
      const inv = await get_inventario();
      const existencias = Object.fromEntries(inv.items.map((i) => [i.item_id, i.qty]));
      set_estado({ tipo: 'listo', existencias });
      // Recorta lo elegido a lo que realmente hay.
      const ajustado = value
        .map((l) => ({ item_id: l.item_id, qty: Math.min(l.qty, existencias[l.item_id] ?? 0, max_equipo_por_id) }))
        .filter((l) => l.qty > 0);
      if (JSON.stringify(ajustado) !== JSON.stringify(value)) on_change(ajustado as linea_equipo_api[]);
    } catch {
      set_estado({ tipo: 'error' });
      if (value.length) on_change([]);
    }
    // `value` y `on_change` se leen solo al cargar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const cantidad = (id: string) => value.find((l) => l.item_id === id)?.qty ?? 0;
  const total = value.reduce((s, l) => s + l.qty, 0);
  const poner = (id: string, qty: number) => {
    const resto = value.filter((l) => l.item_id !== id);
    on_change((qty > 0 ? [...resto, { item_id: id as linea_equipo_api['item_id'], qty }] : resto).sort((a, b) => a.item_id.localeCompare(b.item_id)));
  };

  return (
    <section data-testid="mi-equipo" aria-labelledby="mi-equipo-titulo" className="space-y-2 rounded border border-radar-600 p-2 text-sm">
      <h3 id="mi-equipo-titulo" className="font-bold uppercase tracking-[0.15em] text-radar-300">
        {t.equipo.titulo}
      </h3>
      {estado.tipo === 'cargando' && (
        <p data-testid="mi-equipo-cargando" role="status" className="text-radar-400">
          {t.equipo.cargando}
        </p>
      )}
      {estado.tipo === 'error' && (
        <div data-testid="mi-equipo-error" role="alert" className="space-y-1 text-amber-400">
          <p>{t.equipo.error}</p>
          <button type="button" data-testid="mi-equipo-reintentar" className="btn min-h-11" onClick={() => void cargar()}>
            {t.equipo.reintentar}
          </button>
        </div>
      )}
      {estado.tipo === 'listo' && (
        <>
          {equipables_historia.every((id) => (estado.existencias[id] ?? 0) === 0) ? (
            <p data-testid="mi-equipo-vacio" className="text-radar-400">
              {t.equipo.sin_existencias}
            </p>
          ) : (
            <ul className="space-y-1">
              {equipables_historia.map((id) => {
                const hay = estado.existencias[id] ?? 0;
                const q = cantidad(id);
                const tope = Math.min(hay, max_equipo_por_id, max_equipo_total - (total - q));
                const nombre = items[id]?.nombre ?? id;
                return (
                  <li key={id} data-testid="mi-equipo-linea" data-item={id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0">
                      <b className="block text-radar-200">{nombre}</b>
                      <span className="text-xs text-radar-400">{t.equipo.en_inventario(hay)}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <button type="button" data-testid="equipo-menos" className="btn min-h-11 min-w-11" aria-label={t.equipo.menos(nombre)} disabled={q <= 0} onClick={() => poner(id, q - 1)}>
                        −
                      </button>
                      <output data-testid="equipo-qty" aria-label={`${nombre}: ${q}`} className="min-w-6 text-center tabular-nums">
                        {q}
                      </output>
                      <button type="button" data-testid="equipo-mas" className="btn min-h-11 min-w-11" aria-label={t.equipo.mas(nombre)} disabled={q >= tope} onClick={() => poner(id, q + 1)}>
                        +
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <p data-testid="mi-equipo-resumen" role="status" className="text-xs text-radar-300">
            {t.equipo.seleccion(total)} {t.equipo.limite}
          </p>
          <button type="button" data-testid="equipo-ninguno" className="btn min-h-11 w-full" aria-pressed={total === 0} onClick={() => on_change([])}>
            {t.equipo.sin_articulos}
          </button>
        </>
      )}
    </section>
  );
}
