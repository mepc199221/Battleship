/** Errores estables de la API: `{ error: { code, message } }` (ver docs/online/CONTRATOS.md). */
export const codigos_error = {
  unauthenticated: 401,
  invalid_token: 401,
  method_not_allowed: 405,
  invalid_request: 400,
  internal_error: 500,
  config_error: 500,
  // Autenticación por usuario y clave (online-auth-perfil)
  credenciales_invalidas: 401,
  sesion_invalida: 401,
  usuario_invalido: 400,
  clave_invalida: 400,
  usuario_en_uso: 409,
  antibot_invalido: 400,
  confirmacion_invalida: 400,
  demasiados_intentos: 429,
  // Salas (online-salas-partida)
  room_not_found: 404,
  room_full: 409,
  room_closed: 409,
  cannot_join_own_room: 409,
  not_invited: 403,
  not_in_room: 403,
  wrong_phase: 409,
  already_ready: 409,
  invalid_fleet: 400,
  not_your_turn: 409,
  cell_already_shot: 409,
  invalid_cell: 400,
  game_not_over: 409,
  not_friends: 403,
  items_not_allowed: 409,
  conflict: 409,
  // Chat (online-chat-sala)
  message_empty: 400,
  message_too_long: 400,
  rate_limited: 429,
  cannot_report_self: 400,
  message_not_found: 404,
  invalid_reason: 400,
  // Ranking e historial (online-ranking-simple)
  not_in_match: 403,
  invalid_cursor: 400,
  not_found: 404,
  // Modo historia
  run_closed: 409,
  run_in_progress: 409,
  country_locked: 403,
  invalid_run: 422,
  // Artefactos (Anclas, tienda, inventario)
  insufficient_funds: 402,
  item_not_found: 404,
  item_unavailable: 409,
  max_stock_reached: 409,
  already_owned: 409,
  already_claimed: 409,
  slot_mismatch: 400,
  not_owned: 403,
  loadout_invalid: 422,
  // Recargas (Fase 4)
  recargas_no_disponibles: 503,
  tasa_no_disponible: 503,
  terms_required: 403,
  account_too_new: 403,
  deuda_pendiente: 403,
  recargas_bloqueadas: 403,
  pasarela_error: 502,
  firma_invalida: 401,
  cotizacion_vencida: 409,
  referencia_duplicada: 409,
  monto_insuficiente: 422,
  estado_invalido: 409,
  admin_no_autorizado: 401,
} as const;

export type codigo_error = keyof typeof codigos_error;

export interface cuerpo_error {
  error: { code: string; message: string; reintentar_en?: number; retry_after_s?: number };
}

export class ApiError extends Error {
  readonly code: string;
  readonly estado: number;
  /** Segundos de espera (solo en `demasiados_intentos`). */
  readonly reintentar_en?: number;
  /** Segundos de espera (solo en `rate_limited` del chat). */
  retry_after_s?: number;

  constructor(code: string, message: string, estado?: number, reintentar_en?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.estado = estado ?? codigos_error[code as codigo_error] ?? 400;
    this.reintentar_en = reintentar_en;
  }
}

export function serializar_error(error: ApiError): cuerpo_error {
  const cuerpo: cuerpo_error = { error: { code: error.code, message: error.message } };
  if (error.reintentar_en !== undefined) cuerpo.error.reintentar_en = error.reintentar_en;
  if (error.retry_after_s !== undefined) cuerpo.error.retry_after_s = error.retry_after_s;
  return cuerpo;
}
