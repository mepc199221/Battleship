import GeneralAvatar from './GeneralAvatar';
import { country_catalog } from '../data/country_catalog';
import { general_profile } from '../services/general_avatar';
import { level_labels } from '../services/countries';
import DemoVideo from './DemoVideo';
import RetoClip from './RetoClip';
import pkg from '../../package.json';

interface home_page_props {
  on_start_cpu: () => void;
  on_start_versus: () => void;
  /** Abre el modo online (solo si está disponible en este despliegue). */
  on_start_online?: () => void;
  /** Abre el modo historia. */
  on_start_historia?: () => void;
  /** Hay una partida o un despliegue a medias: se ofrece continuar. */
  in_progress: boolean;
  on_continue: () => void;
  /** Abre el tutorial interactivo (partida de práctica). */
  on_start_tour?: () => void;
  /** Contenido extra junto a los botones principales (p. ej. «Instalar aplicación»). */
  extra_actions?: React.ReactNode;
  /** Con el modo online activo: ¿hay sesión? Sin ella solo se ofrece «Iniciar sesión / Registrarte» (y el modo historia). */
  con_sesion?: boolean;
  /** Abre el acceso (iniciar sesión o registrarse). */
  on_login?: () => void;
}

const sample_countries = ['Brazil', 'Japan', 'France', 'Egypt', 'Canada', 'Australia'];

const steps = [
  { n: 1, title: 'Elija al enemigo', text: 'Toque un país en el mapa mundial o diga «Atacar Japón». Cada país tiene su propio general y un nivel de flota: Recluta, Veterano o Élite.' },
  { n: 2, title: 'Despliegue su flota', text: 'Coloque 5 buques (de 5, 4, 3, 3 y 2 casillas) en un tablero de 10×10, o use el despliegue automático. Gire con R, clic derecho o el selector.' },
  { n: 3, title: 'Ataque hasta hundirlos', text: 'Dispare por clic o por voz: «Fuego en B4». Hunda sus 5 buques antes de que el enemigo hunda los suyos.' },
];

const features = [
  { icon: '🌍', title: 'Mapa mundial', text: '177 países con un general distinto cada uno y tres niveles de dificultad.' },
  { icon: '🎙', title: 'Control por voz', text: 'Dé órdenes en español; el cuartel confirma lo que entendió antes de ejecutarlas.' },
  { icon: '🧠', title: 'IA que aprende', text: 'La IA recuerda dónde esconde sus barcos y dónde dispara, y se adapta a usted partida a partida.' },
  { icon: '🚢', title: 'Flota en 3D', text: 'Portaaviones, acorazado, crucero, submarino y destructor; los hundidos arden en llamas.' },
  { icon: '⚡', title: 'Ráfagas', text: 'Gane potenciadores de 3 disparos seguidos hundiendo buques y encadenando aciertos.' },
  { icon: '⚔', title: 'Versus de 2 a 4', text: 'Juegue con amigos en el mismo dispositivo: un tablero rival por turno; gana el último.' },
  { icon: '🎵', title: 'Banda sonora', text: 'Tres temas originales y efectos de combate sintetizados.' },
  { icon: '📱', title: 'En cualquier pantalla', text: 'Diseño adaptable a móvil, con tableros táctiles. Se puede instalar como aplicación.' },
];

const examples = ['Atacar Japón', 'Coloca el portaaviones en B3 horizontal', 'Acomoda el crucero en C4 parado', 'Fuego en C4', 'Mándale a D3', 'Ráfaga', 'Sí · Confirmo · Dale', 'No · Mejor no · Cancelar'];

