/**
 * Español: idioma por defecto y fuente de verdad de las claves (`en.ts` debe tener exactamente las mismas).
 * Convención: `<area>.<pantalla>.<elemento>`. Marcadores `{param}`; plurales con sufijos `_one` / `_other`.
 * Todo texto nuevo del juego entra aquí con su clave (regla de la tarea 0.1).
 */
export const es = {
  'meta.titulo': 'Batalla Naval — Centro de Mando',
  'meta.descripcion': 'Batalla Naval: estrategia militar con mapa mundial, control por voz, flota en 3D y una IA que aprende de ti.',

  'idioma.selector_etiqueta': 'Idioma',

  // Moneda del sistema de artefactos (símbolo ⚓ aparte, en la interfaz)
  'moneda.nombre_one': 'Ancla',
  'moneda.nombre_other': 'Anclas',

  // Artículo de partida «Desvío» y errores de sala «artefactos» (la pantalla lee `src/online/artefactos/textos.ts`; claves previstas para i18n)
  'artefactos.item.desvio.nombre': 'Desvío',
  'artefactos.item.desvio.descripcion': 'Desvía hacia el agua hasta 2 misiles que apunten a uno de tus buques.',
  'artefactos.sala.regla_clasica': 'Clásica',
  'artefactos.sala.regla_artefactos': 'Artefactos',
  'artefactos.error.items_not_allowed': 'Esta sala es clásica: no admite artículos.',
  'artefactos.error.not_owned': 'No tienes ese artículo.',

  'comun.nivel_1': 'Recluta',
  'comun.nivel_2': 'Veterano',
  'comun.nivel_3': 'Élite',

  // Logo animado (carga y transiciones)
  'carga.cargando': 'Cargando…',

  // Sesión caducada (no se pudo renovar)
  'sesion.caducada.aviso': 'Tu sesión caducó. Inicia sesión para continuar',
  'sesion.caducada.boton': 'Iniciar sesión',

  // Portada
  'home.lema': 'Centro de mando: usted da las órdenes.',
  'home.login': '🔑 Iniciar sesión / Registrarte',
  'home.intro_antes': 'Elija un país enemigo, despliegue su flota y ataque con un clic, con el dedo o ',
  'home.intro_voz': 'con su voz en español',
  'home.intro_despues': '. El enemigo tiene su propio general y una IA que aprende de cada partida.',
  'home.historia.boton': '🧭 Modo historia · conquista los mares',
  'home.historia.registro': 'Regístrate para guardar tu progreso. Compite en el ranking global.',
  'home.boton.continuar': '▶ Continuar partida',
  'home.boton.online': '🌐 Jugar online · reta a tus amigos',
  'home.boton.cpu': '🤖 Jugar contra la computadora',
  'home.boton.versus': '⚔ Versus · 2 a 4 jugadores',
  'home.boton.tutorial': '❓ Cómo se juega: pruébelo paso a paso',
  'home.creditos': 'v{version} · por Miguel Pérez',
  'home.pie': 'Batalla Naval · {version} · Miguel Pérez',

  'home.demo.titulo': 'Mira una partida',
  'home.demo.jugar_online': '🌐 Jugar online',
  'home.demo.jugar_ahora': '🤖 Jugar ahora',
  'home.demo.texto':
    'Resumen de 50 segundos con sonido: se elige Brasil, se despliega la flota por clic y por voz, se dispara, se hunde un buque y se gana la batalla. Un narrador explica cada paso (elija su voz debajo del video: 14 acentos de Latinoamérica o España), con efectos y música de fondo; use los controles del video para pausar o subir el volumen. El video no se reproduce solo.',
  'home.demo.sin_video': 'Su navegador no reproduce vídeo. Descargue la partida de demostración desde {ruta}.',
  'home.demo.cierre_titulo': 'Ven y prueba',
  'home.demo.cierre_texto': 'Te reto a una batalla naval',
  'home.demo.invitacion': 'Invitación a jugar',
  'home.demo.repetir': '↺ Ver otra vez',
  'home.demo.subtitulos': 'Español',

  'home.reto.titulo': 'Reta a tus amigos',
  'home.reto.video_etiqueta': 'Clip vertical del reto, 20 segundos',
  'home.reto.texto': 'Un clip de 20 segundos para mandar el reto por WhatsApp: «Ven y prueba, te reto a una batalla naval».',
  'home.reto.whatsapp': 'Retar por WhatsApp',
  'home.reto.descargar': 'Descargar clip',
  'home.clips.grupo': 'Clips para compartir',
  'home.clips.pausar': 'Pausar clip',
  'home.clips.reproducir': 'Reproducir clip',
  'home.clips.compartir': '🎬 Compartir',
  'home.clips.estado_compartido': 'Compartido.',
  'home.clips.estado_whatsapp': 'Se abrió WhatsApp con el reto: pega el clip descargándolo abajo.',
  'home.clips.estado_descargado': 'Clip descargado: adjúntalo en WhatsApp y pega el mensaje del reto.',
  'home.clips.anterior': 'Clip anterior',
  'home.clips.siguiente': 'Clip siguiente',
  'home.clips.elegir': 'Elegir clip',

  'home.generales.titulo': 'Un general por país',
  'home.generales.etiqueta': 'General de {pais}',
  'home.generales.nota': 'Más estrellas, más peligroso. Los retratos son ficticios.',

  'home.como.titulo': 'Cómo se juega',
  'home.como.paso1_titulo': 'Elija al enemigo',
  'home.como.paso1_texto': 'Toque un país en el mapa mundial o diga «Atacar Japón». Cada país tiene su propio general y un nivel de flota: Recluta, Veterano o Élite.',
  'home.como.paso2_titulo': 'Despliegue su flota',
  'home.como.paso2_texto': 'Coloque 5 buques (de 5, 4, 3, 3 y 2 casillas) en un tablero de 10×10, o use el despliegue automático. Gire con R, clic derecho o el selector.',
  'home.como.paso3_titulo': 'Ataque hasta hundirlos',
  'home.como.paso3_texto': 'Dispare por clic o por voz: «Fuego en B4». Hunda sus 5 buques antes de que el enemigo hunda los suyos.',

  'home.incluye.titulo': 'Qué incluye',
  'home.incluye.mapa_titulo': 'Mapa mundial',
  'home.incluye.mapa_texto': '177 países con un general distinto cada uno y tres niveles de dificultad.',
  'home.incluye.voz_titulo': 'Control por voz',
  'home.incluye.voz_texto': 'Dé órdenes en español; el cuartel confirma lo que entendió antes de ejecutarlas.',
  'home.incluye.ia_titulo': 'IA que aprende',
  'home.incluye.ia_texto': 'La IA recuerda dónde esconde sus barcos y dónde dispara, y se adapta a usted partida a partida.',
  'home.incluye.flota_titulo': 'Flota en 3D',
  'home.incluye.flota_texto': 'Portaaviones, acorazado, crucero, submarino y destructor; los hundidos arden en llamas.',
  'home.incluye.rafagas_titulo': 'Ráfagas',
  'home.incluye.rafagas_texto': 'Gane potenciadores de 3 disparos seguidos hundiendo buques y encadenando aciertos.',
  'home.incluye.versus_titulo': 'Versus de 2 a 4',
  'home.incluye.versus_texto': 'Juegue con amigos en el mismo dispositivo: un tablero rival por turno; gana el último.',
  'home.incluye.musica_titulo': 'Banda sonora',
  'home.incluye.musica_texto': 'Tres temas originales y efectos de combate sintetizados.',
  'home.incluye.pantalla_titulo': 'En cualquier pantalla',
  'home.incluye.pantalla_texto': 'Diseño adaptable a móvil, con tableros táctiles. Se puede instalar como aplicación.',

  'home.voz.titulo': 'Ejemplos de órdenes por voz',
  'home.voz.nota': 'La voz funciona en Chrome, Edge y Safari. Si su navegador no la admite, escriba las órdenes en el cuadro de texto: usan el mismo reconocedor.',

  // Menú de modo de juego
  'menu.modo.etiqueta': 'Modo de juego',
  'menu.modo.cpu_titulo': '🤖 Contra la computadora',
  'menu.modo.cpu_detalle': 'Elija un país enemigo en el mapa',
  'menu.modo.versus_titulo': '⚔ Versus · 2 a 4 jugadores',
  'menu.modo.versus_detalle': 'En el mismo equipo, por turnos',
  'menu.modo.online_titulo': '🌐 Online',
  'menu.modo.online_detalle': 'Amigos, salas, chat y ranking',

  // Actualización de la aplicación
  'app.actualizacion.aviso': 'Hay una versión nueva del juego.',
  'app.actualizacion.boton': 'Actualizar ahora',
  'app.actualizacion.nota': 'Si está en una partida, termine y actualice después.',

  'app.instalar.boton': '⬇ Instalar aplicación',
  'app.instalar.ios': 'Para instalarla: Compartir → Añadir a pantalla de inicio',

  // Menú lateral de opciones de juego
  'opciones.boton': 'Opciones de juego',
  'opciones.titulo': 'Opciones de juego',
  'opciones.cerrar': 'Cerrar el menú de opciones',
  'opciones.seccion.ayuda': 'Ayuda',
  'opciones.seccion.idioma': 'Idioma',
  'opciones.seccion.artefactos': 'Artefactos',
  'opciones.seccion.aplicacion': 'Aplicación',
  'opciones.controles.titulo': 'Controles y voz',
  'opciones.controles.tactil': 'Toque el tablero o el mapa para elegir y disparar. En la historia: deslice el dedo para mover el barco y toque para disparar.',
  'opciones.controles.teclado': 'Teclado: flechas para mover, Espacio o Enter para disparar, Esc o P para pausar.',
  'opciones.controles.voz': 'Voz (solo español): pulse el micrófono y diga una orden, por ejemplo:',
  'opciones.artefactos.abrir': '⚓ Abrir artefactos (tienda e inventario)',
  'opciones.artefactos.login': 'Iniciar sesión para ver artefactos',
  'opciones.artefactos.nota_sesion': 'La tienda y el inventario necesitan una cuenta.',
  'opciones.artefactos.nota_partida': 'Termine la partida en curso para abrir los artefactos.',
  'opciones.artefactos.lista': 'Qué hace cada artefacto',
  'opciones.aplicacion.version': 'Versión {version}',
  'opciones.aplicacion.nueva': 'Hay una versión nueva del juego.',
  'opciones.aplicacion.actualizar': 'Actualizar ahora',
} as const;
