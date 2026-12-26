import type { presence_source } from './presence_source';
import type { presence_status } from './types';

/** Spec: 5 minutos sin interacción (o pestaña oculta) → `away`. */
export const away_after_ms = 5 * 60_000;

export interface presence_tracker {
  /** Empieza a publicar `online` y a vigilar la inactividad. */
  start(): void;
  /** Cualquier interacción del usuario. */
  activity(): void;
  /** Visibilidad de la pestaña. */
  set_visible(visible: boolean): void;
  /** La sala entra (o sale) de batalla. */
  set_in_game(in_game: boolean): void;
  /** Cierra: deja de aparecer. */
  stop(): void;
  current(): presence_status | null;
}

export interface presence_tracker_options {
  set_timeout?: (fn: () => void, ms: number) => unknown;
  clear_timeout?: (handle: unknown) => void;
}

/**
 * Servicio que decide qué estado publicar: `online`, `away` por inactividad u ocultamiento, `in_game` desde la sala.
 * Los temporizadores son inyectables para probarlo con tiempo simulado.
 */
export function create_presence_tracker(source: presence_source, options: presence_tracker_options = {}): presence_tracker {
  const set_t = options.set_timeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clear_t = options.clear_timeout ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let started = false;
  let visible = true;
  let idle = false;
  let in_game = false;
  let timer: unknown = null;
  let published: presence_status | null = null;

  const desired = (): presence_status => (in_game ? 'in_game' : !visible || idle ? 'away' : 'online');
  const sync = () => {
    if (!started) return;
    const next = desired();
    if (next !== published) {
      published = next;
      source.publish(next);
    }
  };
  const arm = () => {
    if (timer !== null) clear_t(timer);
    timer = set_t(() => {
      idle = true;
      sync();
    }, away_after_ms);
  };

  return {
    start() {
      if (started) return;
      started = true;
      idle = false;
      arm();
      sync();
    },
    activity() {
      if (!started) return;
      idle = false;
      arm();
      sync();
    },
    set_visible(value) {
      visible = value;
      if (value) {
        idle = false;
        if (started) arm();
      }
      sync();
    },
    set_in_game(value) {
      in_game = value;
      sync();
    },
    stop() {
      if (!started) return;
      started = false;
      if (timer !== null) clear_t(timer);
      timer = null;
      published = null;
      source.leave();
    },
    current: () => published,
  };
}
