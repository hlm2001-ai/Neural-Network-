import { featurize, generateDataset, splitDataset, type Point } from './datasets';
import { MLP, type Snapshot } from './mlp';
import { mulberry32, shuffleInPlace } from './rng';
import type { LabConfig } from './arch';

export const GRID = 48;

export interface EpochRecord {
  epoch: number;
  trainLoss: number;
  valLoss: number;
  trainAcc: number;
  valAcc: number;
  ms: number; // cumulative wall-clock training time
}

export interface GhostBoundary {
  epoch: number;
  grid: Float32Array;
}

export interface TrainerReport {
  epoch: number;
  step: number;
  metrics: EpochRecord | null; // latest full-dataset evaluation
  history: EpochRecord[];
  snapshot: Snapshot;
  grid: Float32Array; // GRID×GRID predicted P(class 1), row-major, y from +1 (top) to −1
  ghosts: GhostBoundary[];
  lastBatch?: { indices: number[]; loss: number }; // only after a single step
}

const GHOST_EPOCHS = [1, 5, 15, 40, 100, 250];

/** Training logic, independent of Web Workers so it can be unit-tested in Node. */
export class TrainerCore {
  cfg: LabConfig;
  net: MLP;
  train: Point[] = [];
  val: Point[] = [];
  Xtr: number[][] = [];
  Ytr: number[] = [];
  Xva: number[][] = [];
  Yva: number[] = [];
  epoch = 0;
  private cursor = 0;
  private order: number[] = [];
  private r: () => number;
  history: EpochRecord[] = [];
  ghosts: GhostBoundary[] = [];
  trainMs = 0;

  constructor(cfg: LabConfig) {
    this.cfg = cfg;
    const pts = generateDataset({ id: cfg.dataset, n: cfg.samples, noise: cfg.noise, seed: cfg.seed });
    const s = splitDataset(pts, cfg.trainRatio, cfg.seed);
    this.train = s.train;
    this.val = s.val;
    const f = (p: Point) => featurize(p.x, p.y, cfg.features);
    this.Xtr = this.train.map(f);
    this.Ytr = this.train.map((p) => p.label);
    this.Xva = this.val.map(f);
    this.Yva = this.val.map((p) => p.label);
    this.net = new MLP({
      inputSize: cfg.features.length,
      hidden: cfg.hidden,
      optimizer: cfg.optimizer,
      learningRate: cfg.learningRate,
      l2: cfg.l2,
      seed: cfg.seed + 1,
    });
    this.r = mulberry32(cfg.seed + 2);
    this.newEpochOrder();
  }

  private newEpochOrder() {
    this.order = shuffleInPlace(this.Xtr.map((_, i) => i), this.r);
    this.cursor = 0;
  }

  /** One mini-batch update. Returns the batch indices and the batch loss (before the update). */
  step(): { indices: number[]; loss: number } {
    const t0 = performance.now();
    const bs = Math.max(1, Math.min(this.cfg.batchSize, this.order.length));
    const indices = this.order.slice(this.cursor, this.cursor + bs);
    const loss = this.net.trainBatch(indices.map((i) => this.Xtr[i]), indices.map((i) => this.Ytr[i]));
    this.cursor += bs;
    this.trainMs += performance.now() - t0;
    if (this.cursor >= this.order.length) this.endEpoch();
    return { indices, loss };
  }

  private endEpoch() {
    this.epoch++;
    this.history.push(this.evaluate());
    if (GHOST_EPOCHS.includes(this.epoch)) this.ghosts.push({ epoch: this.epoch, grid: this.grid() });
    this.newEpochOrder();
  }

  runEpoch() {
    const e = this.epoch;
    while (this.epoch === e) this.step();
  }

  evaluate(): EpochRecord {
    const tr = this.net.evaluate(this.Xtr, this.Ytr);
    const va = this.net.evaluate(this.Xva, this.Yva);
    return { epoch: this.epoch, trainLoss: tr.loss, valLoss: va.loss, trainAcc: tr.accuracy, valAcc: va.accuracy, ms: this.trainMs };
  }

  grid(): Float32Array {
    const g = new Float32Array(GRID * GRID);
    for (let r = 0; r < GRID; r++) {
      const y = 1 - (2 * (r + 0.5)) / GRID;
      for (let c = 0; c < GRID; c++) {
        const x = -1 + (2 * (c + 0.5)) / GRID;
        g[r * GRID + c] = this.net.predict(featurize(x, y, this.cfg.features));
      }
    }
    return g;
  }

  report(withGradients = false, lastBatch?: { indices: number[]; loss: number }): TrainerReport {
    return {
      epoch: this.epoch,
      step: this.net.steps,
      metrics: this.history.length ? this.history[this.history.length - 1] : this.evaluate(),
      history: this.history,
      snapshot: this.net.snapshot(withGradients),
      grid: this.grid(),
      ghosts: this.ghosts,
      lastBatch,
    };
  }
}
