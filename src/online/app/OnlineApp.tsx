/**
 * Modo online completo: acceso (usuario y clave) → menú → amigos, salas, ranking, historial y perfil.
 * Se carga de forma diferida desde `App.tsx` solo si el interruptor online está activo; el juego local no lo importa.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountButton, AuthGate, AuthProvider, ProfilePage, use_session } from '../auth';
import { get_access_token } from '../http';
import { create_chat_client } from '../chat';
import { FriendsPage, InvitePage, create_presence_tracker, friend_error_message, get_friends, pending_invite } from '../friends';
import type { presence_source } from '../friends';
import { ArtefactosPage, get_saldo, moneda, textos_artefactos, textos_sala } from '../artefactos';
import { MatchHistoryPage, MyRecord, RankingPage, type ranking_tab } from '../ranking';
import { RoomsScreen, create_room_client, error_message as room_error_message } from '../rooms';
import RulesBadge from '../rooms/RulesBadge';
import RulesSelector from '../rooms/RulesSelector';
import type { room_rules } from '../rooms/types';
import { jwt_subject, get_online_runtime } from './runtime';
import { push_route, type online_route } from './online_routes';
import type { sim_challenge } from './sim_backend';

type view = { name: 'menu' } | { name: 'friends' } | { name: 'rooms'; code: string | null; nonce: number } | { name: 'ranking'; tab?: ranking_tab } | { name: 'history' } | { name: 'record' } | { name: 'profile' } | { name: 'artifacts'; tab?: 'partidas'; recarga?: string } | { name: 'invite'; code: string };

export interface online_app_props {
  /** Sale del modo online (vuelve al juego local). */
  on_exit: () => void;
  /** Ruta de entrada (`/sala/<código>` o `/invitar/<código>`). */
  initial_route?: online_route | null;
  /** Abre directamente el ranking en esta pestaña (p. ej. «Global» desde el modo historia). */
  initial_ranking_tab?: ranking_tab;
  /** Abre directamente la tienda e inventario de artefactos (desde el menú de opciones). */
  initial_artefactos?: boolean;
  /** Se llama cuando hay una sesión activa (al terminar el acceso): el modo historia lo usa para volver con la cuenta ya iniciada. */
  on_signed_in?: () => void;
}

export default function OnlineApp(props: online_app_props) {
  return (
    <AuthProvider>
      <section data-testid="online-app" className="mx-auto w-full max-w-3xl space-y-3">
        <Shell {...props} />
      </section>
    </AuthProvider>
  );
}

function initial_view(route: online_route | null | undefined, tab?: ranking_tab, artefactos?: boolean): view {
  if (route?.kind === 'room') return { name: 'rooms', code: route.code, nonce: 0 };
  if (route?.kind === 'invite') return { name: 'invite', code: route.code };
  if (route?.kind === 'recarga') return { name: 'artifacts', recarga: route.ref };
  if (artefactos) return { name: 'artifacts' };
  if (tab) return { name: 'ranking', tab };
  return { name: 'menu' };
}

function Shell({ on_exit, initial_route, initial_ranking_tab, initial_artefactos, on_signed_in }: online_app_props) {
  const session = use_session();
  const [view, set_view] = useState<view>(() => initial_view(initial_route, initial_ranking_tab, initial_artefactos));
  const [login_requested, set_login_requested] = useState(false);
  const leave = () => {
    push_route(null);
    on_exit();
  };

  // Acceso pedido desde otro modo (historia): al haber sesión se avisa para volver allí.
  const signed_in_cb = useRef(on_signed_in);
  signed_in_cb.current = on_signed_in;
  useEffect(() => {
    if (session.status === 'listo') signed_in_cb.current?.();
  }, [session.status]);

  // Invitación abierta sin sesión: tras iniciar sesión se retoma (`pending_invite`).
  useEffect(() => {
    if (session.status !== 'listo' || view.name === 'invite') return;
    const pending = pending_invite.read();
    if (pending && initial_route?.kind === 'invite') set_view({ name: 'invite', code: pending });
  }, [session.status, view.name, initial_route]);

  const bar = (
    <header data-testid="online-bar" className="panel flex flex-wrap items-center justify-between gap-2 p-2">
      <h2 className="text-sm uppercase tracking-[0.25em] text-radar-400">Modo online</h2>
      <div className="flex items-center gap-2">
        <AccountButton on_click={() => set_view(session.status === 'listo' ? { name: 'profile' } : { name: 'menu' })} />
        <button type="button" data-testid="online-exit" className="btn" onClick={leave}>
          Salir del modo online
        </button>
      </div>
    </header>
  );

  // Invitación sin sesión: se explica y se pide iniciar sesión sin perder el código.
  if (view.name === 'invite' && session.status === 'anonimo' && !login_requested) {
    return (
      <>
        {bar}
        <InvitePage code={view.code} signed_in={false} on_login_required={() => set_login_requested(true)} on_done={() => set_view({ name: 'menu' })} />
      </>
    );
  }

  return (
    <>
      {bar}
      <AuthGate on_cancel={leave}>
        <Signed view={view} set_view={set_view} leave={leave} />
      </AuthGate>
    </>
  );
}

