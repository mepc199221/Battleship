export interface rng {
  /** Número en [0, 1). */
  next: () => number;
  /** Entero en [0, max). */
  next_int: (max: number) => number;
  /** Estado interno actual (permite persistir la semilla de forma pura). */
  state: () => number;
}

/** Generador determinista mulberry32. */
export function create_rng(seed: number): rng {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    next_int: (max: number) => Math.floor(next() * max),
    state: () => s,
  };
}

export function random_seed(): number {
  return Math.floor(Math.random() * 0xffffffff);
}

export function shuffle<T>(items: readonly T[], rng: rng): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rng.next_int(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
