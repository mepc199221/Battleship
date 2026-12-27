import GeneralAvatar from '../../components/GeneralAvatar';
import type { friend, friend_status } from './types';

export const status_labels: Record<friend_status, string> = {
  online: 'En línea',
  in_game: 'En partida',
  away: 'Ausente',
  offline: 'Desconectado',
};

const status_dot: Record<friend_status, string> = {
  online: 'bg-radar-400',
  in_game: 'bg-amber-400',
  away: 'bg-radar-600 ring-1 ring-amber-400',
  offline: 'bg-radar-700',
};

export function StatusBadge({ status }: { status: friend_status }) {
  return (
    <span data-testid="friend-status" data-status={status} className="inline-flex items-center gap-1.5 text-xs text-radar-300">
      <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 rounded-full ${status_dot[status]}`} />
      {status_labels[status]}
    </span>
  );
}

interface friend_row_props {
  friend: friend;
  /** `null` = sin tiempo real: no se muestra estado. */
  status: friend_status | null;
  can_challenge: boolean;
  on_challenge: () => void;
  on_remove: () => void;
  on_block: () => void;
  busy: boolean;
}

export default function FriendRow({ friend, status, can_challenge, on_challenge, on_remove, on_block, busy }: friend_row_props) {
  return (
    <li data-testid="friend-row" data-user={friend.user_id} className="panel flex flex-wrap items-center gap-3 p-3">
      <GeneralAvatar seed={friend.general_seed} level={1} label={`General de ${friend.nickname}`} size={44} testid="friend-avatar" />
      <div className="min-w-0 flex-1">
        <div data-testid="friend-nickname" className="truncate text-sm font-bold uppercase tracking-wider text-radar-300">
          {friend.nickname}
        </div>
        {status && <StatusBadge status={status} />}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-testid="friend-challenge"
          className="btn"
          disabled={!can_challenge || busy}
          title={can_challenge ? 'Retar a una partida' : 'Solo puedes retar a quien está disponible'}
          onClick={on_challenge}
        >
          Retar
        </button>
        <button type="button" data-testid="friend-remove" className="btn" disabled={busy} onClick={on_remove}>
          Eliminar
        </button>
        <button type="button" data-testid="friend-block" className="btn btn-danger" disabled={busy} onClick={on_block}>
          Bloquear
        </button>
      </div>
    </li>
  );
}