function Signed({ view, set_view, leave }: { view: view; set_view: (v: view) => void; leave: () => void }) {
  const session = use_session();
  const runtime = useMemo(get_online_runtime, []);
  const directory = useRef(new Map<string, string>());
  const [incoming, set_incoming] = useState(0);
  const [challenges, set_challenges] = useState<sim_challenge[]>([]);
  const [notice, set_notice] = useState<string | null>(null);
  const [challenging, set_challenging] = useState(false);
  const [challenge_rules, set_challenge_rules] = useState<room_rules>('clasica');
  const [in_room, set_in_room] = useState(false);
  const [balance, set_balance] = useState<number | null>(null);
  const me = session.usuario ?? 'usted';

  const client = useMemo(
    () => create_room_client(undefined, () => ({ me_nickname: me, nickname_of: (id) => directory.current.get(id) })),
    [me],
  );
  const chat = useMemo(() => create_chat_client(), []);

  const load_directory = useCallback(async () => {
    try {
      const overview = await get_friends();
      for (const f of [...overview.friends, ...overview.incoming.map((r) => r.user), ...overview.outgoing.map((r) => r.user)]) directory.current.set(f.user_id, f.nickname);
      set_incoming(overview.incoming.length);
      return overview.friends.map((f) => f.user_id);
    } catch {
      return [];
    }
  }, []);

  // Presencia (publicar mi estado y ver el de mis amigos) y avisos de reto.
  const token = get_access_token();
  const presence = useMemo<presence_source & { refresh?: () => void }>(
    () => runtime.make_presence({ access_token: token, user_id: jwt_subject(token) }, load_directory),
    [runtime, token, load_directory],
  );
  const room_events = useMemo(() => runtime.make_events({ access_token: token, user_id: jwt_subject(token) }), [runtime, token]);
  const tracker = useMemo(() => create_presence_tracker(presence), [presence]);
  useEffect(() => {
    tracker.start();
    const on_visibility = () => tracker.set_visible(document.visibilityState !== 'hidden');
    const on_activity = () => tracker.activity();
    document.addEventListener('visibilitychange', on_visibility);
    for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, on_activity);
    return () => {
      document.removeEventListener('visibilitychange', on_visibility);
      for (const ev of ['pointerdown', 'keydown']) window.removeEventListener(ev, on_activity);
      tracker.stop();
    };
  }, [tracker]);
  useEffect(() => tracker.set_in_game(view.name === 'rooms' && in_room), [tracker, view.name, in_room]);

  // Saldo de Anclas en el menú (solo del propio usuario); si la tienda no está disponible, el botón sigue sin saldo.
  useEffect(() => {
    if (view.name !== 'menu') return;
    let vivo = true;
    get_saldo().then((s) => vivo && set_balance(s.balance)).catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [view.name]);

  useEffect(() => {
    void load_directory();
  }, [load_directory, view.name]);

  useEffect(() => {
    const source = runtime.make_challenges({ access_token: token, user_id: jwt_subject(token) }, (id) => directory.current.get(id));
    if (!source) return;
    return source.subscribe((c) => set_challenges((list) => (list.some((x) => x.code === c.code) ? list : [...list, c])));
  }, [runtime, token]);

  const open_room = (code: string | null) => {
    if (code) {
      set_challenges((list) => list.filter((c) => c.code !== code));
      push_route({ kind: 'room', code }); // RoomsScreen solo avisa de los cambios internos de sala
      set_in_room(true);
    }
    set_view({ name: 'rooms', code, nonce: Date.now() });
  };

  async function challenge(friend_id: string) {
    set_challenging(true);
    set_notice(null);
    try {
      const { code } = await client.challenge(friend_id, challenge_rules === 'artefactos' ? challenge_rules : undefined);
      open_room(code);
    } catch (e) {
      set_notice(friend_error_message(e) === 'No pudimos completar la acción. Inténtalo de nuevo' ? room_error_message(e) : friend_error_message(e));
    } finally {
      set_challenging(false);
    }
  }

  const banner = challenges.length > 0 && (
    <ul data-testid="challenge-banners" aria-live="polite" className="space-y-2">
      {challenges.map((c) => (
        <li key={c.code} data-testid="challenge-banner" data-code={c.code} className="panel flex flex-wrap items-center justify-between gap-2 border-amber-400 p-3 text-sm">
          <span>
            <b className="text-amber-400">{c.from_nickname}</b> te reta a una batalla
            {c.rules === 'artefactos' ? (
              <>
                {' '}
                <RulesBadge rules={c.rules} testid="challenge-rules" />
              </>
            ) : null}
            .
          </span>
          <span className="flex gap-2">
            <button type="button" data-testid="challenge-accept" className="btn" onClick={() => open_room(c.code)}>
              Aceptar
            </button>
            <button type="button" data-testid="challenge-dismiss" className="btn" onClick={() => set_challenges((list) => list.filter((x) => x.code !== c.code))}>
              Ahora no
            </button>
          </span>
        </li>
      ))}
    </ul>
  );

  const back = () => {
    push_route(null);
    set_view({ name: 'menu' });
  };

  let body;
  switch (view.name) {
    case 'rooms':
      body = (
        <RoomsScreen
          key={view.nonce}
          client={client}
          chat={chat}
          events={room_events}
          initial_code={view.code}
          on_navigate={(code) => {
            push_route(code ? { kind: 'room', code } : null);
            set_in_room(code !== null);
          }}
          on_exit={back}
          on_view_ranking={() => {
            push_route(null);
            set_in_room(false);
            set_view({ name: 'ranking' });
          }}
          on_view_record={() => {
            push_route(null);
            set_in_room(false);
            set_view({ name: 'record' });
          }}
          on_view_artifacts={() => {
            push_route(null);
            set_in_room(false);
            set_view({ name: 'artifacts', tab: 'partidas' });
          }}
        />
      );
      break;
    case 'friends':
      body = (
        <>
          {challenging && (
            <p data-testid="challenge-creating" role="status" className="panel p-2 text-center text-sm text-amber-400">
              Creando la sala del reto…
            </p>
          )}
          {notice && (
            <p data-testid="online-notice" role="alert" className="panel border-alert-500 p-2 text-sm text-alert-400">
              {notice}
            </p>
          )}
          <div data-testid="challenge-rules-box" className="panel p-3">
            <RulesSelector value={challenge_rules} on_change={set_challenge_rules} testid_prefix="challenge" legend={textos_sala.regla.reto} disabled={challenging} />
          </div>
          <FriendsPage presence={presence} on_challenge={(id) => void challenge(id)} on_back={back} />
        </>
      );
      break;
    case 'ranking':
      body = <RankingPage key={view.tab ?? 'amigos'} initial_tab={view.tab} my_user_id={undefined} on_back={back} on_history={() => set_view({ name: 'history' })} on_add_friends={() => set_view({ name: 'friends' })} />;
      break;
    case 'record':
      body = <MyRecord on_back={back} on_ranking={() => set_view({ name: 'ranking' })} />;
      break;
    case 'history':
      body = <MatchHistoryPage on_back={back} />;
      break;
    case 'artifacts':
      body = <ArtefactosPage key={view.tab ?? 'tienda'} on_back={back} on_balance={set_balance} initial_tab={view.tab} recarga_ref={view.recarga} />;
      break;
    case 'profile':
      body = <ProfilePage on_close={back} />;
      break;
    case 'invite':
      body = <InvitePage code={view.code} signed_in on_login_required={back} on_done={back} />;
      break;
    default:
      body = (
        <nav data-testid="online-menu" aria-label="Menú online" className="panel space-y-3 p-3">
          <p data-testid="online-welcome" className="text-sm text-radar-300">
            Bienvenido, <b className="text-amber-400">{me}</b>. Elija una opción, General.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" data-testid="online-menu-play" className="btn py-3" onClick={() => open_room(null)}>
              ⚓ Jugar · salas
            </button>
            <button type="button" data-testid="online-menu-friends" className="btn py-3" onClick={() => set_view({ name: 'friends' })}>
              👥 Amigos{incoming > 0 ? <span data-testid="online-friends-badge" className="ml-2 rounded bg-amber-400 px-1.5 text-xs text-black">{incoming}</span> : null}
            </button>
            <button type="button" data-testid="online-menu-ranking" className="btn py-3" onClick={() => set_view({ name: 'ranking' })}>
              🏆 Ranking
            </button>
            <button type="button" data-testid="online-menu-record" className="btn py-3" onClick={() => set_view({ name: 'record' })}>
              ⭐ Mi récord
            </button>
            <button type="button" data-testid="online-menu-history" className="btn py-3" onClick={() => set_view({ name: 'history' })}>
              📜 Historial
            </button>
            <button type="button" data-testid="online-menu-artifacts" className="btn py-3 sm:col-span-2" onClick={() => set_view({ name: 'artifacts' })}>
              {moneda.simbolo} {textos_artefactos.menu.boton}
              {balance !== null && (
                <span data-testid="online-menu-balance" className="ml-2 rounded border border-amber-400 px-1.5 text-xs text-amber-400">
                  {balance} {moneda.simbolo}
                  <span className="sr-only"> {balance === 1 ? moneda.uno : moneda.otros}</span>
                </span>
              )}
            </button>
            <button type="button" data-testid="online-menu-profile" className="btn py-3 sm:col-span-2" onClick={() => set_view({ name: 'profile' })}>
              🎖 Mi perfil
            </button>
          </div>
          <button type="button" data-testid="online-menu-exit" className="btn btn-danger w-full" onClick={leave}>
            Volver al juego local
          </button>
        </nav>
      );
  }

  return (
    <div data-testid="online-view" data-view={view.name} className="space-y-3">
      {banner}
      {body}
    </div>
  );
}
