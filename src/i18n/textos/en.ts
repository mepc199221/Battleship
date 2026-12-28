import type { es } from './es';

/** Inglés (EE. UU.). Mismas claves y mismos marcadores que `es.ts`: el tipo falla si falta o sobra una clave. */
export const en: { readonly [K in keyof typeof es]: string } = {
  'meta.titulo': 'Batalla Naval — Command Center',
  'meta.descripcion': 'Batalla Naval: military strategy with a world map, voice control, a 3D fleet and an AI that learns from you.',

  'idioma.selector_etiqueta': 'Language',

  'moneda.nombre_one': 'Anchor',
  'moneda.nombre_other': 'Anchors',

  'artefactos.item.desvio.nombre': 'Deflect',
  'artefactos.item.desvio.descripcion': 'Deflects up to 2 missiles aimed at one of your ships into the water.',
  'artefactos.sala.regla_clasica': 'Classic',
  'artefactos.sala.regla_artefactos': 'Artifacts',
  'artefactos.error.items_not_allowed': 'This room is classic: items are not allowed.',
  'artefactos.error.not_owned': 'You do not own that item.',

  'comun.nivel_1': 'Recruit',
  'comun.nivel_2': 'Veteran',
  'comun.nivel_3': 'Elite',

  'home.lema': 'Command center: you give the orders.',
  'home.login': '🔑 Sign in / Sign up',
  'home.intro_antes': 'Pick an enemy country, deploy your fleet and attack with a click, a tap or ',
  'home.intro_voz': 'your voice (in Spanish for now)',
  'home.intro_despues': '. The enemy has its own general and an AI that learns from every game.',
  'home.historia.boton': '🧭 Story mode · conquer the seas',
  'home.historia.registro': 'Sign up to save your progress. Compete in the global ranking.',
  'home.boton.continuar': '▶ Resume game',
  'home.boton.online': '🌐 Play online · challenge your friends',
  'home.boton.cpu': '🤖 Play against the computer',
  'home.boton.versus': '⚔ Versus · 2 to 4 players',
  'home.boton.tutorial': '❓ How to play: try it step by step',
  'home.creditos': 'v{version} · by Miguel Pérez',
  'home.pie': 'Batalla Naval · {version} · Miguel Pérez',

  'home.demo.titulo': 'Watch a game',
  'home.demo.jugar_online': '🌐 Play online',
  'home.demo.jugar_ahora': '🤖 Play now',
  'home.demo.texto':
    'A 50-second summary with sound: Brazil is chosen, the fleet is deployed by click and by voice, shots are fired, a ship is sunk and the battle is won. A narrator explains each step (in Spanish, with Spanish subtitles; choose a voice below the video: 14 accents from Latin America or Spain), with effects and background music; use the video controls to pause or change the volume. The video does not play on its own.',
  'home.demo.sin_video': 'Your browser cannot play video. Download the demo game from {ruta}.',
  'home.demo.cierre_titulo': 'Come and try it',
  'home.demo.cierre_texto': "I challenge you to a naval battle",
  'home.demo.invitacion': 'Invitation to play',
  'home.demo.repetir': '↺ Watch again',
  'home.demo.subtitulos': 'Spanish',

  'home.reto.titulo': 'Challenge your friends',
  'home.reto.video_etiqueta': 'Vertical challenge clip, 20 seconds',
  'home.reto.texto': 'A 20-second clip to send the challenge on WhatsApp: "Come and try it, I challenge you to a naval battle".',
  'home.reto.whatsapp': 'Challenge on WhatsApp',
  'home.reto.descargar': 'Download clip',

  'home.generales.titulo': 'One general per country',
  'home.generales.etiqueta': 'General of {pais}',
  'home.generales.nota': 'More stars, more dangerous. The portraits are fictional.',

  'home.como.titulo': 'How to play',
  'home.como.paso1_titulo': 'Choose your enemy',
  'home.como.paso1_texto': 'Tap a country on the world map or say "Attack Japan". Each country has its own general and a fleet level: Recruit, Veteran or Elite.',
  'home.como.paso2_titulo': 'Deploy your fleet',
  'home.como.paso2_texto': 'Place 5 ships (of 5, 4, 3, 3 and 2 cells) on a 10×10 board, or use automatic deployment. Rotate with R, right click or the selector.',
  'home.como.paso3_titulo': 'Attack until they sink',
  'home.como.paso3_texto': 'Fire by click or by voice: "Fire at B4". Sink their 5 ships before the enemy sinks yours.',

  'home.incluye.titulo': "What's included",
  'home.incluye.mapa_titulo': 'World map',
  'home.incluye.mapa_texto': '177 countries, each with a different general, and three difficulty levels.',
  'home.incluye.voz_titulo': 'Voice control',
  'home.incluye.voz_texto': 'Give orders in Spanish (English is coming); headquarters confirms what it understood before carrying them out.',
  'home.incluye.ia_titulo': 'An AI that learns',
  'home.incluye.ia_texto': 'The AI remembers where it hides its ships and where it fires, and adapts to you game after game.',
  'home.incluye.flota_titulo': '3D fleet',
  'home.incluye.flota_texto': 'Carrier, battleship, cruiser, submarine and destroyer; sunk ships burn in flames.',
  'home.incluye.rafagas_titulo': 'Salvos',
  'home.incluye.rafagas_texto': 'Earn 3-shot power-ups by sinking ships and chaining hits.',
  'home.incluye.versus_titulo': 'Versus for 2 to 4',
  'home.incluye.versus_texto': 'Play with friends on the same device: one enemy board per turn; the last one standing wins.',
  'home.incluye.musica_titulo': 'Soundtrack',
  'home.incluye.musica_texto': 'Three original tracks and synthesized combat effects.',
  'home.incluye.pantalla_titulo': 'On any screen',
  'home.incluye.pantalla_texto': 'Mobile-friendly design with touch boards. It can be installed as an app.',

  'home.voz.titulo': 'Voice command examples',
  'home.voz.nota': 'Voice works in Chrome, Edge and Safari, and for now it understands Spanish only: the examples are what you say. If your browser does not support it, type the orders in the text box: it uses the same recognizer.',

  'menu.modo.etiqueta': 'Game mode',
  'menu.modo.cpu_titulo': '🤖 Against the computer',
  'menu.modo.cpu_detalle': 'Pick an enemy country on the map',
  'menu.modo.versus_titulo': '⚔ Versus · 2 to 4 players',
  'menu.modo.versus_detalle': 'On the same device, in turns',
  'menu.modo.online_titulo': '🌐 Online',
  'menu.modo.online_detalle': 'Friends, rooms, chat and ranking',

  'app.actualizacion.aviso': 'A new version of the game is available.',
  'app.actualizacion.boton': 'Update now',
  'app.actualizacion.nota': "If you're in a game, finish it and update later.",

  'app.instalar.boton': '⬇ Install app',
  'app.instalar.ios': 'To install it: Share → Add to Home Screen',
};
