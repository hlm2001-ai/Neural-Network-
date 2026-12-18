import { gaussian, mulberry32, shuffleInPlace } from './rng';

/** A labelled 2-D point. Coordinates are in [-1, 1]; label is 0 or 1 (binary classification). */
export interface Point {
  x: number;
  y: number;
  label: 0 | 1;
}

export type DatasetId = 'xor' | 'circle' | 'spiral' | 'moons' | 'gaussian';
export const DATASETS: DatasetId[] = ['xor', 'circle', 'spiral', 'moons', 'gaussian'];

export interface DatasetOptions {
  id: DatasetId;
  n: number;
  noise: number; // 0..0.5, standard deviation of added noise (in coordinate units)
  seed: number;
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

export function generateDataset({ id, n, noise, seed }: DatasetOptions): Point[] {
  const r = mulberry32(seed);
  const pts: Point[] = [];
  const jitter = () => gaussian(r) * noise;
  switch (id) {
    case 'xor':
      for (let i = 0; i < n; i++) {
        let x = r() * 2 - 1, y = r() * 2 - 1;
        // keep a small margin around the axes so the four quadrants are learnable
        x += x > 0 ? 0.05 : -0.05;
        y += y > 0 ? 0.05 : -0.05;
        const label = (x > 0) !== (y > 0) ? 1 : 0;
        pts.push({ x: clamp(x + jitter()), y: clamp(y + jitter()), label });
      }
      break;
    case 'circle':
      for (let i = 0; i < n; i++) {
        const inner = i % 2 === 0;
        const rad = inner ? r() * 0.4 : 0.6 + r() * 0.35;
        const a = r() * Math.PI * 2;
        pts.push({ x: clamp(rad * Math.cos(a) + jitter()), y: clamp(rad * Math.sin(a) + jitter()), label: inner ? 1 : 0 });
      }
      break;
    case 'spiral':
      for (let i = 0; i < n; i++) {
        const label = (i % 2) as 0 | 1;
        const t = (Math.floor(i / 2) / (n / 2)) * 1.75 * Math.PI * 2; // ~1.75 turns
        const rad = (t / (3.5 * Math.PI)) * 0.9;
        const a = t + label * Math.PI;
        pts.push({ x: clamp(rad * Math.cos(a) + jitter()), y: clamp(rad * Math.sin(a) + jitter()), label });
      }
      break;
    case 'moons':
      for (let i = 0; i < n; i++) {
        const label = (i % 2) as 0 | 1;
        const a = r() * Math.PI;
        const x = label === 0 ? Math.cos(a) : 1 - Math.cos(a);
        const y = label === 0 ? Math.sin(a) : 0.5 - Math.sin(a);
        pts.push({ x: clamp((x - 0.5) * 0.8 + jitter()), y: clamp((y - 0.25) * 0.8 + jitter()), label });
      }
      break;
    case 'gaussian':
      for (let i = 0; i < n; i++) {
        const label = (i % 2) as 0 | 1;
        const c = label === 1 ? 0.45 : -0.45;
        pts.push({ x: clamp(c + gaussian(r) * (0.18 + noise)), y: clamp(c + gaussian(r) * (0.18 + noise)), label });
      }
      break;
  }
  return pts;
}

/** Reproducible train/validation split: same points + same seed → same split. */
export function splitDataset(points: Point[], trainRatio: number, seed: number): { train: Point[]; val: Point[] } {
  const idx = shuffleInPlace(points.map((_, i) => i), mulberry32(seed ^ 0x9e3779b9));
  const nTrain = Math.round(points.length * trainRatio);
  return { train: idx.slice(0, nTrain).map((i) => points[i]), val: idx.slice(nTrain).map((i) => points[i]) };
}

// ---------- input features ----------
export type FeatureId = 'x' | 'y' | 'x2' | 'y2' | 'xy' | 'sinx' | 'siny';
export const FEATURES: { id: FeatureId; label: string; fn: (x: number, y: number) => number }[] = [
  { id: 'x', label: 'x₁', fn: (x) => x },
  { id: 'y', label: 'x₂', fn: (_x, y) => y },
  { id: 'x2', label: 'x₁²', fn: (x) => x * x },
  { id: 'y2', label: 'x₂²', fn: (_x, y) => y * y },
  { id: 'xy', label: 'x₁·x₂', fn: (x, y) => x * y },
  { id: 'sinx', label: 'sin(πx₁)', fn: (x) => Math.sin(Math.PI * x) },
  { id: 'siny', label: 'sin(πx₂)', fn: (_x, y) => Math.sin(Math.PI * y) },
];

export function featurize(x: number, y: number, features: FeatureId[]): number[] {
  return features.map((f) => FEATURES.find((d) => d.id === f)!.fn(x, y));
}
