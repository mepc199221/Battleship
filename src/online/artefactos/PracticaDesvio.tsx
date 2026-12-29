import { useEffect, useState } from 'react';
import { cargas_desvio, id_desvio } from '../../engine/artefactos/desvio';
import { hay_sesion } from '../historia/api';
import { get_inventario } from './artefactos_api';
import { nombre_item, sala } from './textos';

export interface practica_desvio_props {
  value: boolean;
  on_change: (usar: boolean) => void;
}

/**
 * Práctica contra la computadora con Desvío. Solo se ofrece con sesión y si el artículo está en el inventario;
 * sin cuenta (o sin red) no renderiza nada y el juego local sigue igual. No escribe nada en el servidor.
 */
export default function PracticaDesvio({ value, on_change }: practica_desvio_props) {
  const [tiene, set_tiene] = useState(false);

  useEffect(() => {
    if (!hay_sesion()) return;
    let vivo = true;
    get_inventario()
      .then((inv) => vivo && set_tiene((inv.items.find((i) => i.item_id === id_desvio)?.qty ?? 0) > 0))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    if (!tiene && value) on_change(false);
  }, [tiene, value, on_change]);

  if (!tiene) return null;
  return (
    <section data-testid="practica-desvio" aria-labelledby="practica-desvio-titulo" className="panel space-y-1 p-3 text-sm">
      <h3 id="practica-desvio-titulo" className="font-bold uppercase tracking-[0.15em] text-radar-300">
        {sala.practica.titulo}
      </h3>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-radar-200">
        <input data-testid="practica-desvio-usar" type="checkbox" className="h-5 w-5" checked={value} onChange={(e) => on_change(e.target.checked)} />
        <span>
          {sala.practica.usar_desvio} <span className="text-xs text-radar-400">({nombre_item(id_desvio)}, {cargas_desvio})</span>
        </span>
      </label>
      <p data-testid="practica-desvio-aviso" className="text-xs text-amber-300">
        {sala.practica.aviso}
      </p>
    </section>
  );
}
