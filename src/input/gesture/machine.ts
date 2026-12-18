/**
 * Gesture state machine: turns noisy per-frame hand landmarks into deliberate, debounced events.
 * Accidental-trigger prevention:
 *  - confidence threshold per hand
 *  - dwell time: a pose must be held before it counts
 *  - stillness: "palm" and "fist" commands only fire when the hand is nearly still
 *  - cooldowns per command
 *  - pinch hysteresis (classify.ts) and a short release grace period
 *  - two-hand zoom suspends one-hand pinch; a swipe suspends other commands briefly
 *  - context masks: each screen enables only the commands it needs (see GestureProvider)
 * Pure TypeScript with explicit timestamps, so it is unit-tested with synthetic hands.
 */
import { classifyPose, DEFAULT_PINCH, type PinchThresholds, type Pose, type Pt } from './classify';
import { OneEuro2D } from './oneEuro';

export interface HandInput {
  image: Pt[]; // normalised image landmarks (x, y in 0..1, camera view, not mirrored)
  world?: Pt[]; // metric world landmarks; preferred for pose classification
  score: number; // handedness confidence 0..1
  label: string; // 'Left' | 'Right' as reported by the model
}

export interface Frame { t: number; hands: HandInput[] }

export type GestureEvent =
  | { type: 'cursor'; x: number; y: number; pose: Pose; visible: boolean }
  | { type: 'pose'; pose: Pose }
  | { type: 'pinchStart'; x: number; y: number }
  | { type: 'pinchMove'; x: number; y: number }
  | { type: 'pinchEnd'; x: number; y: number; cancelled?: boolean }
  | { type: 'palm' }
  | { type: 'fist' }
  | { type: 'swipe'; dir: 'left' | 'right' }
  | { type: 'zoomStart' }
  | { type: 'zoom'; factor: number }
  | { type: 'zoomEnd' }
  | { type: 'lost' };

export interface MachineSettings {
  minScore: number;
  poseDwellMs: number;
  commandDwellMs: number;
  pinchDwellMs: number;
  pinchReleaseMs: number;
  commandCooldownMs: number;
  swipeCooldownMs: number;
  swipeWindowMs: number;
  swipeMinDx: number;
  stillness: number; // max wrist travel (normalised) during command dwell
  activeZone: number; // margin of the camera frame mapped to the screen edges
  pinch: PinchThresholds;
  smoothing: number; // One Euro min cutoff (lower = smoother, more lag)
}

export const DEFAULT_SETTINGS: MachineSettings = {
  minScore: 0.6,
  poseDwellMs: 90,
  commandDwellMs: 300,
  pinchDwellMs: 50,
  pinchReleaseMs: 90,
  commandCooldownMs: 900,
  swipeCooldownMs: 900,
  swipeWindowMs: 380,
  swipeMinDx: 0.26,
  stillness: 0.045,
  activeZone: 0.14,
  pinch: DEFAULT_PINCH,
  smoothing: 1.2,
};

const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
export const CURSOR_REACH = 0.6;
export const cursorAnchor = (l: Pt[]) => ({ x: l[5].x + CURSOR_REACH * (l[5].x - l[0].x), y: l[5].y + CURSOR_REACH * (l[5].y - l[0].y) });

export class GestureMachine {
  s: MachineSettings;
  private cursorFilter: OneEuro2D;
  private rawPose: Pose = 'none';
  private rawSince = 0;
  private stablePose: Pose = 'none';
  private pinching = false;
  private pinchCandidateSince = -1;
  private releaseSince = -1;
  private lastCmd: Record<string, number> = {};
  private wristHist: { t: number; x: number; y: number }[] = [];
  private zooming = false;
  private zoomDist = 0;
  private suspendUntil = 0;
  private present = false;
  private cmdFired: Pose | null = null;
  cursor = { x: 0.5, y: 0.5 };

  constructor(settings: Partial<MachineSettings> = {}) {
    this.s = { ...DEFAULT_SETTINGS, ...settings };
    this.cursorFilter = new OneEuro2D(this.s.smoothing, 0.03);
  }

  setPinch(p: PinchThresholds) { this.s.pinch = p; }

  /** Map a camera-space point to screen space (0..1): mirror x, expand the active zone. */
  toScreen(p: { x: number; y: number }, clamp = true) {
    const m = this.s.activeZone;
    const sx = (1 - p.x - m) / (1 - 2 * m);
    const sy = (p.y - m) / (1 - 2 * m);
    if (!clamp) return { x: sx, y: sy };
    return { x: Math.min(1, Math.max(0, sx)), y: Math.min(1, Math.max(0, sy)) };
  }

