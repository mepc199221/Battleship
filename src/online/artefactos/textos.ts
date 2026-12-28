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
  not_owned: 'No tienes ese artículo.',
  already_claimed: 'Ya reclamaste la bonificación de hoy.',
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
  historia: {
    ganadas: (n: number) => `Ganaste ${texto_anclas(n)}`,
    tope: 'Alcanzaste el tope diario de Anclas.',
    balance: (n: number) => `Saldo: ${texto_anclas(n)}`,
    devueltos: 'Devueltos a tu inventario',
    ninguna: 'Sin Anclas esta vez.',
    uso_reparacion: 'Reparación',
  },
};

// ── Recargas (Fase 4) ─────────────────────────────────────────────────────────────────────────────────────────────────────
Object.assign(motivos, {
  recarga: 'Recarga de Anclas',
  recarga_reembolso: 'Reembolso de una recarga',
  recarga_contracargo: 'Contracargo de una recarga',
});

export const paquetes_nombre: Record<string, string> = { marinero: 'Marinero', contramaestre: 'Contramaestre', capitan: 'Capitán', almirante: 'Almirante' };
export const nombre_paquete = (id: string): string => paquetes_nombre[id] ?? 'Paquete';

/** Errores de recargas por código (el servidor jamás devuelve datos sensibles en el mensaje). */
export const errores_recarga: Record<string, string> = {
  ...errores,
  terms_required: 'Debes aceptar los términos de compra para recargar.',
  account_too_new: 'Tu cuenta es muy reciente: podrás recargar pasadas 24 horas desde que la creaste.',
  deuda_pendiente: 'Tu cuenta tiene un saldo pendiente por un reembolso o contracargo. Las Anclas que ganes lo irán cubriendo; mientras tanto no puedes recargar ni comprar.',
  recargas_bloqueadas: 'Las recargas de tu cuenta están en revisión. Escríbenos si crees que es un error.',
  rate_limited: 'Alcanzaste el límite de recargas por ahora.',
  pasarela_error: 'La pasarela de pago no respondió. No se cobró nada: inténtalo de nuevo en un momento.',
  tasa_no_disponible: 'El pago en bolívares no está disponible ahora mismo (sin tasa de cambio vigente). Prueba con USD o inténtalo más tarde.',
  recargas_no_disponibles: 'Las recargas no están disponibles por ahora.',
  referencia_duplicada: 'Esa referencia ya fue usada en otro pedido. Revisa el número que te dio tu banco.',
  cotizacion_vencida: 'La cotización venció hace demasiado tiempo. Crea un pedido nuevo.',
  estado_invalido: 'Este pedido ya no admite esa acción.',
  not_found: 'No encontramos ese pedido.',
  invalid_request: 'Revisa los datos: la referencia (4 a 24 letras o números) y la fecha del pago.',
  sin_conexion: 'Sin conexión con el servidor. Revisa tu red y reintenta: no se cobrará dos veces.',
};

export const estados_recarga: Record<string, { titulo: string; detalle: string }> = {
  pendiente: { titulo: 'Esperando el pago', detalle: 'Cuando la pasarela confirme el pago, tus Anclas se acreditarán solas. Puedes cerrar esta pantalla.' },
  por_verificar: { titulo: 'Por verificar', detalle: 'Recibimos tu referencia. Cuando confirmemos el pago en nuestro banco, tus Anclas se acreditarán. Puede tardar unas horas.' },
  pagado: { titulo: 'Recarga acreditada', detalle: 'Tus Anclas ya están en tu saldo.' },
  fallido: { titulo: 'El pago no se completó', detalle: 'No se cobró nada. Puedes intentarlo de nuevo.' },
  reembolsado: { titulo: 'Reembolsada', detalle: 'El pago fue reembolsado y las Anclas de esta recarga se descontaron.' },
  contracargo: { titulo: 'Contracargo', detalle: 'El pago fue disputado y las Anclas de esta recarga se descontaron.' },
  expirado: { titulo: 'Pedido vencido', detalle: 'El pedido venció sin confirmarse. Si ya pagaste, escríbenos con el código del pedido; si no, crea uno nuevo.' },
  rechazado: { titulo: 'Pago no confirmado', detalle: 'No pudimos confirmar tu pago en nuestro banco. Revisa la referencia o crea un pedido nuevo.' },
};

