import { useEffect, useRef, useState } from 'react';
import LogoAnimado from './LogoAnimado';
import { transiciones_activas } from '../services/transiciones';

/** Duración de la cobertura (dentro de 300–600 ms). Debe coincidir con `.logo-anim-transicion` en `index.css`. */
export const duracion_transicion_ms = 450;

interface transicion_props {
  /** Cambia cuando cambia la pantalla o el modo principal. */
  clave: string;
  /** Falso en combate o en el modo historia en juego: ahí nunca se cubre la pantalla. */
  activa: boolean;
}

/**
 * Capa decorativa (fija, `pointer-events: none`, `aria-hidden`) que cubre un instante el cambio de pantalla con el logo.
 * No envuelve ni remonta a los hijos de la app: solo se superpone, así que no bloquea clics ni el juego.
 * Apagada con `?test_mode=true` o `?sin_transiciones=1`.
 */
export default function TransicionPantalla({ clave, activa }: transicion_props) {
  const [visible, set_visible] = useState(false);
  const anterior = useRef(clave);
  const temporizador = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (anterior.current === clave) return;
    anterior.current = clave;
    window.clearTimeout(temporizador.current);
    // Si el cambio llega a combate o al modo historia en juego, la capa se retira al instante.
    if (!activa || !transiciones_activas()) {
      set_visible(false);
      return;
    }
    set_visible(true);
    temporizador.current = window.setTimeout(() => set_visible(false), duracion_transicion_ms);
  }, [clave, activa]);

  useEffect(() => () => window.clearTimeout(temporizador.current), []);

  if (!visible) return null;
  return <LogoAnimado key={clave} variante="transicion" pantalla_completa tam={72} />;
}
