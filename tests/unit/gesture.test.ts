import { describe, expect, it } from 'vitest';
import { classifyPose } from '../../src/input/gesture/classify';
import { GestureMachine, type Frame, type GestureEvent } from '../../src/input/gesture/machine';
import { OneEuro } from '../../src/input/gesture/oneEuro';
import { handInput, makeHand, type FixturePose } from '../../src/input/gesture/synthetic';

describe('pose classification', () => {
  const cases: [FixturePose, string][] = [['open', 'open'], ['fist', 'fist'], ['point', 'point'], ['pinch', 'pinch'], ['relaxed', 'none']];
  for (const [fixture, expected] of cases) {
    it(`${fixture} → ${expected}`, () => {
      expect(classifyPose(makeHand(fixture))).toBe(expected);
    });
  }
  it('is scale and position invariant', () => {
    expect(classifyPose(makeHand('pinch', 0.2, 0.3, 0.05))).toBe('pinch');
    expect(classifyPose(makeHand('fist', 0.8, 0.7, 0.3))).toBe('fist');
  });
});

// Run a sequence of frames at 30 fps and collect events (cursor events dropped for readability).
function run(m: GestureMachine, frames: ((i: number) => Frame['hands'])[], start = 0): GestureEvent[] {
  const out: GestureEvent[] = [];
  frames.forEach((f, i) => out.push(...m.process({ t: start + i * 33, hands: f(i) })));
  return out.filter((e) => e.type !== 'cursor');
}
const hold = (pose: FixturePose, n: number, move = (_i: number) => [0.5, 0.6]) =>
  Array.from({ length: n }, () => (i: number) => { const [x, y] = move(i); return [handInput(pose, x, y)]; });
const types = (ev: GestureEvent[]) => ev.map((e) => e.type);

describe('gesture state machine', () => {
  it('pinch → pinchStart, pinchMove …, pinchEnd after release', () => {
    const m = new GestureMachine();
    const ev = run(m, [...hold('point', 5), ...hold('pinch', 8), ...hold('point', 6)]);
    const t = types(ev);
    expect(t.filter((x) => x === 'pinchStart')).toHaveLength(1);
    expect(t.filter((x) => x === 'pinchEnd')).toHaveLength(1);
    expect(t.indexOf('pinchStart')).toBeLessThan(t.indexOf('pinchEnd'));
    expect(t).toContain('pinchMove');
  });

  it('a one-frame pinch flicker is ignored (dwell)', () => {
    const m = new GestureMachine();
    const ev = run(m, [...hold('point', 5), ...hold('pinch', 1), ...hold('point', 5)]);
    expect(types(ev)).not.toContain('pinchStart');
  });

  it('open palm held still fires "palm" exactly once', () => {
    const m = new GestureMachine();
    const ev = run(m, hold('open', 40));
    expect(types(ev).filter((x) => x === 'palm')).toHaveLength(1);
  });

  it('a moving open palm does not fire "palm"', () => {
    const m = new GestureMachine();
    const ev = run(m, hold('open', 30, (i) => [0.5, 0.4 + 0.01 * i]));
    expect(types(ev)).not.toContain('palm');
  });

  it('fist held still fires "fist"', () => {
    const m = new GestureMachine();
    expect(types(run(m, hold('fist', 20)))).toContain('fist');
  });

  it('fast sideways open hand → one swipe (cooldown prevents a double)', () => {
    const m = new GestureMachine();
    // camera x decreasing = hand moving to the user's right on the mirrored screen
    const ev = run(m, [...hold('open', 4, () => [0.75, 0.6]), ...hold('open', 14, (i) => [0.75 - 0.04 * i, 0.6])]);
    const swipes = ev.filter((e) => e.type === 'swipe') as Extract<GestureEvent, { type: 'swipe' }>[];
    expect(swipes).toHaveLength(1);
    expect(swipes[0].dir).toBe('right');
  });

  it('two pinching hands → zoom events; spreading zooms in', () => {
    const m = new GestureMachine();
    const frames = Array.from({ length: 10 }, () => (i: number) => [handInput('pinch', 0.4 - i * 0.01, 0.6), handInput('pinch', 0.6 + i * 0.01, 0.6)]);
    const ev = run(m, frames);
    expect(types(ev)[0]).toBe('zoomStart');
    const zooms = ev.filter((e) => e.type === 'zoom') as Extract<GestureEvent, { type: 'zoom' }>[];
    expect(zooms.length).toBeGreaterThan(3);
    expect(zooms.every((z) => z.factor > 1)).toBe(true);
  });

  it('ignores low-confidence hands and reports loss', () => {
    const m = new GestureMachine();
    expect(run(m, [() => [handInput('pinch', 0.5, 0.6, 0.3)]])).toEqual([]);
    run(m, hold('point', 3));
    expect(types(run(m, [() => []], 1000))).toContain('lost');
  });

  it('maps the cursor mirrored into screen space', () => {
    const m = new GestureMachine();
    const ev = m.process({ t: 0, hands: [handInput('point', 0.3, 0.6)] });
    const c = ev.find((e) => e.type === 'cursor') as Extract<GestureEvent, { type: 'cursor' }>;
    expect(c.x).toBeGreaterThan(0.5); // left in camera = right on the mirrored screen
  });
});

describe('One Euro filter', () => {
  it('reduces jitter on a static signal', () => {
    const f = new OneEuro(1, 0);
    let maxDev = 0;
    for (let i = 0; i < 100; i++) {
      const v = f.filter(0.5 + (i % 2 ? 0.02 : -0.02), i * 33);
      if (i > 20) maxDev = Math.max(maxDev, Math.abs(v - 0.5));
    }
    expect(maxDev).toBeLessThan(0.02);
  });
});
