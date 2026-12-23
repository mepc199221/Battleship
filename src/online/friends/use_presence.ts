import { useEffect, useState } from 'react';
import type { presence_snapshot, presence_source } from './presence_source';

const initial: presence_snapshot = { connection: 'connected', statuses: {} };

/** Suscribe un componente a la presencia de los amigos. */
export function use_presence(source: presence_source): presence_snapshot {
  const [snapshot, set_snapshot] = useState<presence_snapshot>(initial);
  useEffect(() => source.subscribe(set_snapshot), [source]);
  return snapshot;
}
