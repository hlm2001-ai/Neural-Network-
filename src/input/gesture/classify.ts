/**
 * Pure, testable hand-pose classification from MediaPipe's 21 hand landmarks.
 * Landmark indices: 0 wrist · thumb 1–4 · index 5–8 · middle 9–12 · ring 13–16 · pinky 17–20.
 * All measures are ratios to the palm size, so they do not depend on distance to the camera.
 */
export interface Pt { x: number; y: number; z: number }

export type Pose = 'open' | 'point' | 'pinch' | 'fist' | 'none';

export interface PinchThresholds { enter: number; exit: number }
export const DEFAULT_PINCH: PinchThresholds = { enter: 0.32, exit: 0.46 };

const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export const palmSize = (l: Pt[]) => d(l[0], l[9]) || 1e-6;

const FINGERS = [
  { mcp: 5, pip: 6, tip: 8 },
  { mcp: 9, pip: 10, tip: 12 },
  { mcp: 13, pip: 14, tip: 16 },
  { mcp: 17, pip: 18, tip: 20 },
];

function straightness(l: Pt[], mcp: number, pip: number, tip: number) {
  const ax = l[pip].x - l[mcp].x, ay = l[pip].y - l[mcp].y, az = l[pip].z - l[mcp].z;
  const bx = l[tip].x - l[pip].x, by = l[tip].y - l[pip].y, bz = l[tip].z - l[pip].z;
  const n = Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1e-9;
  return (ax * bx + ay * by + az * bz) / n;
}

export interface HandFeatures {
  extended: boolean[]; // index, middle, ring, pinky
  curled: boolean[];
  thumbOut: boolean;
  pinchRatio: number; // thumb-tip ↔ index-tip distance / palm size
  indexReach: number; // wrist ↔ index-tip distance / palm size
}

export function features(l: Pt[]): HandFeatures {
  const p = palmSize(l);
  const w = l[0];
  const extended: boolean[] = [];
  const curled: boolean[] = [];
  for (const f of FINGERS) {
    const tipD = d(w, l[f.tip]), pipD = d(w, l[f.pip]);
    extended.push(tipD > pipD * 1.15 && straightness(l, f.mcp, f.pip, f.tip) > 0.55);
    curled.push(tipD < pipD * 1.02);
  }
  return {
    extended,
    curled,
    thumbOut: d(l[4], l[5]) / p > 0.55,
    pinchRatio: d(l[4], l[8]) / p,
    indexReach: d(w, l[8]) / p,
  };
}

/**
 * Classifies one frame. `wasPinching` gives hysteresis: a pinch starts below `enter` and only
 * ends above `exit`, so small tremors do not toggle it.
 */
export function classifyPose(l: Pt[], wasPinching = false, th: PinchThresholds = DEFAULT_PINCH): Pose {
  const f = features(l);
  const limit = wasPinching ? th.exit : th.enter;
  // A fist also brings thumb and index close; a real pinch keeps the index tip away from the palm.
  if (f.pinchRatio < limit && f.indexReach > 1.1) return 'pinch';
  const nExt = f.extended.filter(Boolean).length;
  if (f.curled.every(Boolean)) return 'fist';
  if (nExt >= 4 && f.thumbOut) return 'open';
  if (f.extended[0] && !f.extended[1] && !f.extended[2] && !f.extended[3]) return 'point';
  return 'none';
}
