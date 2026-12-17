import { level_descriptions, level_labels, type country_info } from '../services/countries';
import { fleet_specs, total_fleet_cells } from '../engine/fleet';
import { GeneralCard } from './GeneralAvatar';

interface target_briefing_props {
  country: country_info | null;
  on_deploy: () => void;
  on_clear: () => void;
}

export default function TargetBriefing({ country, on_deploy, on_clear }: target_briefing_props) {
  if (!country) {
    return (
      <aside data-testid="target-empty" className="panel p-4 text-sm text-radar-400">
        <p className="uppercase tracking-widest">Sin objetivo fijado</p>
        <p className="mt-2 text-radar-300/80">
          Haga clic en un país del mapa o diga por radio: <em>«Atacar Japón»</em>, <em>«Seleccionar Brasil»</em>.
        </p>
      </aside>
    );
  }

  return (
    <aside data-testid="target-panel" className="panel text-sm">
      <div className="panel-title">Resumen táctico</div>
      <div className="space-y-3 p-4">
        <GeneralCard testid="briefing-general" seed={country.name_en} level={country.level} title={`General de ${country.name_es}`} subtitle="Comandante enemigo" size={80} />
        <div>
          <div className="text-xs uppercase text-radar-400">Objetivo enemigo</div>
          <div data-testid="target-country-name" className="text-2xl font-bold uppercase text-alert-400">
            {country.name_es}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
          <dt className="text-radar-400">Nivel de flota</dt>
          <dd data-testid="target-level">
            {country.level} — {level_labels[country.level]}
          </dd>
          <dt className="text-radar-400">Buques</dt>
          <dd>
            {fleet_specs.length} ({total_fleet_cells} casillas)
          </dd>
          <dt className="text-radar-400">Doctrina IA</dt>
          <dd className="col-span-2 text-radar-300/80">{level_descriptions[country.level]}</dd>
        </dl>
        <div className="flex gap-2">
          <button type="button" data-testid="deploy-fleet-button" className="btn flex-1" onClick={on_deploy}>
            Desplegar flota
          </button>
          <button type="button" data-testid="clear-target-button" className="btn btn-danger" onClick={on_clear}>
            Cancelar
          </button>
        </div>
      </div>
    </aside>
  );
}
