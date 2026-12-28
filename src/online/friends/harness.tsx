/**
 * Banco de pruebas SOLO para desarrollo y E2E: monta las pantallas de amigos y ranking con la API y la presencia
 * simuladas, sin tocar App.tsx ni necesitar backend. Abrir `/src/online/friends/harness.html?view=friends`.
 * Vistas: friends | ranking | history | invite (`&code=`, `&signed_in=0`).
 */
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../index.css';
import { api_error, set_transport, type http_method, type http_transport } from '../http';
import { create_mock_ranking_api, MatchHistoryPage, RankingPage, sample_ranking, type ranking_global_response } from '../ranking';
import { create_mock_friends_api, create_mock_presence, FriendsPage, InvitePage, pending_invite } from './index';

const params = new URLSearchParams(location.search);
const friends_api = create_mock_friends_api();
// Variantes del ranking global: `&global=vacio` | `fuera` (mi puesto fuera del top 20) | `login` (401, sin sesión).
const global_mode = params.get('global');
const global_fuera: ranking_global_response = {
  entries: Array.from({ length: 20 }, (_, i) => ({ rank: i + 1, nickname: `jugador${i + 1}`, puntos_totales: 5000 - i * 100, estrellas_totales: 30 - i, conquistados: 12, is_me: false })),
  me: { rank: 57, puntos_totales: 320, estrellas_totales: 2, conquistados: 1 },
  total_jugadores: 120,
};
const ranking_api = create_mock_ranking_api({
  global: global_mode === 'vacio' ? { entries: [], me: null, total_jugadores: 0 } : global_mode === 'fuera' ? global_fuera : undefined,
  matches: params.get('matches') === '0' ? [] : undefined,
  rows: params.get('rows') === 'solo' ? sample_ranking.slice(0, 1) : undefined,
});
const presence = create_mock_presence('u_comandante');
const challenges: string[] = [];
const exports_done: Array<{ filename: string; markdown: string }> = [];

const router: http_transport = {
  request<T>(method: http_method, path: string, body?: unknown): Promise<T> {
    if (path.startsWith('/api/friends')) return friends_api.request<T>(method, path, body);
    if (path.startsWith('/api/historia/ranking') && global_mode === 'login') return Promise.reject(new api_error('unauthorized', 'unauthorized', 401));
    if (path.startsWith('/api/historia/ranking') && params.get('lento') === '1') return new Promise<T>((ok, ko) => setTimeout(() => ranking_api.request<T>(method, path, body).then(ok, ko), 1500));
    if (path.startsWith('/api/historia/ranking') || path.startsWith('/api/ranking') || path.startsWith('/api/matches')) return ranking_api.request<T>(method, path, body);
    return Promise.reject(new api_error('not_found', 'not_found', 404));
  },
};
set_transport(router);

if (params.get('realtime') === '0') presence.set_available(false);
presence.set_friend('u_lucia', 'online');
presence.set_friend('u_marco', 'in_game');
// u_sofia queda desconectada (sin presencia).

type view = 'friends' | 'ranking' | 'history' | 'invite';

function Harness() {
  const [view, set_view] = useState<view>((params.get('view') as view) ?? 'friends');
  const [signed_in, set_signed_in] = useState(params.get('signed_in') !== '0');
  const code = params.get('code') ?? '';
  Object.assign(window, { __harness: { go: set_view, friends_api, ranking_api, presence, challenges, exports_done, pending_invite, set_signed_in } });

  return (
    <div className="min-h-screen">
      {view === 'friends' && (
        <FriendsPage presence={presence} on_challenge={(id) => challenges.push(id)} on_back={() => set_view('ranking')} />
      )}
      {view === 'ranking' && (
        <RankingPage initial_tab={params.get('tab') === 'global' ? 'global' : 'amigos'} on_login={() => ((window as unknown as { __login: number }).__login = ((window as unknown as { __login?: number }).__login ?? 0) + 1)} my_user_id="u_comandante" on_history={() => set_view('history')} on_back={() => set_view('friends')} on_add_friends={() => set_view('friends')} />
      )}
      {view === 'history' && (
        <MatchHistoryPage on_back={() => set_view('ranking')} on_export={(filename, markdown) => exports_done.push({ filename, markdown })} />
      )}
      {view === 'invite' && (
        <InvitePage code={code} signed_in={signed_in} on_login_required={() => set_signed_in(true)} on_done={() => set_view('friends')} />
      )}
    </div>
  );
}

// Sin StrictMode a propósito: duplicaría las peticiones y gastaría los fallos simulados de `fail_next`.
createRoot(document.getElementById('root')!).render(<Harness />);
