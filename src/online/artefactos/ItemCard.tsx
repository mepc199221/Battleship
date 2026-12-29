import type { item_tienda } from './types';
import { useIdiomaOpcional } from '../../i18n/contexto';
import { categorias, rarezas, t, texto_item, texto_precio } from './textos';

/** Vista previa 2D del artículo (sin WebGL): el icono es decorativo y el texto lleva la información. */
export function glifo(item: Pick<item_tienda, 'id' | 'kind' | 'slots'>): string {
  if (item.id === 'reparacion') return '❤';
  if (item.id === 'radio') return '📻';
  if (item.id === 'escudo') return '🛡';
  if (item.id === 'poder_fuego') return '🔥';
  if (item.id === 'poder_hielo') return '❄';
  if (item.id === 'poder_rayo') return '⚡';
  if (item.id === 'poder_corrosion') return '☣';
  if (item.slots.length > 1) return '👻';
  if (item.slots[0] === 'estela') return '🌊';
  if (item.slots[0] === 'hundimiento') return '💥';
  return '🚢';
}

export interface item_card_props {
  item: item_tienda;
  balance: number | null;
  on_buy: (item: item_tienda) => void;
}

/** Tarjeta de la tienda. Estado en texto (no solo color): poseído, límite, faltan N Anclas. */
export default function ItemCard({ item, balance, on_buy }: item_card_props) {
  const idioma = useIdiomaOpcional();
  const { nombre, descripcion } = texto_item(item.id, idioma);
  const rareza = rarezas[item.rarity];
  const faltan = balance !== null && balance < item.price ? item.price - balance : 0;
  const estado = !item.available ? (item.permanent ? t.tienda.poseido : t.tienda.agotado) : null;
  return (
    <li
      data-testid="item-card"
      data-item={item.id}
      data-rarity={item.rarity}
      data-owned={item.owned}
      className="panel flex min-w-0 flex-col gap-2 p-3"
    >
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded border border-radar-600 text-2xl">
          {glifo(item)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 data-testid="item-name" className="break-words text-base font-bold text-radar-200">
            {nombre}
          </h3>
          <p className="text-xs text-radar-400">
            <span data-testid="item-rarity">
              <span aria-hidden>{rareza.icono} </span>
              {rareza.nombre}
            </span>
            {' · '}
            {categorias[item.kind]}
          </p>
        </div>
      </div>
      <p className="text-sm text-radar-300">{descripcion}</p>
      <p className="text-sm">
        <b data-testid="item-price" className="tabular-nums text-amber-400">
          {texto_precio(item.price)}
        </b>
      </p>
      <p data-testid="item-estado" className="min-h-5 text-xs text-radar-300">
        {estado ?? (faltan > 0 ? t.tienda.faltan(faltan) : '')}
        {!item.permanent && item.owned > 0 ? ` ${t.tienda.tienes(item.owned)}` : ''}
        {item.equipped ? ` · ${t.tienda.equipado}` : ''}
      </p>
      <button
        type="button"
        data-testid="item-buy"
        className="btn btn-primary mt-auto min-h-11 disabled:opacity-50"
        disabled={!item.available}
        aria-label={t.tienda.etiqueta_comprar(nombre, item.price, rareza.nombre)}
        onClick={() => on_buy(item)}
      >
        {estado ?? t.tienda.comprar}
      </button>
    </li>
  );
}
