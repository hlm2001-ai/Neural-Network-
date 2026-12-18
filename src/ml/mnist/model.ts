import * as tf from '@tensorflow/tfjs';

export const LAYER_NAMES = ['conv1', 'pool1', 'conv2', 'pool2', 'dense1', 'output'] as const;
export type LayerName = (typeof LAYER_NAMES)[number];

export interface LayerActivation {
  name: LayerName;
  shape: number[]; // without the batch dimension, e.g. [28, 28, 8] or [64]
  data: Float32Array;
}

export interface DigitPrediction {
  probabilities: number[]; // softmax output, length 10 (real model output)
  digit: number;
  confidence: number;
  activations: LayerActivation[];
  ms: number;
}

export interface DigitModel {
  model: tf.LayersModel;
  probe: tf.LayersModel; // same weights, exposes every intermediate layer
  params: number;
}

/** Builds a model that returns the outputs of all named layers (shares weights with the original). */
export function makeProbe(model: tf.LayersModel): tf.LayersModel {
  return tf.model({ inputs: model.inputs, outputs: LAYER_NAMES.map((n) => model.getLayer(n).output as tf.SymbolicTensor) });
}

export async function loadDigitModel(url = './models/mnist/model.json'): Promise<DigitModel> {
  await tf.ready();
  const model = await tf.loadLayersModel(url);
  return { model, probe: makeProbe(model), params: model.countParams() };
}

export function predictDigit(m: DigitModel, image28: Float32Array): DigitPrediction {
  const t0 = performance.now();
  const outs = tf.tidy(() => {
    const x = tf.tensor4d(image28, [1, 28, 28, 1]);
    return m.probe.predict(x) as tf.Tensor[];
  });
  const activations: LayerActivation[] = outs.map((t, i) => ({ name: LAYER_NAMES[i], shape: t.shape.slice(1) as number[], data: t.dataSync() as Float32Array }));
  outs.forEach((t) => t.dispose());
  const probabilities = Array.from(activations[activations.length - 1].data);
  let digit = 0;
  for (let i = 1; i < 10; i++) if (probabilities[i] > probabilities[digit]) digit = i;
  return { probabilities, digit, confidence: probabilities[digit], activations, ms: performance.now() - t0 };
}
