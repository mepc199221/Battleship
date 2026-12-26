/** Punto de entrada del módulo de acceso y perfil online (usuario y clave). Todo lo público sale de aquí. */
export { AuthProvider, use_session } from './AuthProvider';
export type { auth_session, action_result } from './AuthProvider';
export { default as LoginPage } from './LoginPage';
export { default as ProfilePage } from './ProfilePage';
export { AuthGate, AccountButton } from './AuthGate';
export { mock_auth_api } from './mock_auth_api';
export type { mock_auth_options } from './mock_auth_api';
export { create_auth_service } from './auth_service';
export type { auth_service } from './auth_service';
export { rate_limit_error, error_message } from './errors';
export {
  validate_usuario,
  validate_clave,
  normalize_usuario,
  password_rules,
  password_strength,
  usuario_min,
  usuario_max,
  clave_min,
  clave_max,
} from './validation';
export type { validation_result, password_rule } from './validation';
export type { player_profile, session_status, session_tokens } from './types';
