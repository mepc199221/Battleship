/**
 * Escudo y poderes elementales en la interfaz del modo historia (Fase 2): definiciones comunes y estado de cada botón.
 * Puro (sin DOM): lo usan el HUD, los atajos de teclado, la voz y las pruebas. La lógica de juego vive en el motor
 * (`src/engine/historia`); aquí solo se decide qué mostrar y qué texto leer.
 */
import { fuego_activo_ms, hielo_duracion_ms, poder_enfriamiento_ms, poderes_con_objetivo, type equipo_ruta } from '../../engine/historia';

export type poder_clave = 'escudo' | 'fuego' | 'hielo' | 'rayo' | 'corrosion';
/** Orden fijo de los botones y de las teclas 1 a 5. */
export const poderes_orden: readonly poder_clave[] = ['escudo', 'fuego', 'hielo', 'rayo', 'corrosion'];
/** Tecla de cada artículo (dígitos: no chocan con el movimiento ni con R y E, y los mapea cualquier mando). */
export const tecla_poder: Record<poder_clave, string> = { escudo: '1', fuego: '2', hielo: '3', rayo: '4', corrosion: '5' };
/** Id del catálogo de cada uno (clave de texto en `textos.ts`). */
export const id_catalogo: Record<poder_clave, string> = { escudo: 'escudo', fuego: 'poder_fuego', hielo: 'poder_hielo', rayo: 'poder_rayo', corrosion: 'poder_corrosion' };
export const icono_poder: Record<poder_clave, string> = { escudo: '🛡', fuego: '🔥', hielo: '❄', rayo: '⚡', corrosion: '☣' };
/** Rayo y Corrosión se aplican a un punto de la escena. */
export const es_con_objetivo = (p: poder_clave): p is 'rayo' | 'corrosion' => (poderes_con_objetivo as readonly string[]).includes(p);
export const es_elemental = (p: poder_clave): boolean => p !== 'escudo';

/** Poderes que se llevan a la ruta (los del `equipo` de `inicio`), en el orden de los botones. */
export const equipados_de = (equipo?: equipo_ruta): poder_clave[] => poderes_orden.filter((p) => (equipo?.[p] ?? 0) > 0);

/** Tecla pulsada → poder (solo dígitos sin modificadores). */
export const poder_de_tecla = (tecla: string): poder_clave | null => poderes_orden.find((p) => tecla_poder[p] === tecla) ?? null;

export interface instantanea_poderes {
  /** Los que se llevan a la ruta (no cambia durante la partida). */
  equipados: poder_clave[];
  /** Unidades que quedan sin usar. */
  reservas: Record<poder_clave, number>;
  /** ¿Lo permite el motor ahora? (existencias, enfriamiento común, que no esté ya activo y, en Rayo y Corrosión, que haya objetivos). */
  puede: Record<poder_clave, boolean>;
  /** Enfriamiento común de los poderes elementales (ms que faltan; 0 = listos). */
  enfria_ms: number;
  fuego_restante_ms: number;
  hielo_restante_ms: number;
  /** Impactos que aún absorberá el Escudo (0 = apagado). */
  escudo_restante: number;
  /** Cuántas veces absorbió. */
  absorbidos: number;
  /** Objetos a la vista (Rayo y Corrosión necesitan al menos uno). */
  objetivos: number;
}

export type estado_poder = 'agotado' | 'activo' | 'enfriando' | 'apuntando' | 'sin_objetivos' | 'listo';

/** Segundos con una cifra decimal y coma («2,4»). */
export const segundos_txt = (ms: number): string => (ms / 1000).toFixed(1).replace('.', ',');

/** Estado de un botón. `activo` = efecto en marcha (Fuego, Hielo) o con impactos por absorber (Escudo). */
export function estado_de(p: poder_clave, d: instantanea_poderes, apuntando: poder_clave | null): estado_poder {
  if (apuntando === p) return 'apuntando';
  if (p === 'escudo' && d.escudo_restante > 0) return 'activo';
  if (p === 'fuego' && d.fuego_restante_ms > 0) return 'activo';
  if (p === 'hielo' && d.hielo_restante_ms > 0) return 'activo';
  if (d.reservas[p] <= 0) return 'agotado';
  if (es_elemental(p) && d.enfria_ms > 0) return 'enfriando';
  if (es_con_objetivo(p) && d.objetivos === 0) return 'sin_objetivos';
  return 'listo';
}