export default function HomePage({ on_start_cpu, on_start_versus, on_start_online, on_start_historia, in_progress, on_continue, on_start_tour, extra_actions, con_sesion = true, on_login }: home_page_props) {
  // Con el modo online activo y sin sesión, los modos de juego se ocultan y se pide iniciar sesión.
  const pedir_login = on_start_online !== undefined && on_login !== undefined && !con_sesion;
  const generals = sample_countries.map((name_en) => country_catalog.find((c) => c.name_en === name_en)).filter((c) => c !== undefined);

  return (
    <div data-testid="home-page" className="mx-auto flex min-h-screen max-w-5xl flex-col gap-8 p-4 sm:p-6">
      <section className="panel relative overflow-hidden px-5 py-8 text-center sm:px-10 sm:py-12">
        <div aria-hidden className="radar-sweep pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[140%] -translate-x-1/2 -translate-y-1/2 animate-sweep opacity-20" />
        <div className="relative">
          <img src="./favicon.svg" alt="" width={84} height={84} className="mx-auto mb-3" data-testid="home-logo" />
          <h1 className="font-display mt-1 text-5xl font-black uppercase leading-none tracking-wide text-radar-300 [text-shadow:0_2px_0_#06130d,0_0_28px_rgba(74,222,128,0.45)] sm:text-8xl">
            Batalla Naval
          </h1>
          <p className="font-display mt-2 text-lg tracking-wide text-amber-400 sm:text-2xl">Centro de mando: usted da las órdenes.</p>
          <p className="mx-auto mt-4 max-w-xl text-sm text-radar-300/90 sm:text-base">
            Elija un país enemigo, despliegue su flota y ataque con un clic, con el dedo o <b>con su voz en español</b>. El enemigo tiene su propio general y una IA que aprende de cada partida.
          </p>

          {on_start_historia && (
            <div data-testid="home-historia-card" className="mx-auto mt-6 max-w-md rounded border-2 border-amber-400 bg-amber-400/10 p-3 text-center">
              <button type="button" data-testid="home-start-historia" className="btn btn-primary min-h-12 w-full px-6 py-3 text-lg" onClick={on_start_historia}>
                🧭 Modo historia · conquista los mares
              </button>
              <p data-testid="home-historia-registro" className="mt-2 text-xs text-amber-300">
                Regístrate para guardar tu progreso. Compite en el ranking global.
              </p>
            </div>
          )}

          <div className="mt-4 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            {in_progress && (
              <button type="button" data-testid="home-continue" className="btn border-amber-400 px-6 py-3 text-amber-400" onClick={on_continue}>
                ▶ Continuar partida
              </button>
            )}
            {pedir_login ? (
              <button type="button" data-testid="home-login" className="btn btn-primary px-6 py-3" onClick={on_login}>
                🔑 Iniciar sesión / Registrarte
              </button>
            ) : (
              <>
            {on_start_online && (
              <button type="button" data-testid="home-start-online" className="btn btn-primary px-6 py-3" onClick={on_start_online}>
                🌐 Jugar online · reta a tus amigos
              </button>
            )}
            <button type="button" data-testid="home-start-cpu" className={`btn px-6 py-3 ${on_start_online ? '' : 'btn-primary'}`} onClick={on_start_cpu}>
              🤖 Jugar contra la computadora
            </button>
            <button type="button" data-testid="home-start-versus" className="btn px-6 py-3" onClick={on_start_versus}>
              ⚔ Versus · 2 a 4 jugadores
            </button>
              </>
            )}
          </div>
          {on_start_tour && (
            <div className="mt-3 flex justify-center">
              <button type="button" data-testid="home-start-tour" className="btn px-4 py-2" onClick={on_start_tour}>
                ❓ Cómo se juega: pruébelo paso a paso
              </button>
            </div>
          )}
          {extra_actions && <div className="mt-3 flex justify-center">{extra_actions}</div>}
        </div>
      </section>

      <section aria-labelledby="home-video" data-testid="home-demo" className="panel p-3 sm:p-5">
        <h2 id="home-video" className="font-display mb-3 text-2xl tracking-wide text-radar-300">
          Mira una partida
        </h2>
        <DemoVideo on_play={on_start_online ?? on_start_cpu} play_label={on_start_online ? '🌐 Jugar online' : '🤖 Jugar ahora'} />
        <p id="home-demo-texto" className="mt-2 text-xs text-radar-300/80">
          Resumen de 50 segundos con sonido: se elige Brasil, se despliega la flota por clic y por voz, se dispara, se hunde un buque y se gana la batalla. Un narrador explica cada paso (elija su voz debajo del video: 14 acentos de Latinoamérica o España), con efectos y música de fondo; use los controles del video para pausar o subir el volumen. El video no se reproduce solo.</p>
      </section>

      <RetoClip />

      <section aria-labelledby="home-generales">
        <h2 id="home-generales" className="font-display mb-3 text-center text-2xl tracking-wide text-radar-300">
          Un general por país
        </h2>
        <ul data-testid="home-generals" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {generals.map((c) => (
            <li key={c.name_en} className="panel flex flex-col items-center gap-2 p-3 text-center">
              <GeneralAvatar seed={c.name_en} level={c.level} label={`General de ${c.name_es}`} size={84} testid="home-general-avatar" />
              <div className="text-sm font-bold uppercase tracking-wider text-radar-300">{c.name_es}</div>
              <div className="text-xs text-amber-400">
                {'★'.repeat(general_profile(c.name_en, c.level).stars)} {level_labels[c.level]}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-center text-xs text-radar-400">Más estrellas, más peligroso. Los retratos son ficticios.</p>
      </section>

      <section aria-labelledby="home-como" data-testid="home-how-it-works">
        <h2 id="home-como" className="font-display mb-3 text-center text-2xl tracking-wide text-radar-300">
          Cómo se juega
        </h2>
        <ol className="grid gap-3 md:grid-cols-3">
          {steps.map((s) => (
            <li key={s.n} className="panel p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-amber-400 font-bold text-amber-400">{s.n}</span>
                <h3 className="font-bold uppercase tracking-wider text-radar-300">{s.title}</h3>
              </div>
              <p className="mt-2 text-sm text-radar-300/80">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="home-caracteristicas" data-testid="home-features">
        <h2 id="home-caracteristicas" className="font-display mb-3 text-center text-2xl tracking-wide text-radar-300">
          Qué incluye
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <li key={f.title} className="panel p-4">
              <div className="text-2xl" aria-hidden>
                {f.icon}
              </div>
              <h3 className="mt-1 font-bold uppercase tracking-wider text-radar-300">{f.title}</h3>
              <p className="mt-1 text-sm text-radar-300/80">{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel p-4 sm:p-6" aria-labelledby="home-voz">
        <h2 id="home-voz" className="font-display text-2xl tracking-wide text-radar-300">
          Ejemplos de órdenes por voz
        </h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {examples.map((e) => (
            <li key={e} className="rounded border border-radar-600 bg-radar-950/60 px-3 py-1 text-sm text-radar-300">
              «{e}»
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-radar-400">
          La voz funciona en Chrome, Edge y Safari. Si su navegador no la admite, escriba las órdenes en el cuadro de texto: usan el mismo reconocedor.
        </p>
      </section>

      <footer className="pb-6 text-center text-xs text-radar-400">Batalla Naval · {pkg.version} · Miguel Pérez</footer>
    </div>
  );
}
