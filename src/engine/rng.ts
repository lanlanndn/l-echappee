// Hasard déterministe (mulberry32). L'état du générateur vit dans GameState.rng,
// ce qui permet de rejouer une partie à l'identique et de tester le moteur.

export interface RngHolder {
  rng: number;
}

export function next(h: RngHolder): number {
  let t = (h.rng = (h.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function int(h: RngHolder, min: number, max: number): number {
  return min + Math.floor(next(h) * (max - min + 1));
}

export function die(h: RngHolder): number {
  return int(h, 1, 6);
}

export function gauss(h: RngHolder): number {
  const u = Math.max(next(h), 1e-9);
  const v = next(h);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function shuffle<T>(h: RngHolder, arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(next(h) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pick<T>(h: RngHolder, arr: T[]): T {
  return arr[Math.floor(next(h) * arr.length)];
}
