import { useState } from 'react';
import { ComposableMap, Geographies, Geography, ZoomableGroup } from 'react-simple-maps';
import world_topology from 'world-atlas/countries-110m.json';
import { country_test_id, find_country_by_name_en, level_labels, type country_info } from '../services/countries';

interface world_map_props {
  selected_name: string | null;
  on_select: (country: country_info) => void;
  /** Título del panel (por defecto, el del modo clásico). */
  title?: string;
  /** Países ya conquistados en el modo historia (se pintan en dorado). */
  conquered_names?: Set<string>;
}

interface tooltip_state {
  country: country_info;
  x: number;
  y: number;
}

const level_fill: Record<number, string> = { 1: '#134e2f', 2: '#14532d', 3: '#166534' };

export default function WorldMap({ selected_name, on_select, title = 'Mapa táctico mundial — seleccione país enemigo', conquered_names }: world_map_props) {
  const [tooltip, set_tooltip] = useState<tooltip_state | null>(null);
  const [zoom, set_zoom] = useState(1);
  const [center, set_center] = useState<[number, number]>([0, 15]);

  const update_tooltip = (country: country_info, event: React.MouseEvent) => {
    const rect = event.currentTarget.closest('[data-testid="world-map"]')?.getBoundingClientRect();
    if (!rect) return;
    set_tooltip({ country, x: event.clientX - rect.left, y: event.clientY - rect.top });
  };

  return (
    <div data-testid="world-map" className="panel relative overflow-hidden" onMouseLeave={() => set_tooltip(null)}>
      <div className="panel-title flex items-center justify-between">
        <span>{title}</span>
        <span className="flex gap-1">
          <button type="button" className="btn px-2 py-0" aria-label="Acercar mapa" data-testid="map-zoom-in" onClick={() => set_zoom((z) => Math.min(8, z * 1.5))}>
            +
          </button>
          <button type="button" className="btn px-2 py-0" aria-label="Alejar mapa" data-testid="map-zoom-out" onClick={() => set_zoom((z) => Math.max(1, z / 1.5))}>
            −
          </button>
        </span>
      </div>

      <ComposableMap projection="geoEqualEarth" projectionConfig={{ scale: 175 }} width={980} height={520} style={{ width: '100%', height: 'auto' }}>
        <ZoomableGroup
          zoom={zoom}
          center={center}
          minZoom={1}
          maxZoom={8}
          onMoveEnd={({ coordinates, zoom: z }) => {
            set_center(coordinates);
            set_zoom(z);
          }}
        >
          <Geographies geography={world_topology}>
            {({ geographies }) =>
              geographies
                .filter((geo) => geo.properties.name !== 'Antarctica')
                .map((geo) => {
                  const name_en: string = geo.properties.name;
                  const country = find_country_by_name_en(name_en);
                  const is_selected = selected_name === name_en;
                  const conquered = conquered_names?.has(name_en) ?? false;
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      data-testid={country_test_id(name_en)}
                      data-selected={is_selected ? 'true' : 'false'}
                      data-conquered={conquered ? 'true' : 'false'}
                      aria-label={country ? `${country.name_es}, nivel ${level_labels[country.level]}${conquered ? ', conquistado' : ''}` : name_en}
                      role="button"
                      tabIndex={-1}
                      vectorEffect="non-scaling-stroke"
                      onClick={() => country && on_select(country)}
                      onMouseEnter={(event: React.MouseEvent) => country && update_tooltip(country, event)}
                      onMouseMove={(event: React.MouseEvent) => country && update_tooltip(country, event)}
                      onMouseLeave={() => set_tooltip(null)}
                      style={{
                        default: {
                          fill: is_selected ? '#dc2626' : conquered ? '#b45309' : level_fill[country?.level ?? 1],
                          stroke: is_selected ? '#fecaca' : '#22c55e',
                          strokeWidth: is_selected ? 1.6 : 0.5,
                          outline: 'none',
                          cursor: 'crosshair',
                        },
                        hover: { fill: is_selected ? '#ef4444' : '#16a34a', stroke: '#bbf7d0', strokeWidth: 1, outline: 'none', cursor: 'crosshair' },
                        pressed: { fill: '#ef4444', outline: 'none' },
                      }}
                    />
                  );
                })
            }
          </Geographies>
        </ZoomableGroup>
      </ComposableMap>

      {tooltip && (
        <div
          data-testid="map-tooltip"
          className="pointer-events-none absolute z-10 rounded border border-radar-500 bg-radar-950/95 px-2 py-1 text-xs text-radar-300 shadow-lg"
          style={{ left: Math.min(tooltip.x + 14, 760), top: tooltip.y + 14 }}
        >
          <div className="font-bold uppercase text-radar-400">{tooltip.country.name_es}</div>
          <div>
            Flota nivel {tooltip.country.level} — {level_labels[tooltip.country.level]}
          </div>
        </div>
      )}
    </div>
  );
}
