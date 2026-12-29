import { clave_sesion } from './hay_sesion';

/**
 * Renovación de la sesión con el refresh token (`POST /api/auth/refresh`). Sin dependencias del cliente HTTP para evitar
 * ciclos: `http.ts` la usa y se encarga de actualizar el token en memoria. El refresh token solo viaja en el cuerpo de esa
 * petición y nunca se registra.
 */
export const evento_sesion_caducada = 'ba:sesion-caducada';

/** `ok`: tokens nuevos guardados · `invalida`: el servidor rechazó el token (sesión perdida) · `transitoria`: sin red/servidor (se conserva la sesión). */
export type resultado_renovacion = 'ok' | 'invalida' | 'transitoria';

interface sesion_guardada {
  access_token: string;
  refresh_token: string;
  usuario: string;
}

function almacen(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function leer(): sesion_guardada | null {
  try {
    const raw = almacen()?.getItem(clave_sesion);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<sesion_guardada>;
    if (typeof d.access_token === 'string' && typeof d.refresh_token === 'string' && typeof d.usuario === 'string') return d as sesion_guardada;
  } catch {
    /* almacenamiento corrupto */
  }
  return null;
}

/** `exp` (segundos Unix) del JWT, leído localmente sin verificar ni enviar nada. `null` si no es un JWT legible. */
export function exp_del_jwt(token: string): number | null {
  try {
    const parte = token.split('.')[1];
    if (!parte) return null;
    const b64 = parte.replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === 'number' && Number.isFinite(exp) ? exp : null;
  } catch {
    return null;
  }
}

/** ¿Está el access token claramente caducado (o a punto: margen de 30 s)? Un token ilegible no se da por caducado. */
export function jwt_caducado(token: string, ahora_ms: number = Date.now(), margen_s = 30): boolean {
  const exp = exp_del_jwt(token);
  return exp !== null && exp * 1000 - margen_s * 1000 <= ahora_ms;
}

/** Access token de la sesión guardada (solo para decidir si hay que renovarla; no se envía a ningún lado desde aquí). */
export function access_token_guardado(): string | null {
  return leer()?.access_token ?? null;
}

export function hay_sesion_guardada(): boolean {
  return leer() !== null;
}

/** Borra la sesión guardada y avisa a la interfaz. */
export function cerrar_sesion_caducada(): void {
  try {
    almacen()?.removeItem(clave_sesion);
  } catch {
    /* sin almacenamiento */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(evento_sesion_caducada));
}

let en_curso: Promise<{
  resultado: resultado_renovacion;
  access_token: string | null;
}> | null = null;

/**
 * Renueva la sesión guardada. Single-flight: las llamadas concurrentes comparten la misma promesa (Supabase rota el
 * refresh token: una segunda renovación con el token viejo lo invalidaría).
 */
export function renovar_sesion(base_url: string): Promise<{ resultado: resultado_renovacion; access_token: string | null }> {
  if (en_curso) return en_curso;
  const trabajo = (async () => {
    const guardada = leer();
    if (!guardada) return { resultado: 'invalida' as const, access_token: null };
    let respuesta: Response;
    try {
      respuesta = await fetch(`${base_url}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: guardada.refresh_token }),
      });
    } catch {
      return { resultado: 'transitoria' as const, access_token: null };
    }
    // Solo el rechazo explícito del token (400/401) es definitivo; 404, 429, 5xx… no: se conserva la sesión.
    if (respuesta.status === 400 || respuesta.status === 401) return { resultado: 'invalida' as const, access_token: null };
    if (!respuesta.ok) return { resultado: 'transitoria' as const, access_token: null };
    try {
      const d = (await respuesta.json()) as {
        access_token?: unknown;
        refresh_token?: unknown;
      };
      if (typeof d.access_token !== 'string' || typeof d.refresh_token !== 'string') return { resultado: 'invalida' as const, access_token: null };
      almacen()?.setItem(
        clave_sesion,
        JSON.stringify({
          access_token: d.access_token,
          refresh_token: d.refresh_token,
          usuario: guardada.usuario,
        }),
      );
      return { resultado: 'ok' as const, access_token: d.access_token };
    } catch {
      return { resultado: 'transitoria' as const, access_token: null };
    }
  })().finally(() => {
    en_curso = null;
  });
  en_curso = trabajo;
  return trabajo;
}
