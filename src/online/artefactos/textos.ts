/**
 * Todos los textos de la pestaña «Artefactos» y del equipo de historia, en UN solo objeto (extracción a i18n posterior).
 * Claves previstas por el contrato: `artefactos.item.<id>.nombre|descripcion`, `artefactos.motivo.<reason>`, `moneda.*`.
 * Inglés previsto para la moneda: Anchor / Anchors.
 */
import type { kind_item, modo_item, ranura, rareza } from './types';

/** Moneda: palabra y símbolo definidos UNA sola vez. */
export const moneda = {
  simbolo: '⚓',
  uno: 'Ancla',
  otros: 'Anclas',
} as const;

/** «1 Ancla», «150 Anclas». */
export const texto_anclas = (n: number): string => `${n} ${n === 1 ? moneda.uno : moneda.otros}`;
/** «150 ⚓ Anclas» (símbolo y palabra: no depende solo del icono). */
export const texto_precio = (n: number): string => `${n} ${moneda.simbolo} ${n === 1 ? moneda.uno : moneda.otros}`;

export const items: Record<string, { nombre: string; descripcion: string }> = {
  pint_carbon: { nombre: 'Pintura carbón', descripcion: 'Casco gris oscuro de acabado mate.' },
  pint_coral: { nombre: 'Pintura coral', descripcion: 'Casco color coral, vivo y fácil de ver.' },
  camu_niebla: { nombre: 'Camuflaje niebla', descripcion: 'Casco con manchas grises de bruma marina.' },
  camu_arrecife: { nombre: 'Camuflaje arrecife', descripcion: 'Casco con tonos de arrecife de coral.' },
  estela_dorada: { nombre: 'Estela dorada', descripcion: 'Una estela dorada deja tu barco al navegar.' },
  estela_aurora: { nombre: 'Estela aurora', descripcion: 'Estela con destellos de aurora boreal.' },
  hund_geiser: { nombre: 'Hundimiento géiser', descripcion: 'Una columna de agua al hundir un barco.' },
  hund_fuegos: { nombre: 'Hundimiento fuegos', descripcion: 'Fuegos artificiales al hundir un barco.' },
  estilo_fantasma: { nombre: 'Estilo fantasma', descripcion: 'Casco, estela y hundimiento del conjunto fantasma.' },
  reparacion: { nombre: 'Reparación', descripcion: 'Restaura 2 de casco (máximo 5) durante una ruta de historia.' },
  radio: { nombre: 'Radio', descripcion: 'Lanza una ráfaga de 4 misiles durante una ruta de historia.' },
  desvio: { nombre: 'Desvío', descripcion: 'Desvía hacia el agua hasta 2 misiles que apunten a uno de tus buques. Se declara al rival antes de empezar.' },
};
export const nombre_item = (id: string): string => items[id]?.nombre ?? 'Artículo';

export const rarezas: Record<rareza, { nombre: string; icono: string }> = {
  comun: { nombre: 'Común', icono: '●' },
  rara: { nombre: 'Rara', icono: '▲' },
  epica: { nombre: 'Épica', icono: '◆' },
  legendaria: { nombre: 'Legendaria', icono: '★' },
};
export const categorias: Record<kind_item, string> = { cosmetico: 'Cosmético', poder: 'Poder', consumible: 'Consumible', defensivo: 'Defensivo' };
export const modos: Record<modo_item, string> = { historia: 'Historia', cpu: 'Contra la computadora', online: 'Online' };
export const ranuras_nombre: Record<ranura, string> = { casco: 'Casco', estela: 'Estela', hundimiento: 'Hundimiento' };

export const motivos: Record<string, string> = {
  historia_conquista: 'Conquista en historia',
  historia_estrella: 'Estrellas nuevas en historia',
  historia_repeticion: 'Ruta repetida en historia',
  bonificacion_diaria: 'Bonificación diaria',
  gasto_articulo: 'Compra de artículo',
};

