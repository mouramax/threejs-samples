import { mulberry32 } from './rng';

export interface Strike { id: number; time: number; strength: number; site: number; inSet: number }
export const CELERITY = 9;
/** direction the swell travels (unit, xz) */
export const DIR = { x: -0.944, z: -0.33 } as const;

/** Irregular sets, generated on demand from a seed, then a lull. */
export class Sea {
  private rnd = mulberry32(1906);
  readonly crests: Strike[] = [];
  private next = 6.5;
  private id = 0;
  private extend(t: number) {
    while (this.next < t + 40) {
      const n = 3 + Math.floor(this.rnd() * 2);
      for (let i = 0; i < n; i++) {
        const big = i === n - 1;
        this.crests.push({ id: this.id++, time: this.next, strength: big ? 1 : 0.5 + 0.28 * this.rnd() + i * 0.06, site: big ? 0 : (i + Math.floor(this.rnd() * 2)) % 3, inSet: i });
        this.next += 4.6 + this.rnd() * 3;
      }
      this.next += 7 + this.rnd() * 8;
    }
  }
  /** strikes whose crest is on screen at time t, most recent four */
  around(t: number): Strike[] {
    this.extend(t);
    return this.crests.filter((c) => c.time > t - 3.5).slice(0, 4);
  }
  /** the latest `n` strikes that have happened by t */
  past(t: number, n: number): Strike[] {
    this.extend(t);
    return this.crests.filter((c) => c.time <= t).slice(-n);
  }
  phase(t: number): 'set' | 'lull' {
    this.extend(t);
    const near = this.crests.some((c) => c.time > t - 4 && c.time < t + 6);
    return near ? 'set' : 'lull';
  }
}
