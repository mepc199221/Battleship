import { api_error, type http_method, type http_transport } from '../http';
import { accuracy_of, sort_ranking } from './format';
import type { match_item, ranking_global_response, ranking_row } from './types';

export interface mock_ranking_api extends http_transport {
  calls: Array<{ method: http_method; path: string }>;
  fail_next(code?: string): void;
  matches: match_item[];
}

const page_size = 20;

/** Partidas de ejemplo (más reciente primero). */
export function sample_matches(count: number): match_item[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `m${count - i}`,
    opponent_id: `u_${['lucia', 'marco', 'sofia'][i % 3]}`,
    opponent_nickname: ['lucia', 'marco', 'sofia'][i % 3],
    result: (i % 2 === 0 ? 'win' : 'loss') as 'win' | 'loss',
    shots: 30 + (i % 9),
    hits: 10 + (i % 7),
    accuracy: accuracy_of(10 + (i % 7), 30 + (i % 9)),
    finished_at: new Date(Date.UTC(2026, 11, 20, 12, 0) - i * 3_600_000).toISOString(),
  }));
}

export const sample_ranking: ranking_row[] = [
  { user_id: 'u_comandante', nickname: 'comandante', general_seed: 'comandante', wins: 3, losses: 1, accuracy: 32.5, is_self: true },
  { user_id: 'u_lucia', nickname: 'lucia', general_seed: 'lucia', wins: 5, losses: 2, accuracy: 41.2 },
  { user_id: 'u_marco', nickname: 'marco', general_seed: 'marco', wins: 3, losses: 3, accuracy: 28.9 },
];

/** Ranking global de ejemplo (modo historia): yo soy el segundo. */
export const sample_ranking_global: ranking_global_response = {
  entries: [
    { rank: 1, nickname: 'almirante', puntos_totales: 4200, estrellas_totales: 21, conquistados: 9, is_me: false },
    { rank: 2, nickname: 'comandante', puntos_totales: 1800, estrellas_totales: 8, conquistados: 4, is_me: true },
    { rank: 3, nickname: 'lucia', puntos_totales: 900, estrellas_totales: 4, conquistados: 2, is_me: false },
  ],
  me: { rank: 2, puntos_totales: 1800, estrellas_totales: 8, conquistados: 4 },
  total_jugadores: 3,
};

/** Doble de `/api/ranking`, `/api/matches` y `/api/matches/export` que implementa `http_transport`. */
export function create_mock_ranking_api(initial?: { rows?: ranking_row[]; matches?: match_item[]; global?: ranking_global_response }): mock_ranking_api {
  const rows = initial?.rows ?? sample_ranking;
  let failure: string | null | undefined;
  const mock: mock_ranking_api = {
    calls: [],
    matches: initial?.matches ?? sample_matches(25),
    fail_next(code) {
      failure = code ?? null;
    },
    async request<T>(method: http_method, path: string): Promise<T> {
      mock.calls.push({ method, path });
      if (failure !== undefined) {
        const code = failure;
        failure = undefined;
        if (code === null) throw new TypeError('Failed to fetch');
        throw new api_error(code, code, 500);
      }
      const url = new URL(path, 'http://mock');
      if (url.pathname === '/api/historia/ranking') return (initial?.global ?? sample_ranking_global) as T;
      if (url.pathname === '/api/ranking') return { rows: sort_ranking(rows) } as T;
      if (url.pathname === '/api/matches') {
        const start = Number(url.searchParams.get('cursor') ?? 0);
        const slice = mock.matches.slice(start, start + page_size);
        const next = start + page_size < mock.matches.length ? String(start + page_size) : null;
        return { matches: slice, next_cursor: next } as T;
      }
      if (url.pathname === '/api/matches/export') {
        const m = mock.matches.find((x) => x.id === url.searchParams.get('id'));
        if (!m) throw new api_error('not_in_match', 'not_in_match', 403);
        const md = [
          `# Partida online contra ${m.opponent_nickname}`,
          '',
          `- Resultado: ${m.result === 'win' ? 'Victoria' : 'Derrota'}`,
          `- Disparos: ${m.shots} (impactos ${m.hits}, precisión ${accuracy_of(m.hits, m.shots).toFixed(1)} %)`,
          `- Fin: ${m.finished_at}`,
          '',
        ].join('\n');
        return { filename: `partida-online-${m.id}.md`, markdown: md } as T;
      }
      throw new api_error('not_found', 'not_found', 404);
    },
  };
  return mock;
}
