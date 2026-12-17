export interface pending_order {
  kind: 'fire' | 'place';
  /** Lo que el reconocedor escuchó, tal cual. */
  heard: string;
  /** Resumen de lo que se va a ejecutar: "Fuego en B4", "Portaaviones en B3 · horizontal". */
  summary: string;
}

interface pending_order_props {
  order: pending_order;
  seconds_left: number;
  on_confirm: () => void;
  on_cancel: () => void;
}

/** Mensaje de confirmación de una orden por voz: repite lo escuchado y pide ejecutar o cancelar. */
export default function PendingOrder({ order, seconds_left, on_confirm, on_cancel }: pending_order_props) {
  return (
    <section
      data-testid="pending-order"
      data-kind={order.kind}
      role="alertdialog"
      aria-label="Confirmación de orden"
      className="panel flex flex-wrap items-center gap-3 border-amber-400 px-3 py-2 text-sm"
    >
      <div className="min-w-0 flex-1">
        <div className="text-xs text-radar-400">
          Escuché: <i data-testid="pending-heard">«{order.heard}»</i>
        </div>
        <div data-testid="pending-summary" className="font-bold uppercase tracking-wider text-amber-400">
          {order.summary} — ¿Confirma, General?
        </div>
        <div className="text-xs text-radar-400">Diga «sí» o «confirmo» para ejecutar, «no» o «cancelar» para anular. Caduca en {seconds_left} s.</div>
      </div>
      <button type="button" data-testid="pending-confirm" className="btn" onClick={on_confirm}>
        Ejecutar (sí)
      </button>
      <button type="button" data-testid="pending-cancel" className="btn btn-danger" onClick={on_cancel}>
        Cancelar (no)
      </button>
    </section>
  );
}
