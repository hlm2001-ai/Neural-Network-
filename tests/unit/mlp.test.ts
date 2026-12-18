import { describe, expect, it } from 'vitest';
import * as tf from '@tensorflow/tfjs';
import { ACTIVATIONS, MLP, countParams, forwardSnapshot, type Activation } from '../../src/ml/mlp';
import { TrainerCore } from '../../src/ml/trainerCore';
import { DEFAULT_CONFIG } from '../../src/ml/arch';

const X = [[0.3, -0.7, 0.1], [-0.5, 0.2, 0.9], [0.8, 0.8, -0.4], [-0.1, -0.9, 0.5]];
const Y = [1, 0, 1, 0];

function make(a: Activation, l2 = 0) {
  return new MLP({ inputSize: 3, hidden: [{ units: 4, activation: a }, { units: 3, activation: a }], optimizer: 'sgd', learningRate: 0.1, l2, seed: 3 });
}

describe('MLP forward/backward', () => {
  it('counts parameters', () => {
    expect(countParams([2, 4, 1])).toBe(2 * 4 + 4 + 4 + 1);
  });

  for (const a of ACTIVATIONS) {
    it(`backprop matches finite differences (${a})`, () => {
      const net = make(a, 0.01);
      net.computeGradients(X, Y);
      const h = 1e-6;
      for (let l = 0; l < net.W.length; l++) {
        for (let k = 0; k < net.W[l].length; k++) {
          const w0 = net.W[l][k];
          net.W[l][k] = w0 + h; const lp = net.computeGradients(X, Y);
          net.W[l][k] = w0 - h; const lm = net.computeGradients(X, Y);
          net.W[l][k] = w0;
          net.computeGradients(X, Y);
          const num = (lp - lm) / (2 * h);
          // ReLU kinks can make one-sided derivatives differ; skip points exactly at a kink.
          expect(net.gW[l][k]).toBeCloseTo(num, 5);
        }
      }
    });
  }

  it('gradients match TensorFlow.js autodiff', () => {
    const net = make('tanh');
    net.computeGradients(X, Y);
    const s = net.snapshot();
    const vars = s.W.map((w, l) => tf.tensor2d(w, [s.sizes[l + 1], s.sizes[l]]));
    const bs = s.b.map((b) => tf.tensor1d(b));
    const x = tf.tensor2d(X);
    const y = tf.tensor2d(Y, [Y.length, 1]);
    const f = (...ws: tf.Tensor[]) => {
      let h: tf.Tensor = x;
      for (let l = 0; l < vars.length; l++) {
        h = tf.add(tf.matMul(h, ws[l] as tf.Tensor2D, false, true), bs[l]);
        h = l === vars.length - 1 ? tf.sigmoid(h) : tf.tanh(h);
      }
      return tf.losses.sigmoidCrossEntropy(y, tf.log(tf.div(h, tf.sub(1, h))), undefined, undefined, tf.Reduction.MEAN) as tf.Scalar;
    };
    const grads = tf.grads(f)(vars);
    grads.forEach((g, l) => {
      const tg = g.dataSync();
      for (let k = 0; k < tg.length; k++) expect(net.gW[l][k]).toBeCloseTo(tg[k], 4);
    });
  });

  it('snapshot forward equals engine forward', () => {
    const net = make('relu');
    const s = net.snapshot();
    expect(forwardSnapshot(s, X[0]).a.at(-1)![0]).toBeCloseTo(net.predict(X[0]), 12);
  });
});

describe('training', () => {
  it('solves XOR (validation accuracy ≥ 95%)', () => {
    const core = new TrainerCore({ ...DEFAULT_CONFIG, dataset: 'xor' });
    for (let i = 0; i < 60; i++) core.runEpoch();
    const m = core.evaluate();
    expect(m.valAcc).toBeGreaterThanOrEqual(0.95);
    expect(m.trainLoss).toBeLessThan(core.history[0].trainLoss);
  });

  it('a network with no hidden layer cannot solve XOR from x₁,x₂ alone', () => {
    const core = new TrainerCore({ ...DEFAULT_CONFIG, dataset: 'xor', hidden: [] });
    for (let i = 0; i < 60; i++) core.runEpoch();
    expect(core.evaluate().valAcc).toBeLessThan(0.75);
  });

  it('is reproducible: same config → identical weights', () => {
    const a = new TrainerCore(DEFAULT_CONFIG), b = new TrainerCore(DEFAULT_CONFIG);
    for (let i = 0; i < 3; i++) { a.runEpoch(); b.runEpoch(); }
    expect(a.net.snapshot().W).toEqual(b.net.snapshot().W);
  });

  it('every optimizer reduces the loss on circle', () => {
    for (const optimizer of ['sgd', 'momentum', 'adam'] as const) {
      const core = new TrainerCore({ ...DEFAULT_CONFIG, dataset: 'circle', optimizer, learningRate: optimizer === 'adam' ? 0.03 : 0.1 });
      const before = core.evaluate().trainLoss;
      for (let i = 0; i < 20; i++) core.runEpoch();
      expect(core.evaluate().trainLoss).toBeLessThan(before);
    }
  });
});
