/**
 * Banco de pruebas SOLO para desarrollo y E2E: monta la pestaña «Artefactos» (y «Mi equipo») con la API simulada, sin
 * backend ni Supabase. Abrir `/src/online/artefactos/harness.html?saldo=500&view=page|equipo`.
 * Controles en `window.__harness`: `api` (el simulado), `offline`, `perder_respuesta()`, `latencia`.
 */
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../index.css';
import { set_transport, type http_method, type http_transport } from '../http';
import ArtefactosPage from './ArtefactosPage';
import EquipoSelector from './EquipoSelector';
import { crear_mock_artefactos_api } from './mock_artefactos_api';
import { crear_mock_recargas_api } from './mock_recargas_api';
import { config_sondeo, leer_retorno_recarga } from './recargas_api';
import type { linea_equipo_api } from './types';

const params = new URLSearchParams(location.search);
const api = crear_mock_artefactos_api({ saldo_inicial: Number(params.get('saldo') ?? 0), latency_ms: Number(params.get('latencia') ?? 0) });
// `inv=radio:2,reparacion:1` precarga el inventario; `falla=500|401` hace fallar la primera petición (estado de error).
for (const par of (params.get('inv') ?? '').split(',').filter(Boolean)) {
  const [id, n] = par.split(':');
  api.state.inventory.set(id, Number(n));
}
const falla = params.get('falla');
if (falla) api.fail_next(falla === '401' ? 'unauthenticated' : 'internal_error', Number(falla));
// Recargas: apagadas por defecto (las pruebas de la tienda no cambian). `recargas=on` las enciende; `ves=on` añade bolívares;
// `vigencia_s=2` acorta la cotización; `recarga=<ref>&estado_recarga=pendiente` simula el retorno del checkout; `sondeo_ms=300` acelera el sondeo.
const recargas = crear_mock_recargas_api({
  disponible: params.get('recargas') === 'on',
  ves: params.get('ves') === 'on',
  vigencia_ms: Number(params.get('vigencia_s') ?? 900) * 1000,
  latency_ms: Number(params.get('latencia') ?? 0),
  on_acreditar: (n) => (api.state.balance += n),
});
if (params.get('falla_recargas')) recargas.fail_next('internal_error', Number(params.get('falla_recargas')));
if (params.get('sondeo_ms')) config_sondeo.usd_ms = config_sondeo.ves_ms = Number(params.get('sondeo_ms'));
const ref_retorno = leer_retorno_recarga(location.search);
if (ref_retorno && params.get('estado_recarga')) recargas.sembrar(ref_retorno, params.get('estado_recarga') as never, (params.get('metodo_recarga') as never) ?? 'stripe');
const control = { offline: false, perder: false };

const transporte: http_transport = {
  async request<T>(method: http_method, path: string, body?: unknown): Promise<T> {
    if (control.offline) throw new TypeError('Failed to fetch');
    const r = path.startsWith('/api/artefactos/recarga_') ? await recargas.request<T>(method, path, body) : await api.request<T>(method, path, body);
    if (control.perder && method === 'POST') {
      control.perder = false;
      throw new TypeError('Failed to fetch'); // la petición llegó al servidor pero la respuesta se perdió
    }
    return r;
  },
};
set_transport(transporte);

function Harness() {
  const [equipo, set_equipo] = useState<linea_equipo_api[]>([]);
  const [salio, set_salio] = useState(false);
  const view = params.get('view') ?? 'page';
  Object.assign(window, {
    __harness: {
      api,
      recargas,
      set_offline: (v: boolean) => (control.offline = v),
      perder_respuesta: () => (control.perder = true),
      equipo: () => equipo,
    },
  });
  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl p-2">
      {view === 'equipo' ? (
        <EquipoSelector value={equipo} on_change={set_equipo} />
      ) : salio ? (
        <p data-testid="harness-salio">Volvió al menú</p>
      ) : (
        <ArtefactosPage on_back={() => set_salio(true)} recarga_ref={ref_retorno} />
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Harness />);
