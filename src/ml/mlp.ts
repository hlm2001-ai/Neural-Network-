/**
 * A small, fully inspectable multilayer perceptron for binary classification.
 *
 * Why not only tf.Sequential? For teaching we must show every neuron's z, a, every weight and
 * every gradient. This engine computes them explicitly (forward + backpropagation), and the unit
 * tests verify its gradients against TensorFlow.js autodiff and against finite differences.
 * Every number the UI labels LIVE comes from here.
 */
import { gaussian, mulberry32 } from './rng';

export type Activation = 'relu' | 'leakyRelu' | 'tanh' | 'sigmoid' | 'linear';
export const ACTIVATIONS: Activation[] = ['relu', 'leakyRelu', 'tanh', 'sigmoid', 'linear'];
export type OptimizerId = 'sgd' | 'momentum' | 'adam';
export const OPTIMIZERS: OptimizerId[] = ['sgd', 'momentum', 'adam'];

export interface LayerSpec {
  units: number;
  activation: Activation;
}

export interface MLPConfig {
  inputSize: number;
  hidden: LayerSpec[];
  optimizer: OptimizerId;
  learningRate: number;
  l2: number;
  seed: number;
}

export interface Snapshot {
  sizes: number[];
  activations: Activation[]; // one per non-input layer (last is always sigmoid)
  W: number[][]; // W[l][j * in + i]: weight from neuron i of layer l to neuron j of layer l+1
  b: number[][];
  gW?: number[][]; // last batch gradients (∂L/∂W), when available
  gB?: number[][];
}

export interface ForwardTrace {
  z: Float64Array[]; // pre-activations per layer (index 0 = first hidden layer)
  a: Float64Array[]; // activations; a[0] is the input
}

export function act(name: Activation, z: number): number {
  switch (name) {
    case 'relu': return z > 0 ? z : 0;
    case 'leakyRelu': return z > 0 ? z : 0.01 * z;
    case 'tanh': return Math.tanh(z);
    case 'sigmoid': return 1 / (1 + Math.exp(-z));
    case 'linear': return z;
  }
}

/** Derivative expressed with both z and a = f(z) (whichever is cheaper). */
export function dact(name: Activation, z: number, a: number): number {
  switch (name) {
    case 'relu': return z > 0 ? 1 : 0;
    case 'leakyRelu': return z > 0 ? 1 : 0.01;
    case 'tanh': return 1 - a * a;
    case 'sigmoid': return a * (1 - a);
    case 'linear': return 1;
  }
}

export const ACT_FORMULA: Record<Activation, string> = {
  relu: 'max(0, z)',
  leakyRelu: 'z > 0 ? z : 0.01·z',
  tanh: 'tanh(z)',
  sigmoid: '1 / (1 + e^(−z))',
  linear: 'z',
};

export function countParams(sizes: number[]): number {
  let n = 0;
  for (let l = 0; l < sizes.length - 1; l++) n += sizes[l] * sizes[l + 1] + sizes[l + 1];
  return n;
}

const EPS = 1e-7;

export class MLP {
  readonly sizes: number[];
  readonly acts: Activation[];
  W: Float64Array[];
  b: Float64Array[];
  gW: Float64Array[];
  gB: Float64Array[];
  private cfg: MLPConfig;
  private m1: Float64Array[] = [];
  private m2: Float64Array[] = [];
  private bm1: Float64Array[] = [];
  private bm2: Float64Array[] = [];
  private t = 0;
  steps = 0;

  constructor(cfg: MLPConfig) {
    this.cfg = { ...cfg };
    this.sizes = [cfg.inputSize, ...cfg.hidden.map((h) => h.units), 1];
    this.acts = [...cfg.hidden.map((h) => h.activation), 'sigmoid'];
    const r = mulberry32(cfg.seed);
    this.W = [];
    this.b = [];
    for (let l = 0; l < this.sizes.length - 1; l++) {
      const fanIn = this.sizes[l], fanOut = this.sizes[l + 1];
      const a = this.acts[l];
      // He initialisation for ReLU-family, Xavier/Glorot otherwise.
      const std = a === 'relu' || a === 'leakyRelu' ? Math.sqrt(2 / fanIn) : Math.sqrt(2 / (fanIn + fanOut));
      const w = new Float64Array(fanIn * fanOut);
      for (let k = 0; k < w.length; k++) w[k] = gaussian(r) * std;
      this.W.push(w);
      this.b.push(new Float64Array(fanOut));
    }
    this.gW = this.W.map((w) => new Float64Array(w.length));
    this.gB = this.b.map((b) => new Float64Array(b.length));
    this.resetOptimizer();
  }

  get config(): MLPConfig { return { ...this.cfg }; }

  setLearningRate(lr: number) { this.cfg.learningRate = lr; }

  resetOptimizer() {
    this.m1 = this.W.map((w) => new Float64Array(w.length));
    this.m2 = this.W.map((w) => new Float64Array(w.length));
    this.bm1 = this.b.map((b) => new Float64Array(b.length));
    this.bm2 = this.b.map((b) => new Float64Array(b.length));
    this.t = 0;
  }

  forward(x: ArrayLike<number>): ForwardTrace {
    const a: Float64Array[] = [Float64Array.from(x)];
    const z: Float64Array[] = [];
    for (let l = 0; l < this.W.length; l++) {
      const nin = this.sizes[l], nout = this.sizes[l + 1];
      const prev = a[l], w = this.W[l], bias = this.b[l];
      const zl = new Float64Array(nout), al = new Float64Array(nout);
      for (let j = 0; j < nout; j++) {
        let s = bias[j];
        const row = j * nin;
        for (let i = 0; i < nin; i++) s += w[row + i] * prev[i];
        zl[j] = s;
        al[j] = act(this.acts[l], s);
      }
      z.push(zl);
      a.push(al);
    }
    return { z, a };
  }