  process(frame: Frame): GestureEvent[] {
    const ev: GestureEvent[] = [];
    const t = frame.t;
    const hands = frame.hands.filter((h) => h.score >= this.s.minScore && h.image.length === 21);

    if (hands.length === 0) {
      if (this.present) {
        if (this.pinching) ev.push({ type: 'pinchEnd', ...this.cursor, cancelled: true });
        if (this.zooming) ev.push({ type: 'zoomEnd' });
        ev.push({ type: 'cursor', ...this.cursor, pose: 'none', visible: false }, { type: 'lost' });
      }
      this.resetHandState();
      return ev;
    }
    this.present = true;

    // ---- two-hand zoom (both hands pinching) ----
    if (hands.length >= 2) {
      const [a, b] = hands;
      const pa = classifyPose(a.world ?? a.image, true, this.s.pinch);
      const pb = classifyPose(b.world ?? b.image, true, this.s.pinch);
      if (pa === 'pinch' && pb === 'pinch') {
        const ma = mid(a.image[4], a.image[8]), mb = mid(b.image[4], b.image[8]);
        const dist = Math.hypot(ma.x - mb.x, ma.y - mb.y);
        if (!this.zooming) {
          if (this.pinching) ev.push({ type: 'pinchEnd', ...this.cursor, cancelled: true });
          this.pinching = false;
          this.zooming = true;
          this.zoomDist = dist;
          ev.push({ type: 'zoomStart' });
        } else if (this.zoomDist > 0.01) {
          const factor = dist / this.zoomDist;
          if (Math.abs(factor - 1) > 0.004) ev.push({ type: 'zoom', factor });
          this.zoomDist = dist;
        }
        return ev;
      }
    }
    if (this.zooming) {
      this.zooming = false;
      ev.push({ type: 'zoomEnd' });
      this.suspendUntil = t + 250;
    }

    // ---- primary hand ----
    const h = hands.reduce((a, b) => (b.score > a.score ? b : a));
    const pose = classifyPose(h.world ?? h.image, this.pinching, this.s.pinch);
    if (pose !== this.rawPose) {
      this.rawPose = pose;
      this.rawSince = t;
    }
    const held = t - this.rawSince;

    // Cursor anchor: projected from the index knuckle along the wrist→knuckle direction. It sits
    // where an extended fingertip would be, but does not jump when the finger bends to pinch.
    const sc = this.toScreen(cursorAnchor(h.image));
    const [fx, fy] = this.cursorFilter.filter(sc.x, sc.y, t);
    this.cursor = { x: fx, y: fy };
    ev.push({ type: 'cursor', x: fx, y: fy, pose: this.stablePose, visible: true });

    // wrist history (screen space) for swipes and stillness
    const w = this.toScreen(h.image[0], false); // unclamped, so swipes near the frame edge still count
    this.wristHist.push({ t, x: w.x, y: w.y });
    while (this.wristHist.length && t - this.wristHist[0].t > Math.max(this.s.swipeWindowMs, this.s.commandDwellMs)) this.wristHist.shift();

    // stable pose
    if (pose !== this.stablePose && held >= this.s.poseDwellMs) {
      this.stablePose = pose;
      this.cmdFired = null;
      ev.push({ type: 'pose', pose });
    }

    // pinch start / move / end
    if (!this.pinching) {
      if (pose === 'pinch') {
        if (this.pinchCandidateSince < 0) this.pinchCandidateSince = t;
        if (t - this.pinchCandidateSince >= this.s.pinchDwellMs && t >= this.suspendUntil) {
          this.pinching = true;
          this.releaseSince = -1;
          ev.push({ type: 'pinchStart', ...this.cursor });
        }
      } else this.pinchCandidateSince = -1;
    } else if (pose === 'pinch') {
      this.releaseSince = -1;
      ev.push({ type: 'pinchMove', ...this.cursor });
    } else {
      if (this.releaseSince < 0) this.releaseSince = t;
      if (t - this.releaseSince >= this.s.pinchReleaseMs) {
        this.pinching = false;
        this.pinchCandidateSince = -1;
        ev.push({ type: 'pinchEnd', ...this.cursor });
      }
    }

    if (t < this.suspendUntil || this.pinching) return ev;

    // swipe (open hand moving fast sideways)
    if (pose === 'open' && this.cooled('swipe', t, this.s.swipeCooldownMs)) {
      const recent = this.wristHist.filter((p) => t - p.t <= this.s.swipeWindowMs);
      if (recent.length >= 3) {
        const dx = recent[recent.length - 1].x - recent[0].x;
        const dy = recent[recent.length - 1].y - recent[0].y;
        if (Math.abs(dx) >= this.s.swipeMinDx && Math.abs(dy) < Math.abs(dx) * 0.6) {
          ev.push({ type: 'swipe', dir: dx < 0 ? 'left' : 'right' });
          this.lastCmd.swipe = t;
          this.lastCmd.palm = t; // a swipe is not also a palm command
          this.suspendUntil = t + 300;
          this.wristHist = [];
          return ev;
        }
      }
    }

    // palm / fist commands: held, still, cooled down, once per hold
    if ((pose === 'open' || pose === 'fist') && held >= this.s.commandDwellMs && this.cmdFired !== pose) {
      const win = this.wristHist.filter((p) => t - p.t <= this.s.commandDwellMs);
      const travel = win.length ? Math.hypot(win[win.length - 1].x - win[0].x, win[win.length - 1].y - win[0].y) : 0;
      const key = pose === 'open' ? 'palm' : 'fist';
      if (travel <= this.s.stillness && this.cooled(key, t, this.s.commandCooldownMs)) {
        ev.push({ type: key });
        this.lastCmd[key] = t;
        this.cmdFired = pose;
      }
    }
    return ev;
  }

  private cooled(key: string, t: number, ms: number) {
    return t - (this.lastCmd[key] ?? -Infinity) >= ms;
  }

  private resetHandState() {
    this.present = false;
    this.pinching = false;
    this.zooming = false;
    this.pinchCandidateSince = -1;
    this.releaseSince = -1;
    this.rawPose = 'none';
    this.stablePose = 'none';
    this.cmdFired = null;
    this.wristHist = [];
    this.cursorFilter.reset();
  }
}
