/** Tipos del módulo de acceso y perfil. Contrato: docs/online/CONTRATOS.md (rutas `api/auth/*` y `DELETE /api/account`). */
export interface session_tokens {
  access_token: string;
  refresh_token: string;
}

export interface player_profile {
  usuario: string;
  friend_code: string;
  general_seed: string;
  /** La segunda etapa (online-vinculo-gmail) lo rellenará; hoy siempre falta. */
  gmail_enmascarado?: string | null;
}

export interface stored_session extends session_tokens {
  usuario: string;
}

export type session_status = 'cargando' | 'anonimo' | 'listo';
