/* Service worker de Batalla Naval: shell sin conexión + stale-while-revalidate.
 * Escrito a mano. Todas las rutas son relativas al alcance del worker (sirve en / y en /Battleship/). */
// El build estampa aquí su identificador (vite.config.ts → version_plugin): sin ello el navegador no detecta versiones nuevas.
const VERSION = 'batalla-naval-dev';
const SHELL = ['./', './index.html', './manifest.webmanifest', './favicon.svg', './icons/icon-192.png', './icons/icon-512.png'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

const en_alcance = (ruta) => new URL(ruta, self.registration.scope).toString();

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => Promise.all(SHELL.map((ruta) => cache.add(en_alcance(ruta)).catch(() => undefined))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n.startsWith('batalla-naval-') && n !== VERSION).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const peticion = event.request;
  if (peticion.method !== 'GET') return;
  const url = new URL(peticion.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  // Nunca se cachea la API de la memoria (ni nada bajo /api/): debe ser siempre el dato real.
  if (url.pathname.includes('/api/')) return;
  const mismo_origen = url.origin === self.location.origin;
  if (!mismo_origen && !FONT_HOSTS.includes(url.hostname)) return;

  // La página y version.json: primero la red (así una versión publicada se ve en la siguiente carga), la copia solo sin conexión.
  // Los recursos con hash (assets/*) no cambian de contenido: esos sí salen de la copia local.
  if (peticion.mode === 'navigate' || url.pathname.endsWith('/version.json')) {
    event.respondWith(
      fetch(peticion)
        .then((respuesta) => {
          if (respuesta && respuesta.ok && peticion.mode === 'navigate') caches.open(VERSION).then((c) => c.put(en_alcance('./index.html'), respuesta.clone()));
          return respuesta;
        })
        .catch(async () => {
          const cache = await caches.open(VERSION);
          return (await cache.match(en_alcance('./index.html'))) || (await cache.match(en_alcance('./'))) || new Response('Sin conexión', { status: 503, statusText: 'Sin conexión', headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        }),
    );
    return;
  }

  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const guardado = await cache.match(peticion);
      const red = fetch(peticion)
        .then((respuesta) => {
          if (respuesta && (respuesta.ok || respuesta.type === 'opaque')) cache.put(peticion, respuesta.clone());
          return respuesta;
        })
        .catch(() => undefined);
      if (guardado) {
        event.waitUntil(red); // revalida en segundo plano
        return guardado;
      }
      const respuesta = await red;
      if (respuesta) return respuesta;
      // Sin conexión y sin copia: las navegaciones caen al shell.
      if (peticion.mode === 'navigate') {
        const shell = (await cache.match(en_alcance('./index.html'))) || (await cache.match(en_alcance('./')));
        if (shell) return shell;
      }
      return new Response('Sin conexión', { status: 503, statusText: 'Sin conexión', headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }),
  );
});