  predict(x: ArrayLike<number>): number {
    const t = this.forward(x);
    return t.a[t.a.length - 1][0];
  }

  /** Binary cross-entropy (+ optional L2) and gradients for one batch; does not update weights. */
  computeGradients(X: ArrayLike<number>[], Y: ArrayLike<number>): number {
    for (const g of this.gW) g.fill(0);
    for (const g of this.gB) g.fill(0);
    let loss = 0;
    const L = this.W.length;
    for (let n = 0; n < X.length; n++) {
      const { z, a } = this.forward(X[n]);
      const p = a[L][0];
      const y = Y[n];
      const pc = Math.min(1 - EPS, Math.max(EPS, p));
      loss += -(y * Math.log(pc) + (1 - y) * Math.log(1 - pc));
      // sigmoid + BCE: ∂L/∂z_out = p − y
      let delta = new Float64Array([p - y]);
      for (let l = L - 1; l >= 0; l--) {
        const nin = this.sizes[l], nout = this.sizes[l + 1];
        const prev = a[l], gw = this.gW[l], gb = this.gB[l], w = this.W[l];
        for (let j = 0; j < nout; j++) {
          const d = delta[j];
          gb[j] += d;
          const row = j * nin;
          for (let i = 0; i < nin; i++) gw[row + i] += d * prev[i];
        }
        if (l > 0) {
          const nd = new Float64Array(nin);
          for (let i = 0; i < nin; i++) {
            let s = 0;
            for (let j = 0; j < nout; j++) s += w[j * nin + i] * delta[j];
            nd[i] = s * dact(this.acts[l - 1], z[l - 1][i], a[l][i]);
          }
          delta = nd;
        }
      }
    }
    const inv = 1 / X.length;
    loss *= inv;
    const l2 = this.cfg.l2;
    for (let l = 0; l < L; l++) {
      const gw = this.gW[l], w = this.W[l];
      for (let k = 0; k < gw.length; k++) {
        gw[k] = gw[k] * inv + l2 * w[k];
        if (l2) loss += 0.5 * l2 * w[k] * w[k];
      }
      const gb = this.gB[l];
      for (let k = 0; k < gb.length; k++) gb[k] *= inv;
    }
    return loss;
  }

  /** Apply the stored gradients with the configured optimizer. */
  applyGradients() {
    const { optimizer, learningRate: lr } = this.cfg;
    this.t++;
    const b1 = 0.9, b2 = 0.999, eps = 1e-8;
    const upd = (p: Float64Array, g: Float64Array, m: Float64Array, v: Float64Array) => {
      for (let k = 0; k < p.length; k++) {
        if (optimizer === 'sgd') p[k] -= lr * g[k];
        else if (optimizer === 'momentum') {
          m[k] = 0.9 * m[k] + g[k];
          p[k] -= lr * m[k];
        } else {
          m[k] = b1 * m[k] + (1 - b1) * g[k];
          v[k] = b2 * v[k] + (1 - b2) * g[k] * g[k];
          const mh = m[k] / (1 - Math.pow(b1, this.t));
          const vh = v[k] / (1 - Math.pow(b2, this.t));
          p[k] -= (lr * mh) / (Math.sqrt(vh) + eps);
        }
      }
    };
    for (let l = 0; l < this.W.length; l++) {
      upd(this.W[l], this.gW[l], this.m1[l], this.m2[l]);
      upd(this.b[l], this.gB[l], this.bm1[l], this.bm2[l]);
    }
    this.steps++;
  }

  trainBatch(X: ArrayLike<number>[], Y: ArrayLike<number>): number {
    const loss = this.computeGradients(X, Y);
    this.applyGradients();
    return loss;
  }

  evaluate(X: ArrayLike<number>[], Y: ArrayLike<number>): { loss: number; accuracy: number } {
    if (X.length === 0) return { loss: NaN, accuracy: NaN };
    let loss = 0, ok = 0;
    for (let n = 0; n < X.length; n++) {
      const p = this.predict(X[n]);
      const pc = Math.min(1 - EPS, Math.max(EPS, p));
      loss += -(Y[n] * Math.log(pc) + (1 - Y[n]) * Math.log(1 - pc));
      if ((p >= 0.5 ? 1 : 0) === Y[n]) ok++;
    }
    return { loss: loss / X.length, accuracy: ok / X.length };
  }

  snapshot(withGradients = false): Snapshot {
    return {
      sizes: [...this.sizes],
      activations: [...this.acts],
      W: this.W.map((w) => Array.from(w)),
      b: this.b.map((b) => Array.from(b)),
      ...(withGradients ? { gW: this.gW.map((g) => Array.from(g)), gB: this.gB.map((g) => Array.from(g)) } : {}),
    };
  }
}

/** Pure forward pass on a snapshot (used by the UI thread for inspection, never for training). */
export function forwardSnapshot(s: Snapshot, x: ArrayLike<number>): ForwardTrace {
  const a: Float64Array[] = [Float64Array.from(x)];
  const z: Float64Array[] = [];
  for (let l = 0; l < s.W.length; l++) {
    const nin = s.sizes[l], nout = s.sizes[l + 1];
    const zl = new Float64Array(nout), al = new Float64Array(nout);
    for (let j = 0; j < nout; j++) {
      let v = s.b[l][j];
      for (let i = 0; i < nin; i++) v += s.W[l][j * nin + i] * a[l][i];
      zl[j] = v;
      al[j] = act(s.activations[l], v);
    }
    z.push(zl);
    a.push(al);
  }
  return { z, a };
}
