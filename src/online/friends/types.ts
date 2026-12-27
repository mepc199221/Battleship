/** Tipos del módulo de amigos. Contrato: docs/online/CONTRATOS.md (presencia: `{ user_id, status }`). */

/** Estado publicado en Realtime. Ausente de la presencia = desconectado. */
export type presence_status = 'online' | 'in_game' | 'away';
export type friend_status = presence_status | 'offline';

export interface friend {
  user_id: string;
  nickname: string;
  general_seed: string;
}

export interface friend_request {
  /** Id de la fila de `friendships`. */
  id: string;
  user: friend;
}

export interface friends_overview {
  my_code: string;
  my_nickname: string;
  friends: friend[];
  incoming: friend_request[];
  outgoing: friend_request[];
  blocked: friend[];
}

export interface invite_info {
  code: string;
  nickname: string;
  general_seed: string;
  /** Contrato: el servidor indica si el código es el de quien consulta. */
  is_self?: boolean;
}

export type add_result = 'sent' | 'accepted';