/** Texto corto del segundo renglón del botón. */
export function texto_estado(p: poder_clave, e: estado_poder, d: instantanea_poderes): string {
  const tecla = tecla_poder[p];
  switch (e) {
    case 'agotado': return 'usado';
    case 'apuntando': return 'apunte…';
    case 'sin_objetivos': return 'sin objetivos';
    case 'enfriando': return `enfría ${segundos_txt(d.enfria_ms)} s`;
    case 'activo':
      if (p === 'escudo') return `${'◆'.repeat(d.escudo_restante)}${'◇'.repeat(Math.max(0, 2 - d.escudo_restante))} ${d.escudo_restante} ${d.escudo_restante === 1 ? 'impacto' : 'impactos'}`;
      return `activo ${segundos_txt(p === 'fuego' ? d.fuego_restante_ms : d.hielo_restante_ms)} s`;
    default: return `${tecla} · lista`;
  }
}

const ayuda_accion: Record<poder_clave, string> = {
  escudo: 'absorbe los próximos 2 impactos al casco',
  fuego: 'tus disparos queman durante 12 segundos',
  hielo: 'todo avanza a la mitad de velocidad durante 6 segundos',
  rayo: 'toque un objetivo: 5 de daño y salta a 2 más',
  corrosion: 'toque un objetivo: pierde 1 de vida cada 2 segundos',
};

/** Frase completa para lectores de pantalla: nombre, efecto, estado, existencias y atajo. */
export function etiqueta_poder(p: poder_clave, nombre: string, e: estado_poder, d: instantanea_poderes): string {
  const base = `${nombre}: ${ayuda_accion[p]}`;
  const atajo = `Tecla ${tecla_poder[p]}`;
  switch (e) {
    case 'agotado': return `${nombre}: ya usado en esta ruta`;
    case 'apuntando': return `${nombre}: apuntando. Toque un objetivo en la escena, o use las flechas y Enter. Esc cancela`;
    case 'sin_objetivos': return `${base}. No hay objetivos a la vista: no se gasta`;
    case 'enfriando': return `${nombre} en enfriamiento común de poderes: faltan ${segundos_txt(d.enfria_ms)} segundos`;
    case 'activo':
      if (p === 'escudo') return `${nombre} activo: quedan ${d.escudo_restante} ${d.escudo_restante === 1 ? 'impacto' : 'impactos'} por absorber`;
      return `${nombre} activo: faltan ${segundos_txt(p === 'fuego' ? d.fuego_restante_ms : d.hielo_restante_ms)} segundos`;
    default: return `Usar ${base}. ${atajo}. Queda ${d.reservas[p]}`;
  }
}

/** Duración total del efecto (para la barra de lo que queda). */
export const duracion_total_ms: Partial<Record<poder_clave, number>> = { fuego: fuego_activo_ms, hielo: hielo_duracion_ms };
export const enfriamiento_comun_ms = poder_enfriamiento_ms;

/** Por qué un uso se rechazó (para el aviso); `ok` si se aplicó. */
export type resultado_poder = 'ok' | 'pausa' | 'terminada' | 'agotado' | 'activo' | 'enfriando' | 'sin_objetivos';

/** Mensaje de rechazo. Un uso sin objetivos NO se consume y así se dice. */
export function texto_rechazo(p: poder_clave, r: resultado_poder, nombre: string, enfria_ms: number): string {
  switch (r) {
    case 'agotado': return `${nombre}: ya lo usó en esta ruta`;
    case 'activo': return p === 'escudo' ? `${nombre}: ya está activo` : `${nombre}: el efecto sigue en marcha`;
    case 'enfriando': return `Poderes en enfriamiento: faltan ${segundos_txt(enfria_ms)} s`;
    case 'sin_objetivos': return `Sin objetivos: ${nombre} no se gastó`;
    case 'pausa': return 'En pausa';
    case 'terminada': return 'La ruta ya terminó';
    default: return '';
  }
}
