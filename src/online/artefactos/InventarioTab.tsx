import { useState } from 'react';
import { equipar, mensaje_error } from './artefactos_api';
import { glifo } from './ItemCard';
import { useIdiomaOpcional } from '../../i18n/contexto';
import { nombre_item, ranuras_nombre, rarezas, t } from './textos';
import type { equipamiento, item_tienda, ranura } from './types';
import { ranuras } from '../../engine/artefactos/catalogo';

export interface inventario_tab_props {
  catalogo: item_tienda[];
  equipment: equipamiento;
  on_equipment: (e: equipamiento) => void;
  on_announce: (msg: string) => void;
  on_stale: () => void;
}

/** Inventario: lo que posees y equipar/desequipar cosméticos por ranura. */
export default function InventarioTab({ catalogo, equipment, on_equipment, on_announce, on_stale }: inventario_tab_props) {
  const idioma = useIdiomaOpcional();
  const [ocupado, set_ocupado] = useState<string | null>(null);
  const [error, set_error] = useState<string | null>(null);
  const poseidos = catalogo.filter((i) => i.owned > 0);

  async function alternar(item: item_tienda) {
    set_ocupado(item.id);
    set_error(null);
    try {
      const puesto = ranuras.some((s) => equipment[s] === item.id);
      let actual = equipment;
      if (puesto) {
        for (const s of item.slots) actual = (await equipar(s, null)).equipment;
        on_announce(t.inventario.quitado_ok(nombre_item(item.id, idioma)));
      } else {
        actual = (await equipar(item.slots[0] as ranura, item.id)).equipment;
        on_announce(t.inventario.equipado_ok(nombre_item(item.id, idioma)));
      }
      on_equipment(actual);
    } catch (e) {
      set_error(mensaje_error(e));
      on_stale();
    } finally {
      set_ocupado(null);
    }
  }

  return (
    <div data-testid="inventario" className="space-y-3">
      <section aria-labelledby="equipamiento-titulo" className="panel p-3">
        <h3 id="equipamiento-titulo" className="mb-2 text-sm uppercase tracking-[0.2em] text-radar-400">
          {t.inventario.equipamiento}
        </h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {ranuras.map((s) => (
            <div key={s} className="contents" data-testid={`slot-${s}`} data-item={equipment[s] ?? ''}>
              <dt className="text-radar-400">{ranuras_nombre[s]}</dt>
              <dd>{equipment[s] ? nombre_item(equipment[s] as string, idioma) : t.inventario.vacia}</dd>
            </div>
          ))}
        </dl>
      </section>
      {error && (
        <p data-testid="inventario-error" role="alert" className="panel border-alert-500 p-2 text-sm text-alert-400">
          {error}
        </p>
      )}
      {poseidos.length === 0 ? (
        <p data-testid="inventario-vacio" className="panel p-4 text-center text-sm text-radar-300">
          {t.inventario.vacio}
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {poseidos.map((i) => {
            const puesto = ranuras.some((s) => equipment[s] === i.id);
            const nombre = nombre_item(i.id, idioma);
            return (
              <li key={i.id} data-testid="inv-item" data-item={i.id} data-equipped={puesto ? 'true' : 'false'} className="panel flex min-w-0 items-center gap-3 p-3">
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded border border-radar-600 text-xl">
                  {glifo(i)}
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <b className="block break-words text-radar-200">{nombre}</b>
                  <span className="text-xs text-radar-400">
                    <span aria-hidden>{rarezas[i.rarity].icono} </span>
                    {rarezas[i.rarity].nombre}
                    {i.kind !== 'cosmetico' ? ` · ${t.inventario.cantidad(i.owned)}` : ''}
                    {puesto ? ` · ${t.tienda.equipado}` : ''}
                  </span>
                </div>
                {i.kind === 'cosmetico' && (
                  <button
                    type="button"
                    data-testid="inv-equipar"
                    className="btn min-h-11 shrink-0"
                    disabled={ocupado !== null}
                    aria-pressed={puesto}
                    aria-label={puesto ? t.inventario.etiqueta_quitar(nombre) : t.inventario.etiqueta_equipar(nombre)}
                    onClick={() => void alternar(i)}
                  >
                    {puesto ? t.inventario.quitar : t.inventario.equipar}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {poseidos.some((i) => i.kind !== 'cosmetico') && <p className="text-xs text-radar-400">{t.inventario.ayuda_consumibles}</p>}
    </div>
  );
}
