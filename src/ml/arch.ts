import type { DatasetId, FeatureId } from './datasets';
import { countParams, type LayerSpec, type OptimizerId } from './mlp';

/** Everything the learner configures in "Build Your AI"; shared by Explorer and Training Lab. */
export interface LabConfig {
  dataset: DatasetId;
  noise: number;
  samples: number;
  trainRatio: number;
  features: FeatureId[];
  hidden: LayerSpec[];
  optimizer: OptimizerId;
  learningRate: number;
  batchSize: number;
  l2: number;
  seed: number;
}

export const DEFAULT_CONFIG: LabConfig = {
  dataset: 'xor',
  noise: 0.05,
  samples: 400,
  trainRatio: 0.7,
  features: ['x', 'y'],
  hidden: [
    { units: 6, activation: 'tanh' },
    { units: 4, activation: 'tanh' },
  ],
  optimizer: 'adam',
  learningRate: 0.03,
  batchSize: 16,
  l2: 0,
  seed: 7,
};

export const LIMITS = { maxHidden: 6, maxUnits: 12, minUnits: 1, minLr: 0.0001, maxLr: 3 };

export interface Issue {
  level: 'error' | 'warning' | 'info';
  key: string; // i18n key under "validate."
  vars?: Record<string, string | number>;
}

export function layerSizes(c: LabConfig): number[] {
  return [c.features.length, ...c.hidden.map((h) => h.units), 1];
}

export function validateConfig(c: LabConfig): Issue[] {
  const out: Issue[] = [];
  if (c.features.length === 0) out.push({ level: 'error', key: 'noFeatures' });
  if (c.hidden.length > LIMITS.maxHidden) out.push({ level: 'error', key: 'tooManyLayers', vars: { max: LIMITS.maxHidden } });
  for (const [i, h] of c.hidden.entries()) {
    if (h.units < LIMITS.minUnits || h.units > LIMITS.maxUnits)
      out.push({ level: 'error', key: 'unitsRange', vars: { layer: i + 1, min: LIMITS.minUnits, max: LIMITS.maxUnits } });
  }
  if (!(c.learningRate >= LIMITS.minLr && c.learningRate <= LIMITS.maxLr))
    out.push({ level: 'error', key: 'lrRange', vars: { min: LIMITS.minLr, max: LIMITS.maxLr } });
  if (c.batchSize < 1) out.push({ level: 'error', key: 'batch' });

  if (c.hidden.length === 0 && (c.dataset === 'xor' || c.dataset === 'circle' || c.dataset === 'spiral')) {
    const onlyLinear = c.features.every((f) => f === 'x' || f === 'y');
    if (onlyLinear) out.push({ level: 'warning', key: 'linearOnly' });
  }
  if (c.hidden.length > 0 && c.hidden.every((h) => h.activation === 'linear'))
    out.push({ level: 'warning', key: 'allLinear' });
  if (c.hidden.filter((h) => h.activation === 'sigmoid').length >= 3) out.push({ level: 'warning', key: 'deepSigmoid' });
  if (c.optimizer === 'adam' && c.learningRate > 0.3) out.push({ level: 'warning', key: 'lrHighAdam' });
  if (c.optimizer !== 'adam' && c.learningRate > 1) out.push({ level: 'warning', key: 'lrHigh' });
  if (c.learningRate < 0.001) out.push({ level: 'info', key: 'lrLow' });
  const params = countParams(layerSizes(c));
  const nTrain = Math.round(c.samples * c.trainRatio);
  if (params > nTrain) out.push({ level: 'info', key: 'manyParams', vars: { params, n: nTrain } });
  return out;
}

export const isValid = (c: LabConfig) => !validateConfig(c).some((i) => i.level === 'error');
