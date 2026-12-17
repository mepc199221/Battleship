import type { game_state, log_entry, log_kind } from './types';

export function append_log(state: game_state, kind: log_kind, text: string, at: number): game_state {
  const entry: log_entry = { id: state.log.length + 1, at, kind, text };
  return { ...state, log: [...state.log, entry] };
}