/** Mensajes por código de error del contrato. */
export const errores: Record<string, string> = {
  insufficient_funds: 'No tienes Anclas suficientes para esta compra.',
  already_owned: 'Ya tienes este artículo.',
  max_stock_reached: 'Alcanzaste el límite que puedes tener de este artículo.',
  item_unavailable: 'Este artículo ya no está a la venta.',
  item_not_found: 'No encontramos ese artículo.',
  slot_mismatch: 'Ese artículo no va en esa ranura.',
  not_owned: 'No tienes ese artículo (o ya no te quedan existencias). Elige «Sin artículo» o compra más en Artefactos.',
  already_claimed: 'Ya reclamaste la bonificación de hoy.',
  items_not_allowed: 'Esta sala es clásica: no admite artículos. Elige «Sin artículo».',
  invalid_request: 'La petición no es válida. Inténtalo de nuevo.',
  loadout_invalid: 'El equipo elegido supera los límites permitidos.',
  rate_limited: 'Demasiados intentos seguidos. Espera un momento.',
  unauthenticated: 'Inicia sesión de nuevo.',
  config_error: 'La tienda no está disponible por ahora. Inténtalo más tarde.',
  sin_conexion: 'Sin conexión con el servidor. Revisa tu red y reintenta: no se cobrará dos veces.',
  generico: 'No pudimos completar la acción. Inténtalo de nuevo.',
};

