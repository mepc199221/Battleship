import GeneralAvatar from './GeneralAvatar';
import { country_catalog } from '../data/country_catalog';
import { general_profile } from '../services/general_avatar';
import { useIdioma, useT } from '../i18n/contexto';
import SelectorIdioma from '../i18n/SelectorIdioma';
import type { clave_sin_params } from '../i18n/traducir';
import { url_publica } from '../services/url_publica';
import DemoVideo from './DemoVideo';
import ClipsCarrusel from './ClipsCarrusel';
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

const steps: { n: number; title: clave_sin_params; text: clave_sin_params }[] = [
  { n: 1, title: 'home.como.paso1_titulo', text: 'home.como.paso1_texto' },
  { n: 2, title: 'home.como.paso2_titulo', text: 'home.como.paso2_texto' },
  { n: 3, title: 'home.como.paso3_titulo', text: 'home.como.paso3_texto' },
];

const features: { icon: string; title: clave_sin_params; text: clave_sin_params }[] = [
  { icon: '🌍', title: 'home.incluye.mapa_titulo', text: 'home.incluye.mapa_texto' },
  { icon: '🎙', title: 'home.incluye.voz_titulo', text: 'home.incluye.voz_texto' },
  { icon: '🧠', title: 'home.incluye.ia_titulo', text: 'home.incluye.ia_texto' },
  { icon: '🚢', title: 'home.incluye.flota_titulo', text: 'home.incluye.flota_texto' },
  { icon: '⚡', title: 'home.incluye.rafagas_titulo', text: 'home.incluye.rafagas_texto' },
  { icon: '⚔', title: 'home.incluye.versus_titulo', text: 'home.incluye.versus_texto' },
  { icon: '🎵', title: 'home.incluye.musica_titulo', text: 'home.incluye.musica_texto' },
  { icon: '📱', title: 'home.incluye.pantalla_titulo', text: 'home.incluye.pantalla_texto' },
];

const level_keys = { 1: 'comun.nivel_1', 2: 'comun.nivel_2', 3: 'comun.nivel_3' } as const;

/** Lo que hay que decir: el reconocedor de voz solo entiende español por ahora, así que los ejemplos no se traducen. */
const examples = ['Atacar Japón', 'Coloca el portaaviones en B3 horizontal', 'Acomoda el crucero en C4 parado', 'Fuego en C4', 'Mándale a D3', 'Ráfaga', 'Sí · Confirmo · Dale', 'No · Mejor no · Cancelar'];

