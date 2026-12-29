/**
 * Modo historia: `inicio`, `fin`, `progreso`. La identidad sale del JWT; el servidor elige semilla y nivel y
 * reejecuta la simulación (el cliente solo aporta sus eventos). Nunca se registra ni devuelve la semilla fuera de `inicio`.
 */
import { estrellas_totales, paises_desbloqueados, puntos_totales, siguiente_a_desbloquear } from '../../../src/engine/historia/campana.js';
import { randomUUID } from 'node:crypto';
import { id_motor, validar_equipo, type linea_equipo } from '../../../src/engine/artefactos/equipo.js';
import { ApiError } from '../errores.js';
import { crear_handler } from '../handler.js';
import { ConflictoRunEnCurso, EquipoNoPoseido, UsuarioInexistente, duracion_ruta_ms, type pago_historia, type puerto_artefactos_historia, type ResultadoRuta, type simulador, type tipo_equipo } from './tipos.js';
import { comprobar_duracion_real, comprobar_trampas, imposible, leer_cuerpo_fin, margen_tiempo_ms } from './validar.js';

export const limite_inicios_hora = 30;
export const ventana_inicios_ms = 60 * 60 * 1000;

export interface fila_progreso {
  country: string;
  conquered_at: string;
  best_score: number;
  best_time_ms: number;
  stars: number;
}

export interface run_guardada {
  id: string;
  user_id: string;
  country: string;
  level: 1 | 2 | 3;
  seed: number;
  /** ms Unix. */
  started_at: number;
  status: 'en_curso' | 'completada' | 'derrota' | 'invalida';
  /** Equipo declarado al iniciar (artefactos). */
  equipo?: linea_equipo[];
}

export interface cierre_run {
  run_id: string;
  user_id: string;
  status: 'completada' | 'derrota' | 'invalida';
  score: number;
  hull: number;
  shots: number;
  hits: number;
  duration_ms: number;
  stars: number;
  /** Consumibles usados según la reejecución del servidor (id → cantidad). */
  usados?: Record<string, number>;
  /** `false` cuando se rechaza por trampa: no se devuelve el equipo declarado. */
  devolver?: boolean;
  /** Premio ya preparado y cifrado (se aplica en la misma transacción del cierre). */
  pago?: pago_historia;
}

export interface almacen_historia {
  /** Pasa a `invalida` la partida en curso del usuario (si hay). */
  invalidar_en_curso(user_id: string): Promise<void>;
  /** Inicios desde `desde_ms` (más antiguo incluido, ms Unix) para el límite por hora. */
  inicios_desde(user_id: string, desde_ms: number): Promise<{ total: number; mas_antiguo: number | null }>;
  /** Con `equipo`, descuenta el equipo en la misma transacción (lanza `EquipoNoPoseido` si no alcanza). */
  crear_run(r: { user_id: string; country: string; level: 1 | 2 | 3; seed: number; started_at: number; run_id?: string; equipo?: linea_equipo[]; ref_idx?: string }): Promise<string>;
  obtener_run(id: string): Promise<run_guardada | null>;
  /** Atómico. `null` si ya no estaba en curso. */
  registrar_fin(c: cierre_run): Promise<{ progreso: fila_progreso | null; devueltos?: Record<string, number>; conflicto?: boolean } | null>;
  progreso(user_id: string): Promise<fila_progreso[]>;
  /** Ranking global agregado (una consulta): top `limite` + mi posición + total de jugadores con conquistas. */
  ranking(user_id: string, limite: number): Promise<ranking_crudo>;
}

export interface entrada_ranking {
  rank: number;
  nickname: string;
  puntos_totales: number;
  estrellas_totales: number;
  conquistados: number;
  is_me: boolean;
}
export interface mi_posicion {
  rank: number;
  puntos_totales: number;
  estrellas_totales: number;
  conquistados: number;
}
export interface ranking_crudo {
  entries: entrada_ranking[];
  me: mi_posicion | null;
  total_jugadores: number;
}

export const tamano_ranking = 20;

export interface dependencias_historia {
  almacen: almacen_historia;
  simular: simulador;
  /** País (name_en exacto) → nivel, o undefined si no existe. */
  nivel_de_pais(country: string): 1 | 2 | 3 | undefined;
  semilla(): number;
  ahora(): number;
  /** Premio y devolución de artefactos (opcional). */
  artefactos?: puerto_artefactos_historia;
}

