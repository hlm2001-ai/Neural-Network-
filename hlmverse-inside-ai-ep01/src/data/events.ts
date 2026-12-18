// Shared timing for visuals AND the generated score (scripts/make_audio.py reads events.json).
import events from './events.json';
export const EVENTS = events as {
  majorPulses: number[];
  [k: string]: number[];
};