export default function HomePage({ on_start_cpu, on_start_versus, on_start_online, on_start_historia, in_progress, on_continue, on_start_tour, extra_actions, con_sesion = true, on_login }: home_page_props) {
  const { t } = useT();
  const { idioma } = useIdioma();
  // Con el modo online activo y sin sesión, los modos de juego se ocultan y se pide iniciar sesión.
  const pedir_login = on_start_online !== undefined && on_login !== undefined && !con_sesion;
  const generals = sample_countries.map((name_en) => country_catalog.find((c) => c.name_en === name_en)).filter((c) => c !== undefined);

  return (
    <div data-testid="home-page" className="mx-auto flex min-h-screen max-w-5xl flex-col gap-8 p-4 sm:p-6">
      <section className="panel relative overflow-hidden px-5 py-8 text-center sm:px-10 sm:py-12">
        <div aria-hidden className="radar-sweep pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[140%] -translate-x-1/2 -translate-y-1/2 animate-sweep opacity-20" />
        <div className="relative">
          <div className="absolute right-0 top-0">
            <SelectorIdioma />
          </div>
          <img src={url_publica('favicon.svg')} alt="" width={84} height={84} className="mx-auto mb-3 mt-10 sm:mt-0" data-testid="home-logo" />
          <h1 className="font-display mt-1 text-5xl font-black uppercase leading-none tracking-wide text-radar-300 [text-shadow:0_2px_0_#06130d,0_0_28px_rgba(74,222,128,0.45)] sm:text-8xl">
            Batalla Naval
          </h1>
          <p className="font-display mt-2 text-lg tracking-wide text-amber-400 sm:text-2xl">{t('home.lema')}</p>
          <p className="mx-auto mt-4 max-w-xl text-sm text-radar-300/90 sm:text-base">
            {t('home.intro_antes')}
            <b>{t('home.intro_voz')}</b>
            {t('home.intro_despues')}
          </p>

          {on_start_historia && (
            <div data-testid="home-historia-card" className="mx-auto mt-6 max-w-md rounded border-2 border-amber-400 bg-amber-400/10 p-3 text-center">
              <button type="button" data-testid="home-start-historia" className="btn btn-primary min-h-12 w-full px-6 py-3 text-lg" onClick={on_start_historia}>
                {t('home.historia.boton')}
              </button>
              <p data-testid="home-historia-registro" className="mt-2 text-xs text-amber-300">
                {t('home.historia.registro')}
              </p>
            </div>
          )}

          <div className="mt-4 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            {in_progress && (
              <button type="button" data-testid="home-continue" className="btn border-amber-400 px-6 py-3 text-amber-400" onClick={on_continue}>
                {t('home.boton.continuar')}
              </button>
            )}
            {pedir_login ? (
              <button type="button" data-testid="home-login" className="btn btn-primary px-6 py-3" onClick={on_login}>
                {t('home.login')}
              </button>
            ) : (
              <>
            {on_start_online && (
              <button type="button" data-testid="home-start-online" className="btn btn-primary px-6 py-3" onClick={on_start_online}>
                {t('home.boton.online')}
              </button>
            )}
            <button type="button" data-testid="home-start-cpu" className={`btn px-6 py-3 ${on_start_online ? '' : 'btn-primary'}`} onClick={on_start_cpu}>
              {t('home.boton.cpu')}
            </button>
            <button type="button" data-testid="home-start-versus" className="btn px-6 py-3" onClick={on_start_versus}>
              {t('home.boton.versus')}
            </button>
              </>
            )}
          </div>
          {on_start_tour && (
            <div className="mt-3 flex justify-center">
              <button type="button" data-testid="home-start-tour" className="btn px-4 py-2" onClick={on_start_tour}>
                {t('home.boton.tutorial')}
              </button>
            </div>
          )}
          {extra_actions && <div className="mt-3 flex justify-center">{extra_actions}</div>}
        </div>
      </section>

      <section aria-labelledby="home-video" data-testid="home-demo" className="panel p-3 sm:p-5">
        <h2 id="home-video" className="font-display mb-3 text-2xl tracking-wide text-radar-300">
          {t('home.demo.titulo')}
        </h2>
        <DemoVideo on_play={on_start_online ?? on_start_cpu} play_label={on_start_online ? t('home.demo.jugar_online') : t('home.demo.jugar_ahora')} />
        <p id="home-demo-texto" className="mt-2 text-xs text-radar-300/80">
          {t('home.demo.texto')}</p>
      </section>

      <ClipsCarrusel />

      <section aria-labelledby="home-generales">
        <h2 id="home-generales" className="font-display mb-3 text-center text-2xl tracking-wide text-radar-300">
          {t('home.generales.titulo')}
        </h2>
        <ul data-testid="home-generals" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {generals.map((c) => (
            <li key={c.name_en} className="panel flex flex-col items-center gap-2 p-3 text-center">
              <GeneralAvatar seed={c.name_en} level={c.level} label={t('home.generales.etiqueta', { pais: idioma === 'en' ? c.name_en : c.name_es })} size={84} testid="home-general-avatar" />
              <div className="text-sm font-bold uppercase tracking-wider text-radar-300">{idioma === 'en' ? c.name_en : c.name_es}</div>
              <div className="text-xs text-amber-400">
                {'★'.repeat(general_profile(c.name_en, c.level).stars)} {t(level_keys[c.level])}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-center text-xs text-radar-400">{t('home.generales.nota')}</p>
      </section>

      <section aria-labelledby="home-como" data-testid="home-how-it-works">
        <h2 id="home-como" className="font-display mb-3 text-center text-2xl tracking-wide text-radar-300">
          {t('home.como.titulo')}
        </h2>
        <ol className="grid gap-3 md:grid-cols-3">
          {steps.map((s) => (
            <li key={s.n} className="panel p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-amber-400 font-bold text-amber-400">{s.n}</span>
                <h3 className="font-bold uppercase tracking-wider text-radar-300">{t(s.title)}</h3>
              </div>
              <p className="mt-2 text-sm text-radar-300/80">{t(s.text)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="home-caracteristicas" data-testid="home-features">
        <h2 id="home-caracteristicas" className="font-display mb-3 text-center text-2xl tracking-wide text-radar-300">
          {t('home.incluye.titulo')}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <li key={f.title} className="panel p-4">
              <div className="text-2xl" aria-hidden>
                {f.icon}
              </div>
              <h3 className="mt-1 font-bold uppercase tracking-wider text-radar-300">{t(f.title)}</h3>
              <p className="mt-1 text-sm text-radar-300/80">{t(f.text)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel p-4 sm:p-6" aria-labelledby="home-voz">
        <h2 id="home-voz" className="font-display text-2xl tracking-wide text-radar-300">
          {t('home.voz.titulo')}
        </h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {examples.map((e) => (
            <li key={e} className="rounded border border-radar-600 bg-radar-950/60 px-3 py-1 text-sm text-radar-300">
              «{e}»
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-radar-400">
          {t('home.voz.nota')}
        </p>
      </section>

      <footer className="pb-6 text-center text-xs text-radar-400">{t('home.pie', { version: pkg.version })}</footer>
    </div>
  );
}
