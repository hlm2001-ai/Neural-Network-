// Optional, subtle UI sounds synthesised with the Web Audio API (no audio files, off by default).
import { useLab } from '../state/store';

let ctx: AudioContext | null = null;

function tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', glideTo?: number) {
  if (!useLab.getState().sound) return;
  try {
    ctx ??= new AudioContext();
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch {
    /* audio unavailable: stay silent */
  }
}

export const sfx = {
  tap: () => tone(880, 0.07, 0.035),
  select: () => tone(660, 0.14, 0.04, 'sine', 990),
  reveal: () => tone(330, 0.5, 0.03, 'sine', 660),
  pause: () => tone(520, 0.18, 0.03, 'sine', 300),
  swipe: () => tone(420, 0.16, 0.025, 'triangle', 620),
  success: () => { tone(660, 0.12, 0.035); setTimeout(() => tone(990, 0.2, 0.03), 90); },
};
