import { describe, expect, it, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as tf from '@tensorflow/tfjs';
import { makeProbe, predictDigit, type DigitModel } from '../../src/ml/mnist/model';
import { preprocessDigit } from '../../src/ml/mnist/preprocess';

const root = path.resolve(__dirname, '../..');
const fixture = fs.readFileSync(path.join(root, 'tests/fixtures/mnist-test-500.bin'));
const N = fixture.length / 785;
const sample = (i: number) => ({ label: fixture[i * 785], img: Float32Array.from(fixture.subarray(i * 785 + 1, i * 785 + 785), (v) => v / 255) });

let m: DigitModel;
beforeAll(async () => {
  await tf.setBackend('cpu');
  const dir = path.join(root, 'public/models/mnist');
  const json = JSON.parse(fs.readFileSync(path.join(dir, 'model.json'), 'utf8'));
  const weights = fs.readFileSync(path.join(dir, 'weights.bin'));
  const model = await tf.loadLayersModel(tf.io.fromMemory({
    modelTopology: json.modelTopology,
    weightSpecs: json.weightsManifest[0].weights,
    weightData: weights.buffer.slice(weights.byteOffset, weights.byteOffset + weights.byteLength),
  }));
  m = { model, probe: makeProbe(model), params: model.countParams() };
});

describe('digit model', () => {
  it('matches the reported accuracy on 500 held-out MNIST test digits (≥ 97%)', () => {
    let ok = 0;
    for (let i = 0; i < N; i++) { const s = sample(i); if (predictDigit(m, s.img).digit === s.label) ok++; }
    expect(ok / N).toBeGreaterThanOrEqual(0.97);
  });

  it('exposes real intermediate activations with the expected shapes', () => {
    const p = predictDigit(m, sample(0).img);
    expect(p.activations.map((a) => a.shape)).toEqual([[28, 28, 8], [14, 14, 8], [14, 14, 16], [7, 7, 16], [64], [10]]);
    expect(p.probabilities.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 4);
  });

  it('end-to-end: a digit drawn large and off-centre on a big canvas is still recognised after preprocessing', () => {
    // Simulate the air canvas: paint each 28×28 digit at 9× scale into the corner of a 400×300 canvas.
    const W = 400, H = 300;
    let ok = 0;
    const n = 100;
    for (let i = 0; i < n; i++) {
      const s = sample(i);
      const canvas = new Float32Array(W * H);
      for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
        const v = s.img[y * 28 + x];
        for (let dy = 0; dy < 9; dy++) for (let dx = 0; dx < 9; dx++) canvas[(30 + y * 9 + dy) * W + (150 + x * 9 + dx)] = v;
      }
      const pre = preprocessDigit(canvas, W, H)!;
      if (predictDigit(m, pre.image).digit === s.label) ok++;
    }
    expect(ok / n).toBeGreaterThanOrEqual(0.95);
  });
});

describe('preprocessing', () => {
  it('returns null for an empty canvas', () => {
    expect(preprocessDigit(new Float32Array(100 * 100), 100, 100)).toBeNull();
  });
  it('fits the digit in 20 px and centres its mass', () => {
    const W = 200, H = 200, img = new Float32Array(W * H);
    for (let y = 10; y < 150; y++) for (let x = 160; x < 172; x++) img[y * W + x] = 1; // a "1" at the right edge
    const p = preprocessDigit(img, W, H)!;
    expect(Math.max(p.cropped.w, p.cropped.h)).toBe(20);
    expect(Math.abs(p.centerOfMass.x - 13.5)).toBeLessThan(1);
    expect(Math.abs(p.centerOfMass.y - 13.5)).toBeLessThan(1);
  });
});