export const t = {
  menu: { boton: 'Artefactos', saldo_etiqueta: 'Saldo' },
  pagina: {
    titulo: 'Artefactos',
    volver: 'Volver al menú',
    saldo: 'Saldo',
    cargando: 'Cargando tu tienda…',
    error_carga: 'No pudimos cargar los artefactos.',
    reintentar: 'Reintentar',
    sesion_caducada: 'Inicia sesión de nuevo para ver tus artefactos.',
    sin_conexion: 'Sin conexión con el servidor.',
    pestanas: 'Secciones de artefactos',
    tienda: 'Tienda',
    inventario: 'Inventario',
    historial: 'Movimientos',
    ganadas_hoy: (g: number, tope: number) => `Ganadas hoy: ${g} de ${tope}`,
  },
  bono: {
    titulo: 'Bonificación diaria',
    reclamar: 'Reclamar bonificación',
    reclamando: 'Reclamando…',
    ya: 'Ya reclamaste la de hoy. Vuelve mañana.',
    racha: (n: number) => `Racha: ${n} ${n === 1 ? 'día' : 'días'}`,
    exito: (cant: number, racha: number) => `Bonificación recibida: +${texto_anclas(cant)}. Racha de ${racha} ${racha === 1 ? 'día' : 'días'}.`,
  },
  tienda: {
    filtros: 'Filtros de la tienda',
    categoria: 'Categoría',
    modo: 'Modo',
    rareza: 'Rareza',
    todos: 'Todos',
    todas: 'Todas',
    asequibles: 'Solo los que puedo pagar',
    vacio: 'No hay artículos con esos filtros.',
    comprar: 'Comprar',
    poseido: 'Ya lo tienes',
    agotado: 'Límite alcanzado',
    no_disponible: 'No disponible',
    tienes: (n: number) => `Tienes ${n}`,
    equipado: 'Equipado',
    faltan: (n: number) => `Te faltan ${texto_anclas(n)}`,
    limite: (n: number) => `Máximo ${n}`,
    etiqueta_comprar: (nombre: string, precio: number, rareza: string) => `Comprar ${nombre}, ${texto_precio(precio)}, rareza ${rareza}`,
  },
  compra: {
    titulo: 'Confirmar compra',
    cantidad: 'Cantidad',
    mas: 'Más',
    menos: 'Menos',
    total: 'Total',
    saldo_actual: 'Saldo actual',
    saldo_resultante: 'Saldo tras la compra',
    faltan: (n: number) => `Te faltan ${texto_anclas(n)} para esta compra.`,
    confirmar: 'Confirmar compra',
    comprando: 'Comprando…',
    cancelar: 'Cancelar',
    cerrar: 'Cerrar',
    exito: (nombre: string, saldo: number) => `Compraste ${nombre}. Saldo: ${texto_anclas(saldo)}.`,
    repetida: (nombre: string, saldo: number) => `La compra de ${nombre} ya estaba registrada: no se cobró de nuevo. Saldo: ${texto_anclas(saldo)}.`,
  },
  inventario: {
    vacio: 'Aún no tienes artículos. Visita la tienda.',
    equipamiento: 'Equipamiento actual',
    vacia: 'Vacía',
    equipar: 'Equipar',
    quitar: 'Quitar',
    cantidad: (n: number) => `Cantidad: ${n}`,
    ayuda_consumibles: 'Los consumibles se llevan a una ruta del modo historia desde «Mi equipo».',
    equipado_ok: (nombre: string) => `${nombre} equipado.`,
    quitado_ok: (nombre: string) => `${nombre} quitado.`,
    etiqueta_equipar: (nombre: string) => `Equipar ${nombre}`,
    etiqueta_quitar: (nombre: string) => `Quitar ${nombre}`,
  },
  historial: {
    vacio: 'Todavía no hay movimientos.',
    cargar_mas: 'Cargar más',
    cargando: 'Cargando movimientos…',
    saldo_despues: (n: number) => `Saldo: ${n}`,
    ingreso: 'Ingreso',
    gasto: 'Gasto',
  },
  equipo: {
    titulo: 'Mi equipo',
    cargando: 'Cargando tu equipo…',
    error: 'No pudimos cargar tu equipo. Puedes zarpar sin artículos.',
    reintentar: 'Reintentar',
    sin_articulos: 'Sin artículos',
    sin_existencias: 'No tienes consumibles. Cómpralos en «Artefactos» (modo online).',
    limite: 'Máximo 2 por artículo y 4 en total.',
    limite_alcanzado: 'Llegaste al límite de este artículo.',
    seleccion: (n: number) => (n === 0 ? 'Zarparás sin artículos.' : `Llevarás ${n} ${n === 1 ? 'artículo' : 'artículos'}.`),
    mas: (nombre: string) => `Llevar una unidad más de ${nombre}`,
    menos: (nombre: string) => `Llevar una unidad menos de ${nombre}`,
    en_inventario: (n: number) => `En inventario: ${n}`,
    sin_stock: 'No tienes existencias suficientes: elige tu equipo de nuevo.',
    invalido: 'El equipo elegido no es válido: elige tu equipo de nuevo.',
  },
  partidas: {
    pestana: 'Partidas',
    titulo: 'Partidas con artefactos',
    aviso: 'Aquí solo aparecen las salas «Artefactos». No cuentan en «Mi récord» ni en el ranking.',
    cargando: 'Cargando partidas…',
    vacio: 'Todavía no has jugado salas «Artefactos».',
    cargar_mas: 'Cargar más',
    victoria: 'Victoria',
    derrota: 'Derrota',
    contra: (n: string) => `contra ${n}`,
    disparos: (d: number, a: number) => `Disparos: ${d} (aciertos ${a})`,
    del_rival: (d: number, a: number) => `Del rival: ${d} (aciertos ${a})`,
  },
  historia: {
    ganadas: (n: number) => `Ganaste ${texto_anclas(n)}`,
    tope: 'Alcanzaste el tope diario de Anclas.',
    balance: (n: number) => `Saldo: ${texto_anclas(n)}`,
    devueltos: 'Devueltos a tu inventario',
    ninguna: 'Sin Anclas esta vez.',
    uso_reparacion: 'Reparación',
  },
};

/**
 * Salas «artefactos»: regla de sala, «Mi equipo» de la sala, panel de artículos, Desvío y práctica contra la computadora.
 * Voz de las pantallas de sala («usted»). Sin identificadores ni saldos.
 */
