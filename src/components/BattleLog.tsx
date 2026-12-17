import { useEffect, useRef } from 'react';
import type { log_entry, log_kind } from '../engine/types';

interface battle_log_props {
  entries: log_entry[];
}

const kind_classes: Record<log_kind, string> = {
  system: 'text-amber-400',
  voice: 'text-sky-300',
  player: 'text-radar-300',
  enemy: 'text-alert-400',
};

const kind_tags: Record<log_kind, string> = {
  system: 'HQ',
  voice: 'VOZ',
  player: 'ATQ',
  enemy: 'ENM',
};

export function format_time(epoch_ms: number): string {
  return new Date(epoch_ms).toLocaleTimeString('es-ES', { hour12: false });
}

export default function BattleLog({ entries }: battle_log_props) {
  const end_ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = end_ref.current?.parentElement;
    if (container) container.scrollTop = container.scrollHeight;
  }, [entries.length]);

  return (
    <section className="panel flex min-h-0 flex-col">
      <div className="panel-title">Registro de radio</div>
      <div data-testid="battle-log" role="log" aria-live="polite" className="h-64 space-y-1 overflow-y-auto p-3 text-xs lg:h-80">
        {entries.map((entry) => (
          <div key={entry.id} data-testid="log-entry" data-kind={entry.kind} className={kind_classes[entry.kind]}>
            <span className="text-radar-400/70">[{format_time(entry.at)}]</span> <b>{kind_tags[entry.kind]}</b> {entry.text}
          </div>
        ))}
        <div ref={end_ref} />
      </div>
    </section>
  );
}
