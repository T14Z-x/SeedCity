export interface SeededRng {
  /** Uniform float in [0, 1) */
  next: () => number;
  /** Uniform float in [min, max) */
  range: (min: number, max: number) => number;
  /** Uniform integer in [min, max] inclusive */
  int: (min: number, max: number) => number;
  /** Returns true with given probability [0, 1] */
  chance: (probability: number) => boolean;
  /** Picks a deterministic item from a non-empty array */
  pick: <T>(items: readonly T[]) => T;
}

/**
 * Mulberry32 deterministic 32-bit PRNG.
 * Identical integer seeds always produce the exact same sequence.
 */
export function createRng(seed: number): SeededRng {
  let state = (Math.floor(seed) >>> 0) || 1;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (min: number, max: number): number => min + (max - min) * next();

  const int = (min: number, max: number): number =>
    Math.floor(range(min, max + 1));

  const chance = (probability: number): boolean => next() < probability;

  const pick = <T>(items: readonly T[]): T => {
    const idx = Math.min(items.length - 1, Math.floor(next() * items.length));
    return items[idx] as T;
  };

  return { next, range, int, chance, pick };
}
