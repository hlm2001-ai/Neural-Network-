export const FPS = 60;
export const W = 1080;
export const H = 1920;
export const DURATION = 2700; // 45 s

// Music is 90 BPM → one beat = 40 frames exactly. Scene cuts land on beats.
export const BEAT = 40;

export const SC = {
  hook: [0, 240],
  tok: [240, 600],
  emb: [600, 960],
  att: [960, 1440],
  pred: [1440, 2040],
  reveal: [2040, 2400],
  brand: [2400, 2700],
} as const;

// World layout (the whole film is one continuous space, stacked vertically).
export const Y = {
  tok: 0,
  emb: -16,
  att: -32,
  layer0: -39.5,
  layerGap: 2.6,
  layers: 6,
  pred: -68,
};
export const PANEL_Z = 12;

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t: number) => t * t * t;
export const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
export const easeOutBack = (t: number) => {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** eased progress of frame f inside [a,b] */
export const prog = (f: number, a: number, b: number, ease: (t: number) => number = easeInOutCubic) =>
  ease(clamp((f - a) / (b - a)));

/** visibility window with soft in/out */
export const win = (f: number, a: number, b: number, fin = 20, fout = 20) =>
  Math.min(smooth(clamp((f - a) / fin)), smooth(clamp((b - f) / fout)));

/** deterministic PRNG */
export const rng = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** sum of decaying pulses triggered at given frames */
export const pulses = (f: number, at: number[], decay = 24) =>
  at.reduce((acc, a) => (f >= a ? acc + Math.exp(-(f - a) / decay) : acc), 0);
