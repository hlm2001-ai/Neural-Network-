// Reproducible training of the HLM Neural Lab digit model.
//
//   cd scripts/mnist && npm install && npm run train
//
// Downloads MNIST (Yann LeCun / Corinna Cortes / Chris Burges, CC BY-SA 3.0) from a public mirror,
// trains a small CNN with augmentation aimed at air-drawn digits (shaky, thick, rotated strokes),
// and writes:
//   public/models/mnist/model.json + weights      (TensorFlow.js layers model)
//   public/models/mnist/metrics.json              (real measured accuracy)
//   tests/fixtures/mnist-test-500.bin             (500 held-out test digits for the unit tests)
import * as tf from '@tensorflow/tfjs-node';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const cacheDir = path.join(here, '.cache');
const outDir = path.join(root, 'public/models/mnist');
const fixtureDir = path.join(root, 'tests/fixtures');
const SEED = 20261218;
const EPOCHS = Number(process.env.EPOCHS ?? 6);

const MIRRORS = [
  'https://storage.googleapis.com/cvdf-datasets/mnist/',
  'https://ossci-datasets.s3.amazonaws.com/mnist/',
];
const FILES = {
  trainImages: 'train-images-idx3-ubyte.gz',
  trainLabels: 'train-labels-idx1-ubyte.gz',
  testImages: 't10k-images-idx3-ubyte.gz',
  testLabels: 't10k-labels-idx1-ubyte.gz',
};

