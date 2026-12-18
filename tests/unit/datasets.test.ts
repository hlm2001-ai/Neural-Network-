import { describe, expect, it } from 'vitest';
import { DATASETS, featurize, generateDataset, splitDataset } from '../../src/ml/datasets';
import { DEFAULT_CONFIG, validateConfig } from '../../src/ml/arch';

describe('datasets', () => {
  for (const id of DATASETS) {
    it(`${id}: reproducible, in range, both classes present`, () => {
      const a = generateDataset({ id, n: 200, noise: 0.1, seed: 5 });
      const b = generateDataset({ id, n: 200, noise: 0.1, seed: 5 });
      expect(a).toEqual(b);
      expect(a.every((p) => Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1)).toBe(true);
      const ones = a.filter((p) => p.label === 1).length;
      expect(ones).toBeGreaterThan(40);
      expect(ones).toBeLessThan(160);
    });
  }
  it('split is reproducible and disjoint', () => {
    const pts = generateDataset({ id: 'spiral', n: 100, noise: 0, seed: 1 });
    const s1 = splitDataset(pts, 0.7, 9), s2 = splitDataset(pts, 0.7, 9);
    expect(s1).toEqual(s2);
    expect(s1.train.length).toBe(70);
    expect(new Set([...s1.train, ...s1.val]).size).toBe(100);
  });
  it('features', () => {
    expect(featurize(0.5, -0.5, ['x', 'y', 'xy', 'x2'])).toEqual([0.5, -0.5, -0.25, 0.25]);
  });
});

describe('architecture validation', () => {
  it('default config is valid', () => {
    expect(validateConfig(DEFAULT_CONFIG).filter((i) => i.level === 'error')).toEqual([]);
  });
  it('flags missing features and bad learning rates', () => {
    const keys = validateConfig({ ...DEFAULT_CONFIG, features: [], learningRate: 10 }).map((i) => i.key);
    expect(keys).toContain('noFeatures');
    expect(keys).toContain('lrRange');
  });
  it('warns that a linear model cannot solve XOR', () => {
    expect(validateConfig({ ...DEFAULT_CONFIG, hidden: [] }).map((i) => i.key)).toContain('linearOnly');
  });
});
