export * from '../timeline';
export const interpolateSafe = (t: number, a: number, b: number) => a + (b - a) * Math.min(1, Math.max(0, t));
