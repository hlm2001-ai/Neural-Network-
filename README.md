# HLM Neural Lab — AI Beyond Touch

*by thehlmverse*

A browser-based laboratory where you explore, build, train and question **real** neural networks.
You can control it with your bare hands through an ordinary webcam, or with mouse, keyboard and touch.
Every number marked **LIVE** is computed by a model running in your browser. Anything marked **ILLUSTRATIVE** is animation only.

> Status: **milestone 1** (core lab). The other modules (Inside AI's Mind, AI Battle Lab, AI Missions, Learning Analytics, research mode) are planned. The in-app *Roadmap* page lists them.

## What works today

| Module | What is real |
| --- | --- |
| **Hand control** (all screens) | MediaPipe Hand Landmarker runs locally (WASM, GPU→CPU fallback). Poses are classified from the 21 landmarks: open palm, point, pinch, fist, swipe, and two-hand zoom. The pipeline adds One Euro smoothing, confidence threshold, dwell times, cooldowns, pinch hysteresis, per-screen gesture sets, a tutorial and pinch calibration. |
| **01 Neural Explorer** | A 3D view (Three.js / R3F) of the network you configured, with its current weights (untrained or trained). Pick an input and inspect any neuron: `z = Σ wᵢ·aᵢ + b` and `a = f(z)`, with the real numbers. You can also step through forward propagation one layer at a time. Fold/unfold, rotate, zoom, pause. A 2D fallback is used without WebGL. |
| **02 Build Your AI** | Choose input features, 0–6 hidden layers (1–12 neurons each), activations, optimizer (SGD / Momentum / Adam), learning rate, batch size, L2, dataset, noise, sample count, train/validation split and seed. Validation explains architecture problems before you train. |
| **03 Live Training Lab** | A from-scratch TypeScript MLP (backprop, BCE loss) trains in a Web Worker. It shows the decision boundary, ghost boundaries from earlier epochs, loss and accuracy curves (train and validation), live weights, and the gradients of a single step. Hints for overfitting, underfitting and divergence come from the real history. |
| **04 Air Drawing** | Draw a digit in the air (pinch = pen down), or with mouse or touch. A CNN trained on MNIST (TF.js, 52,138 params, **98.63 %** MNIST test accuracy, measured) predicts it. Its feature maps and dense activations are shown layer by layer. |
| **Gesture Guide** | Interactive tutorial (each gesture gets a tick when detected), pinch calibration, and the full gesture/alternative table. |

English and Arabic (Modern Standard Arabic, full RTL) are both available. Quality tiers (auto/high/medium/low) and `prefers-reduced-motion` are respected. Sound is optional and off by default.

## Privacy

* Webcam frames are processed **on the device only**. Nothing is recorded, stored or uploaded.
* The hand model and WASM runtime are **self-hosted** (`public/models`, `public/mediapipe/wasm`). A CDN is only a fallback if the local model file is missing.
* The camera stream is stopped when hand control is turned off and when the tab is hidden.
* No paid APIs, no analytics, no accounts.

## Getting started

Requirements: Node 20+ and a modern Chromium, Firefox or Safari. Hand control needs a webcam and HTTPS (or `localhost`).

```bash
npm install
npm run fetch:models   # downloads hand_landmarker.task (7.8 MB) into public/models/ (git-ignored)
npm run dev            # http://localhost:5173
```

`npm run dev` and `npm run build` copy the MediaPipe WASM files from `node_modules` into `public/mediapipe/wasm` automatically.

### Production build

```bash
npm run build          # type-check + vite build → dist/
npm run preview        # serve dist/ locally
```

`dist/` is a static site with relative paths (`base: './'`), so it can be served from any static host or sub-folder.
Serve it over **HTTPS**: browsers only allow camera access on secure origins.
Large files are loaded lazily: TF.js only on Air Drawing, MediaPipe only when hand control is turned on.

### The MNIST model

The committed model in `public/models/mnist/` was trained with `scripts/mnist/train.mjs` (tfjs-node, fixed seed, light augmentation). To retrain:

```bash
cd scripts/mnist && npm install && node train.mjs
```

This rewrites `model.json`, `weights.bin`, `metrics.json` and the 500-digit test fixture in `tests/fixtures/`.

## Tests

```bash
npm test               # unit tests (vitest): ML engine, gradients vs TF.js, datasets, gestures, MNIST, i18n
npm run build && npm run test:e2e   # Playwright drives the production build in Chromium
```

See [docs/TESTING.md](docs/TESTING.md) for what each test covers and the manual webcam checklist.

## Documentation

* [docs/GESTURES.md](docs/GESTURES.md): gesture guide, thresholds and accessibility alternatives
* [docs/TESTING.md](docs/TESTING.md): automated tests and manual test checklist
* [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md): honest list of current limits
* [docs/PROPOSAL.md](docs/PROPOSAL.md): reference analysis, design directions and phased plan

## Project structure

```
src/
  ml/            MLP engine, datasets, architecture validation, trainer (Web Worker), MNIST preprocessing/model
  input/gesture/ camera, MediaPipe tracker, pose classifier, One Euro filter, gesture state machine, provider, HUD
  viz/           3D network (R3F), orbital hero, 2D graph, decision boundary, line charts
  modules/       Home, Explorer, Build, Train, AirDraw, Guide, Roadmap
  i18n/          English + Arabic strings
  state/         persisted settings (zustand)
scripts/         model download, wasm copy, MNIST training
tests/unit       vitest
tests/e2e        Playwright runner (fake camera, synthetic hand input)
```

## Credits and licences

* Hand tracking: [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) (Apache-2.0)
* Digits: MNIST database (Yann LeCun, Corinna Cortes, Christopher J.C. Burges), CC BY-SA 3.0
* TensorFlow.js (Apache-2.0), Three.js (MIT), React Three Fiber (MIT), Framer Motion (MIT), Zustand (MIT)
* Fonts: IBM Plex Sans / Mono / Sans Arabic (OFL), Space Grotesk (OFL)
