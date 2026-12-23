import { useCallback, useEffect, useRef, useState } from 'react';
import { friend_error_message, get_friends } from './friends_api';
import type { friends_overview } from './types';

export type friends_load = 'loading' | 'ready' | 'error';

/** Carga la lista de amigos y solicitudes y permite recargarla tras cada acción. */
export function use_friends() {
  const [data, set_data] = useState<friends_overview | null>(null);
  const [load, set_load] = useState<friends_load>('loading');
  const [error, set_error] = useState('');
  const alive = useRef(true);

  const reload = useCallback(async (silent = false) => {
    if (!silent) set_load('loading');
    try {
      const next = await get_friends();
      if (!alive.current) return;
      set_data(next);
      set_load('ready');
    } catch (e) {
      if (!alive.current) return;
      if (silent && data) return;
      set_error(friend_error_message(e));
      set_load('error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    alive.current = true;
    void reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);

  return { data, load, error, reload };
}