async function download(name) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const file = path.join(cacheDir, name);
  if (fs.existsSync(file)) return fs.readFileSync(file);
  for (const m of MIRRORS) {
    try {
      const res = await fetch(m + name);
      if (!res.ok) throw new Error(`${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(file, buf);
      console.log('downloaded', name, 'from', m);
      return buf;
    } catch (e) {
      console.warn('mirror failed', m, e.message);
    }
  }
  throw new Error('Could not download ' + name);
}

function parseIdx(gz) {
  const buf = zlib.gunzipSync(gz);
  const magic = buf.readUInt32BE(0);
  const dims = magic & 0xff;
  const shape = [];
  for (let i = 0; i < dims; i++) shape.push(buf.readUInt32BE(4 + 4 * i));
  return { shape, data: new Uint8Array(buf.buffer, buf.byteOffset + 4 + 4 * dims) };
}

// Mulberry32: small deterministic PRNG so augmentation and shuffling are reproducible.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Random affine (rotation, scale, shear, shift) + random stroke thickening/thinning.
// Air-drawn digits are thicker, more rotated and less centred than pen digits.
function augment(src, out, r) {
  const ang = (r() - 0.5) * (Math.PI / 180) * 30; // ±15°
  const sc = 0.85 + r() * 0.3;
  const sh = (r() - 0.5) * 0.3;
  const tx = (r() - 0.5) * 4;
  const ty = (r() - 0.5) * 4;
  const c = Math.cos(ang) / sc, s = Math.sin(ang) / sc;
  for (let y = 0; y < 28; y++) {
    for (let x = 0; x < 28; x++) {
      const dx = x - 13.5 - tx, dy = y - 13.5 - ty;
      const sx = c * dx + s * dy + sh * dy + 13.5;
      const sy = -s * dx + c * dy + 13.5;
      const x0 = Math.floor(sx), y0 = Math.floor(sy);
      const fx = sx - x0, fy = sy - y0;
      const px = (xx, yy) => (xx < 0 || yy < 0 || xx > 27 || yy > 27 ? 0 : src[yy * 28 + xx]);
      out[y * 28 + x] =
        px(x0, y0) * (1 - fx) * (1 - fy) + px(x0 + 1, y0) * fx * (1 - fy) +
        px(x0, y0 + 1) * (1 - fx) * fy + px(x0 + 1, y0 + 1) * fx * fy;
    }
  }
  const mode = r();
  if (mode < 0.35) morph(out, Math.max); // thicker strokes
  else if (mode < 0.45) morph(out, Math.min); // thinner strokes
}
const tmp = new Float32Array(784);
function morph(img, op) {
  tmp.set(img);
  for (let y = 0; y < 28; y++)
    for (let x = 0; x < 28; x++) {
      let v = tmp[y * 28 + x];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < 28 && yy < 28) v = op(v, tmp[yy * 28 + xx]);
      }
      img[y * 28 + x] = v;
    }
}

function buildModel() {
  const init = (n) => tf.initializers.glorotUniform({ seed: SEED + n });
  const m = tf.sequential();
  m.add(tf.layers.conv2d({ name: 'conv1', inputShape: [28, 28, 1], filters: 8, kernelSize: 3, padding: 'same', activation: 'relu', kernelInitializer: init(1) }));
  m.add(tf.layers.maxPooling2d({ name: 'pool1', poolSize: 2 }));
  m.add(tf.layers.conv2d({ name: 'conv2', filters: 16, kernelSize: 3, padding: 'same', activation: 'relu', kernelInitializer: init(2) }));
  m.add(tf.layers.maxPooling2d({ name: 'pool2', poolSize: 2 }));
  m.add(tf.layers.flatten({ name: 'flatten' }));
  m.add(tf.layers.dense({ name: 'dense1', units: 64, activation: 'relu', kernelInitializer: init(3) }));
  m.add(tf.layers.dropout({ name: 'dropout', rate: 0.25, seed: SEED }));
  m.add(tf.layers.dense({ name: 'output', units: 10, activation: 'softmax', kernelInitializer: init(4) }));
  m.compile({ optimizer: tf.train.adam(0.001), loss: 'categoricalCrossentropy', metrics: ['accuracy'] });
  return m;
}

async function main() {
  const [ti, tl, vi, vl] = await Promise.all(Object.values(FILES).map(download));
  const trainX = parseIdx(ti), trainY = parseIdx(tl), testX = parseIdx(vi), testY = parseIdx(vl);
  const nTrain = trainY.shape[0], nTest = testY.shape[0];
  console.log('train', nTrain, 'test', nTest);

  const r = rng(SEED);
  const model = buildModel();
  model.summary();
  const src = new Float32Array(784);
  const xs = new Float32Array(nTrain * 784);
  const order = Array.from({ length: nTrain }, (_, i) => i);
  const t0 = Date.now();
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    for (let i = nTrain - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const ys = new Float32Array(nTrain * 10);
    const out = new Float32Array(784);
    for (let k = 0; k < nTrain; k++) {
      const idx = order[k];
      for (let p = 0; p < 784; p++) src[p] = trainX.data[idx * 784 + p] / 255;
      if (epoch === 0 && k % 2 === 0) out.set(src); // half of the first epoch stays clean
      else augment(src, out, r);
      xs.set(out, k * 784);
      ys[k * 10 + trainY.data[idx]] = 1;
    }
    const X = tf.tensor4d(xs, [nTrain, 28, 28, 1]);
    const Y = tf.tensor2d(ys, [nTrain, 10]);
    const h = await model.fit(X, Y, { epochs: 1, batchSize: 128, shuffle: false, verbose: 0 });
    X.dispose(); Y.dispose();
    console.log(`epoch ${epoch + 1}/${EPOCHS} loss ${h.history.loss[0].toFixed(4)} acc ${h.history.acc[0].toFixed(4)} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }

  // Real evaluation on the untouched 10k test set, and on an augmented copy as a proxy for air drawing.
  const testFloat = Float32Array.from(testX.data, (v) => v / 255);
  const evalSet = async (data) => {
    const X = tf.tensor4d(data, [nTest, 28, 28, 1]);
    const pred = model.predict(X).argMax(-1).dataSync();
    X.dispose();
    let ok = 0;
    for (let i = 0; i < nTest; i++) if (pred[i] === testY.data[i]) ok++;
    return ok / nTest;
  };
  const clean = await evalSet(testFloat);
  const ra = rng(SEED + 99);
  const aug = new Float32Array(nTest * 784);
  const o = new Float32Array(784);
  for (let i = 0; i < nTest; i++) { augment(testFloat.subarray(i * 784, i * 784 + 784), o, ra); aug.set(o, i * 784); }
  const augmented = await evalSet(aug);
  console.log('test accuracy clean', clean, 'augmented', augmented);

  fs.mkdirSync(outDir, { recursive: true });
  await model.save('file://' + outDir);
  const metrics = {
    dataset: 'MNIST (60,000 train / 10,000 test)',
    architecture: 'conv3x3(8)-pool-conv3x3(16)-pool-dense(64)-dropout(0.25)-softmax(10)',
    parameters: model.countParams(),
    epochs: EPOCHS,
    seed: SEED,
    testAccuracy: Number(clean.toFixed(4)),
    augmentedTestAccuracy: Number(augmented.toFixed(4)),
    note: 'Measured by scripts/mnist/train.mjs. Air-drawn digits differ from MNIST; real-world accuracy on air drawing is expected to be lower than the MNIST test accuracy.',
    trainedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 2));

  // 500 held-out test digits (raw uint8) + labels for the unit tests.
  fs.mkdirSync(fixtureDir, { recursive: true });
  const N = 500;
  const fx = Buffer.alloc(N * 785);
  for (let i = 0; i < N; i++) {
    fx[i * 785] = testY.data[i];
    Buffer.from(testX.data.subarray(i * 784, i * 784 + 784)).copy(fx, i * 785 + 1);
  }
  fs.writeFileSync(path.join(fixtureDir, 'mnist-test-500.bin'), fx);
  console.log('saved model, metrics and fixture');
}

main().catch((e) => { console.error(e); process.exit(1); });