export const metodos_texto: Record<string, { grupo: 'USD' | 'VES'; nombre: string; boton: string }> = {
  stripe: { grupo: 'USD', nombre: 'Tarjeta o Google Pay', boton: 'Pagar con tarjeta o Google Pay' },
  paypal: { grupo: 'USD', nombre: 'PayPal', boton: 'Pagar con PayPal' },
  pago_movil: { grupo: 'VES', nombre: 'Pago móvil', boton: 'Crear pedido por pago móvil' },
  transferencia: { grupo: 'VES', nombre: 'Transferencia bancaria', boton: 'Crear pedido por transferencia' },
};

export const t_recarga = {
  pestana: 'Recargar',
  titulo: 'Recargar Anclas',
  intro: 'Las Anclas no tienen valor monetario, no se pueden transferir ni canjear por dinero. Los precios incluyen impuestos y no hay cajas sorpresa.',
  moneda: 'Moneda',
  usd: 'Dólares (USD)',
  ves: 'Bolívares (VES)',
  metodo: 'Forma de pago',
  paquetes: 'Elige un paquete',
  anclas: (n: number) => `${n} Anclas`,
  bonus: (p: number) => `+${p} % extra`,
  sin_bonus: 'Sin extra',
  resumen: 'Resumen',
  resumen_linea: (nombre: string, anclas: number) => `${nombre}: ${anclas} Anclas`,
  total: 'Total a pagar',
  tasa: (tasa: string, hora: string) => `Tasa: 1 US$ = Bs. ${tasa.replace('.', ',')} · cotizada a las ${hora}`,
  tasa_aviso: 'Al crear el pedido se fija el monto en bolívares y vale unos minutos.',
  terminos_check: 'Soy mayor de edad o tengo permiso de mi madre, padre o tutor, y acepto los Términos de compra y la Política de reembolsos.',
  ver_legal: 'Leer términos, reembolsos y privacidad (borrador)',
  cargando_legal: 'Cargando…',
  legal_titulos: { terminos: 'Términos de compra', reembolsos: 'Política de reembolsos', privacidad: 'Privacidad de pagos' },
  pagar_ocupado: 'Creando pedido…',
  redirigiendo: 'Te llevamos a la página de pago segura…',
  solo_pasarela: 'Pagas en la página de tu pasarela: nunca escribes datos de tarjeta aquí.',
  ref_pedido: (c: string) => `Pedido ${c}`,
  vigencia: 'Tiempo restante',
  vencida: 'La cotización venció.',
  vencida_reclamo: 'La cotización venció. Si ya pagaste, envía igualmente tu referencia: se revisará como reclamo.',
  crear_otro: 'Crear otro pedido',
  datos_cobro: 'Paga exactamente este monto a',
  monto_ves: 'Monto a pagar',
  equivale: (usd: string) => `Equivale a ${usd}`,
  codigo: 'Código de tu pedido',
  codigo_ayuda: 'Anótalo en el concepto del pago si tu banco lo permite.',
  campos: { banco: 'Banco', telefono: 'Teléfono', documento: 'Cédula o RIF', cuenta: 'Cuenta', titular: 'Titular' } as Record<string, string>,
  form_titulo: 'Ya pagué: envía tu referencia',
  referencia: 'Número de referencia del banco',
  fecha: 'Fecha del pago',
  enviar_ref: 'Enviar referencia',
  enviando: 'Enviando…',
  reclamo_aviso: 'Tu pago se revisará como reclamo porque la cotización ya había vencido.',
  actualizando: 'Actualizando el estado…',
  acreditado: (n: number) => `Recarga acreditada: +${texto_anclas(n)}.`,
  verificar_estado: 'Actualizar estado',
  nueva_recarga: 'Hacer otra recarga',
  historial: 'Mis recargas',
  historial_vacio: 'Aún no has hecho recargas.',
  historial_linea: (nombre: string, anclas: number, estado: string) => `${nombre} · ${anclas} Anclas · ${estado}`,
  deuda: 'Tu cuenta tiene un saldo pendiente. Mientras sea negativo no puedes recargar ni comprar; las Anclas que ganes lo cubren.',
};