export function crear_handlers_historia(deps: dependencias_historia) {
  return {
    /** POST /api/historia/inicio { country } → { run_id, seed, level, started_at } */
    inicio: crear_handler({
      metodos: ['POST'],
      async ejecutar(ctx) {
        const cuerpo = ctx.body as { country?: unknown; equipo?: unknown } | null | undefined;
        const country = typeof cuerpo === 'object' && cuerpo !== null ? cuerpo.country : undefined;
        const eq = validar_equipo(typeof cuerpo === 'object' && cuerpo !== null ? cuerpo.equipo : undefined);
        if (!eq.ok || (eq.equipo.length > 0 && !deps.artefactos)) throw new ApiError('loadout_invalid', 'Equipo no válido.');
        const equipo = eq.ok ? eq.equipo : [];
        if (typeof country !== 'string' || country.length === 0 || country.length > 80) throw new ApiError('invalid_request', 'País no válido.');
        const level = deps.nivel_de_pais(country);
        if (!level) throw new ApiError('invalid_request', 'País no válido.');
        // Campaña: solo los países desbloqueados (3 al inicio, +2 por conquista; los conquistados siempre se pueden repetir).
        const conquistados = (await deps.almacen.progreso(ctx.user_id)).map((f) => f.country);
        if (!paises_desbloqueados(conquistados).includes(country)) throw new ApiError('country_locked', 'Ese país aún está bloqueado.');
        const ahora = deps.ahora();
        const { total, mas_antiguo } = await deps.almacen.inicios_desde(ctx.user_id, ahora - ventana_inicios_ms);
        if (total >= limite_inicios_hora) {
          const espera = Math.max(1, Math.ceil(((mas_antiguo ?? ahora) + ventana_inicios_ms - ahora) / 1000));
          const error = new ApiError('rate_limited', 'Demasiadas partidas iniciadas. Inténtalo más tarde.');
          error.retry_after_s = espera;
          throw error;
        }
        await deps.almacen.invalidar_en_curso(ctx.user_id);
        const seed = deps.semilla();
        const run_id_nuevo = equipo.length > 0 ? randomUUID() : undefined;
        const nueva = {
          user_id: ctx.user_id, country, level, seed, started_at: ahora,
          ...(equipo.length > 0 && deps.artefactos && run_id_nuevo ? { equipo, run_id: run_id_nuevo, ref_idx: deps.artefactos.ref_partida(ctx.user_id, run_id_nuevo) } : {}),
        };
        let run_id: string;
        try {
          run_id = await deps.almacen.crear_run(nueva);
        } catch (e) {
          if (e instanceof UsuarioInexistente) throw new ApiError('unauthenticated', 'Sesión no válida.');
          if (e instanceof EquipoNoPoseido) throw new ApiError('not_owned', 'No tienes ese artículo.');
          if (!(e instanceof ConflictoRunEnCurso)) throw e;
          // Otra petición del mismo usuario creó su partida entre medias: se cierra y se reintenta una sola vez.
          await deps.almacen.invalidar_en_curso(ctx.user_id);
          try {
            run_id = await deps.almacen.crear_run(nueva);
          } catch (e2) {
            if (e2 instanceof UsuarioInexistente) throw new ApiError('unauthenticated', 'Sesión no válida.');
            if (e2 instanceof EquipoNoPoseido) throw new ApiError('not_owned', 'No tienes ese artículo.');
            if (e2 instanceof ConflictoRunEnCurso) throw new ApiError('run_in_progress', 'Ya hay una partida en curso.');
            throw e2;
          }
        }
        return { run_id, seed, level, started_at: new Date(ahora).toISOString() };
      },
    }),

    /** POST /api/historia/fin { run_id, eventos, carril } → { status, score, stars, conquistado, progreso } */
    fin: crear_handler({
      metodos: ['POST'],
      async ejecutar(ctx) {
        const { run_id, disparos, carriles, usos } = leer_cuerpo_fin(ctx.body);
        const run = await deps.almacen.obtener_run(run_id);
        // Ajena e inexistente son indistinguibles.
        if (!run || run.user_id !== ctx.user_id) throw new ApiError('not_found', 'Partida no encontrada.');
        if (run.status !== 'en_curso') throw new ApiError('run_closed', 'La partida ya está cerrada.');

        const invalidar = async (): Promise<never> => {
          await deps.almacen.registrar_fin({ run_id, user_id: ctx.user_id, status: 'invalida', score: 0, hull: 0, shots: 0, hits: 0, duration_ms: 0, stars: 0, devolver: false });
          throw imposible();
        };
        try {
          comprobar_trampas(disparos, carriles, run.level, deps.ahora() - run.started_at, usos);
        } catch (e) {
          if (e instanceof ApiError && e.code === 'invalid_run') return invalidar();
          throw e;
        }

        let r;
        try {
          const equipo_sim = equipo_de(run.equipo);
          r = deps.simular({ semilla: run.seed, nivel: run.level, disparos, carriles, usos, ...(equipo_sim ? { equipo: equipo_sim } : {}) });
        } catch {
          return invalidar();
        }
        const ruta = duracion_ruta_ms(run.level);
        const coherente =
          Number.isFinite(r.puntos) && r.puntos >= 0 && r.casco >= 0 && r.casco <= 5 && r.disparos >= 0 && r.aciertos >= 0 &&
          r.aciertos <= r.disparos && r.duracion_ms >= 0 && r.duracion_ms <= ruta + margen_tiempo_ms && !(r.completada && r.derrota);
        if (!coherente) return invalidar();
        // Un uso que la simulación no aceptó (sin existencias, en enfriamiento, sin objetivo...) es un evento imposible: 422.
        if (r.radios_usados !== undefined && usos_aceptados(r) < usos.length) return invalidar();

        try {
          comprobar_duracion_real(deps.ahora() - run.started_at, r.duracion_ms);
        } catch {
          return invalidar();
        }

        const status = r.completada ? 'completada' : r.derrota ? 'derrota' : 'invalida';
        // Solo una conquista puede abrir países: se lee el progreso antes para comparar.
        const filas_antes = status === 'completada' ? await deps.almacen.progreso(ctx.user_id) : [];
        const antes = status === 'completada' ? paises_desbloqueados(filas_antes.map((f) => f.country)) : [];
        const previa = filas_antes.find((f) => f.country === run.country);
        const usados = usados_por_item(r);
        let cierre: Awaited<ReturnType<typeof deps.almacen.registrar_fin>> = null;
        let pago: pago_historia | undefined;
        // El premio se calcula contra el saldo cifrado leído y se aplica con control optimista dentro del cierre: si el monedero
        // cambió entre medias, la base responde `conflicto` (la partida sigue abierta) y se recalcula con el saldo nuevo.
        for (let intento = 0; intento < 6; intento++) {
          pago = deps.artefactos ? await preparar_sin_romper(deps.artefactos, ctx.user_id, { run_id, country: run.country, nivel: run.level, estrellas: status === 'completada' ? r.estrellas : 0, completada: status === 'completada', estrellas_previas: previa ? previa.stars : null }) : undefined;
          cierre = await deps.almacen.registrar_fin({
            run_id,
            user_id: ctx.user_id,
            status,
            score: status === 'invalida' ? 0 : Math.round(r.puntos),
            hull: Math.round(r.casco),
            shots: r.disparos,
            hits: r.aciertos,
            duration_ms: Math.round(r.duracion_ms),
            stars: status === 'completada' ? r.estrellas : 0,
            ...((run.equipo?.length ?? 0) > 0 ? { usados } : {}),
            ...(pago && pago.asientos.length > 0 ? { pago } : {}),
          });
          if (cierre?.conflicto) {
            cierre = null;
            if (intento === 5) throw new ApiError('conflict', 'Inténtalo de nuevo.');
            continue;
          }
          break;
        }
        if (!cierre) throw new ApiError('run_closed', 'La partida ya está cerrada.');
        const filas = await deps.almacen.progreso(ctx.user_id);
        const ahora_abiertos = paises_desbloqueados(filas.map((f) => f.country));
        return {
          status,
          score: status === 'invalida' ? 0 : Math.round(r.puntos),
          stars: status === 'completada' ? r.estrellas : 0,
          conquistado: status === 'completada',
          progreso: cierre.progreso,
          puntos_totales: puntos_totales(filas),
          desbloqueados_nuevos: status === 'completada' ? ahora_abiertos.filter((c) => !antes.includes(c)) : [],
          ...(pago ? { anclas: { ganados: pago.ganados, tope_diario: pago.tope_diario, balance: pago.balance, devueltos: cierre.devueltos ?? {} } } : {}),
        };
      },
    }),

    /** GET /api/historia/progreso → { paises, desbloqueados, siguientes, puntos_totales, estrellas_totales, conquistados_total } */
    progreso: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const filas = await deps.almacen.progreso(ctx.user_id);
        const conquistados = filas.map((f) => f.country);
        return {
          paises: [...filas].sort((a, b) => a.country.localeCompare(b.country)),
          desbloqueados: paises_desbloqueados(conquistados),
          siguientes: siguiente_a_desbloquear(conquistados),
          puntos_totales: puntos_totales(filas),
          estrellas_totales: estrellas_totales(filas),
          conquistados_total: new Set(conquistados).size,
        };
      },
    }),

    /** GET /api/historia/ranking → { entries, me, total_jugadores }. Ranking GLOBAL (≠ «Entre amigos»). Solo campos públicos. */
    ranking: crear_handler({
      metodos: ['GET'],
      async ejecutar(ctx) {
        const r = await deps.almacen.ranking(ctx.user_id, tamano_ranking);
        // Lista blanca explícita: aunque el almacén devolviera más campos (p. ej. user_id), no salen de aquí.
        return {
          entries: r.entries.slice(0, tamano_ranking).map((e) => ({
            rank: e.rank, nickname: e.nickname, puntos_totales: e.puntos_totales,
            estrellas_totales: e.estrellas_totales, conquistados: e.conquistados, is_me: e.is_me === true,
          })),
          me: r.me ? { rank: r.me.rank, puntos_totales: r.me.puntos_totales, estrellas_totales: r.me.estrellas_totales, conquistados: r.me.conquistados } : null,
          total_jugadores: r.total_jugadores,
        };
      },
    }),
  };
}