export const sala = {
  regla: {
    grupo: 'Regla de la sala',
    clasica: 'Clásica',
    clasica_ayuda: 'Sin artículos. Cuenta para el ranking y «Mi récord».',
    artefactos: 'Artefactos',
    artefactos_ayuda: 'Cada jugador puede llevar 1 artículo (visible para ambos). Va a un historial aparte: no cuenta para el ranking.',
    etiqueta: (r: 'clasica' | 'artefactos') => (r === 'artefactos' ? 'Sala Artefactos' : 'Sala Clásica'),
    detalle: (r: 'clasica' | 'artefactos') =>
      r === 'artefactos'
        ? 'Regla: Artefactos. Cada jugador puede llevar 1 artículo, visible para ambos. No cuenta para el ranking.'
        : 'Regla: Clásica. Sin artículos; cuenta para el ranking.',
    reto: 'Regla del reto',
    fin_nota: 'Sala Artefactos: esta partida no cuenta para el ranking ni para «Mi récord».',
    ver_partidas: 'Ver mis partidas Artefactos',
  },
  unirse: {
    cargando: 'Consultando la sala…',
    titulo: 'Antes de unirse',
    confirmar: 'Unirse a la sala',
    cancelar: 'Cancelar',
    no_disponible: 'Esta sala ya no admite más jugadores.',
  },
  equipo: {
    titulo: 'Mi equipo',
    ayuda: 'Esta sala es de Artefactos: elija un artículo o ninguno. Su rival lo verá antes del primer disparo.',
    ninguno: 'Sin artículo',
    ninguno_ayuda: 'Zarpar sin artículo.',
    desvio_cargas: (n: number) => `${n} cargas`,
    existencias: (n: number) => `En inventario: ${n}`,
    sin_existencias: 'No tiene Desvío. Puede comprarlo en Artefactos.',
    cargando: 'Cargando su equipo…',
    error: 'No pudimos consultar su inventario. Puede continuar sin artículo.',
    reintentar: 'Reintentar',
    elegido: (n: string) => `Llevará: ${n}.`,
    sin_elegir: 'Zarpará sin artículo.',
  },
  panel: {
    titulo: 'Artículos de la partida',
    usted: 'Usted',
    sin_articulo: 'Sin artículo',
    esperando: 'Aún no lo declara…',
    cargas: (quedan: number, total: number) => `Cargas: ${quedan} de ${total}`,
    agotado: 'Sin cargas',
  },
  desvio: {
    /** Texto para quien disparó. */
    tirador: (cae_en: string) => `¡Desvío! Su misil fue desviado y cayó en ${cae_en}: agua. La casilla apuntada sigue sin disparar.`,
    /** Texto para quien lleva el Desvío. */
    defensor: (cae_en: string, quedan: number) => `¡Desvío! El misil rival cayó en ${cae_en}: agua. Desvío usado, quedan ${quedan}.`,
    registro: (quien: string, cae_en: string) => `¡Desvío! El misil de ${quien} cayó en ${cae_en} (agua).`,
    etiqueta: '¡Desvío!',
  },
  registro: {
    titulo: 'Registro de batalla',
    vacio: 'Aún no hay disparos.',
    disparo: (quien: string, cell: string, resultado: string) => `${quien} disparó a ${cell}: ${resultado}.`,
    agua: 'agua',
    impacto: 'impacto',
    hundido: 'hundido',
  },
  practica: {
    titulo: 'Práctica con artículos',
    aviso: 'Práctica: no consume su inventario ni da premios, y la computadora no aprende de esta partida.',
    usar_desvio: 'Practicar con Desvío (2 cargas)',
    banner: 'Práctica con Desvío: no consume ni da premios.',
    cargas: (n: number) => `Desvío: ${n} ${n === 1 ? 'carga' : 'cargas'}`,
  },
} as const;

/** Errores de sala con artículos (voz «usted»; los usa `rooms/errors.ts`). */
export const errores_sala: Record<string, string> = {
  items_not_allowed: 'Esta sala es clásica: no admite artículos. Elija «Sin artículo».',
  not_owned: 'No tiene ese artículo o ya no le quedan existencias. Elija «Sin artículo» o compre más en Artefactos.',
  config_error: 'Los artículos no están disponibles por ahora. Pruebe sin artículo.',
};
