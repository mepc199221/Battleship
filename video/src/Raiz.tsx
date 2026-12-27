import { Composition } from 'remotion';
import plan_json from '../public/generado/plan.json';
import { Partida } from './Partida';
import type { Plan } from './tipos';

const plan = plan_json as unknown as Plan;

export const Raiz = () => (
  <Composition id="Partida" component={Partida} durationInFrames={plan.frames} fps={plan.fps} width={plan.ancho} height={plan.alto} defaultProps={{ plan, audio: 'generado/mezcla.wav' }} />
);