const tipos_motor: readonly tipo_equipo[] = ['radio', 'reparacion', 'escudo', 'fuego', 'hielo', 'rayo', 'corrosion'];

/** Equipo declarado (ids del catálogo) → entrada del motor (`undefined` si no hay). `poder_fuego` → `fuego`, etc. */
function equipo_de(equipo: linea_equipo[] | undefined): Partial<Record<tipo_equipo, number>> | undefined {
  if (!equipo || equipo.length === 0) return undefined;
  const r: Partial<Record<tipo_equipo, number>> = {};
  for (const l of equipo) {
    const t = id_motor(l.item_id) as tipo_equipo;
    if (tipos_motor.includes(t)) r[t] = l.qty;
  }
  return r;
}

/** Usos que la reejecución aceptó (Radio + Reparación + Escudo + poderes). Motores anteriores a la Fase 2 solo informan Radio y Reparación. */
function usos_aceptados(r: ResultadoRuta): number {
  const p = r.poderes_usados;
  return (r.radios_usados ?? 0) + (r.reparaciones_usadas ?? 0) + (r.escudos_usados ?? 0) + (p ? p.fuego + p.hielo + p.rayo + p.corrosion : 0);
}

/** Unidades usadas por id de CATÁLOGO (la base descuenta `qty_declared - qty_used`; lo no usado se devuelve). */
function usados_por_item(r: ResultadoRuta): Record<string, number> {
  const p = r.poderes_usados;
  return {
    radio: r.radios_usados ?? 0, reparacion: r.reparaciones_usadas ?? 0, escudo: r.escudos_usados ?? 0,
    poder_fuego: p?.fuego ?? 0, poder_hielo: p?.hielo ?? 0, poder_rayo: p?.rayo ?? 0, poder_corrosion: p?.corrosion ?? 0,
  };
}

/** Si artefactos no está configurado (sin clave de cifrado), historia sigue funcionando sin premio (nunca rompe el cierre). */
async function preparar_sin_romper(p: puerto_artefactos_historia, user_id: string, d: Parameters<puerto_artefactos_historia['preparar']>[1]): Promise<pago_historia | undefined> {
  try {
    return await p.preparar(user_id, d);
  } catch (e) {
    if (e instanceof ApiError && e.code === 'config_error') return undefined;
    throw e;
  }
}
