import { Composition } from 'remotion';
import plan_json from '../public/generado/plan.json';
import { Partida } from './Partida';
import type { Plan } from './tipos';
import { Historia, type PlanH } from './Historia';
import { Vertical, type PlanV } from './Vertical';

const plan = plan_json as unknown as Plan;

export const Raiz = () => (
  <>
  <Composition id="Partida" component={Partida} durationInFrames={plan.frames} fps={plan.fps} width={plan.ancho} height={plan.alto} defaultProps={{ plan, audio: 'generado/mezcla.wav' }} />
  {/* Clip vertical 9:16: el plan llega por --props (generado/props_vertical.json) */}
  <Composition
    id="Vertical"
    component={Vertical as unknown as React.FC<Record<string, unknown>>}
    durationInFrames={30}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={{ plan: { fps: 30, frames: 30 } as unknown as PlanV, audio: 'generado/mezcla_vertical.wav' }}
    calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, (props.plan as PlanV).frames) })}
  />
  {/* Clip 2 «Reto: Modo historia» 9:16: el plan llega por --props (generado/props_historia.json) */}
  <Composition
    id="Historia"
    component={Historia as unknown as React.FC<Record<string, unknown>>}
    durationInFrames={30}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={{ plan: { fps: 30, frames: 30 } as unknown as PlanH, audio: 'generado/base_historia.wav' }}
    calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, (props.plan as PlanH).frames) })}
  />
  </>
);
