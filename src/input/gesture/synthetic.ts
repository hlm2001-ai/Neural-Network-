// Procedural hand model producing MediaPipe-style 21 landmarks. Used by unit tests and by the
// optional in-browser test hook (?testhooks=1) to drive gestures without a camera.
import type { Pt } from './classify';

type Finger = { base: [number, number]; lens: [number, number, number] };
const FINGERS: Finger[] = [
  { base: [-0.3, -0.95], lens: [0.45, 0.28, 0.22] },
  { base: [0, -1.0], lens: [0.48, 0.3, 0.22] },
  { base: [0.27, -0.95], lens: [0.44, 0.27, 0.21] },
  { base: [0.5, -0.85], lens: [0.35, 0.2, 0.18] },
];
const STRAIGHT: [number, number, number] = [0, 0, 0];
const CURL: [number, number, number] = [80, 100, 60];

function finger(f: Finger, flex: [number, number, number]): Pt[] {
  const pts: Pt[] = [{ x: f.base[0], y: f.base[1], z: 0 }];
  let th = 0, x = f.base[0], y = f.base[1], z = 0;
  for (let i = 0; i < 3; i++) {
    th += (flex[i] * Math.PI) / 180;
    y -= f.lens[i] * Math.cos(th);
    z += f.lens[i] * Math.sin(th);
    pts.push({ x, y, z });
  }
  return pts;
}

export type FixturePose = 'open' | 'fist' | 'point' | 'pinch' | 'relaxed';

export function makeHand(pose: FixturePose, cx = 0.5, cy = 0.6, scale = 0.16): Pt[] {
  const flex: [number, number, number][] = {
    open: [STRAIGHT, STRAIGHT, STRAIGHT, STRAIGHT],
    fist: [CURL, CURL, CURL, CURL],
    point: [STRAIGHT, CURL, CURL, CURL],
    pinch: [[35, 50, 20], STRAIGHT, STRAIGHT, STRAIGHT],
    relaxed: [[25, 30, 10], [30, 35, 10], [35, 40, 10], [40, 45, 10]],
  }[pose] as [number, number, number][];
  const fingers = FINGERS.map((f, i) => finger(f, flex[i]));
  let thumb: Pt[];
  if (pose === 'pinch') {
    const tip = fingers[0][3];
    thumb = [{ x: -0.35, y: -0.25, z: 0 }, { x: -0.55, y: -0.6, z: 0.2 }, { x: -0.5, y: -0.95, z: 0.45 }, { x: tip.x - 0.05, y: tip.y + 0.06, z: tip.z }];
  } else if (pose === 'open') {
    thumb = [{ x: -0.35, y: -0.25, z: 0 }, { x: -0.63, y: -0.45, z: 0 }, { x: -0.87, y: -0.62, z: 0 }, { x: -1.08, y: -0.77, z: 0 }];
  } else {
    thumb = [{ x: -0.35, y: -0.25, z: 0 }, { x: -0.4, y: -0.5, z: 0.2 }, { x: -0.25, y: -0.62, z: 0.32 }, { x: -0.08, y: -0.6, z: 0.36 }];
  }
  const hand: Pt[] = [{ x: 0, y: 0, z: 0 }, ...thumb, ...fingers.flat()];
  return hand.map((p) => ({ x: cx + p.x * scale, y: cy + p.y * scale, z: p.z * scale }));
}

export const handInput = (pose: FixturePose, cx = 0.5, cy = 0.6, score = 0.95) => ({ image: makeHand(pose, cx, cy), score, label: 'Right' });
