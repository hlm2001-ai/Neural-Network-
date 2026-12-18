/**
 * One Euro Filter (Casiez, Roussel & Vogel, CHI 2012): adaptive low-pass filter that removes
 * jitter when the hand is still, but follows quickly when it moves (little lag).
 */
class LowPass {
  private y: number | null = null;
  filter(x: number, alpha: number): number {
    this.y = this.y === null ? x : alpha * x + (1 - alpha) * this.y;
    return this.y;
  }
  last() { return this.y; }
  reset() { this.y = null; }
}

const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuro {
  private x = new LowPass();
  private dx = new LowPass();
  private tPrev: number | null = null;
  constructor(public minCutoff = 1.2, public beta = 0.02, public dCutoff = 1.0) {}

  filter(value: number, tMs: number): number {
    if (this.tPrev === null) {
      this.tPrev = tMs;
      return this.x.filter(value, 1);
    }
    const dt = Math.max(1e-3, (tMs - this.tPrev) / 1000);
    this.tPrev = tMs;
    const prev = this.x.last() ?? value;
    const edx = this.dx.filter((value - prev) / dt, alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.x.filter(value, alpha(cutoff, dt));
  }

  reset() {
    this.x.reset();
    this.dx.reset();
    this.tPrev = null;
  }
}

/** Filters a 2-D point. */
export class OneEuro2D {
  private fx: OneEuro;
  private fy: OneEuro;
  constructor(minCutoff = 1.2, beta = 0.02) {
    this.fx = new OneEuro(minCutoff, beta);
    this.fy = new OneEuro(minCutoff, beta);
  }
  filter(x: number, y: number, t: number): [number, number] {
    return [this.fx.filter(x, t), this.fy.filter(y, t)];
  }
  reset() { this.fx.reset(); this.fy.reset(); }
}
