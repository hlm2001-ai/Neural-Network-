# HLM Neural Lab: product proposal

**Brand:** thehlmverse · **Product:** HLM Neural Lab · **Tagline:** AI Beyond Touch

Status: proposal. No interface code is written until a visual direction is chosen.

---

## 0. What the references say

| Reference | What to take | What to leave |
|---|---|---|
| Particle globe with glass panels (devpost) | Depth from thousands of tiny points; glass panels that float in front of the scene | Fake "AI processing 98.5%" metrics |
| Neuron on a transparent screen in a lab (DeepMind-style) | A single neuron as a hero object; formulas next to the visual | Busy formula wallpaper |
| Hand reaching into a point-cloud brain | The hand as the main input; the hand and the data in one frame | Medical HUD clutter |
| "AI Neural Network Dashboard" | Layered network plus training curves on one screen | Purple, galaxies, a dashboard template look, invented numbers |
| Finger touching a holographic brain | A fingertip "touch point" with a glowing ring | Random `NODE_417` labels |
| Glass cylinder with network and DNA | Putting the model inside a physical chamber | Robot arm and DNA (off topic) |
| Wireframe hand touching HUD rings | Ring and radial controls for the hand | Low contrast |
| Hologram on a pedestal | A floor ring and reflection; a calm, near-empty scene | — |
| Two researchers and a glass prism | Several people studying one model (lecture use) | VR headsets (we don't need them) |
| Purple data tunnel | Strong vanishing point, used for transitions | Purple palette |
| Curved wall with control desk | A large panoramic "wall" for presenter mode | — |
| **Video** (multilayer network on a monitor) | Dense columns of neurons; selecting one neuron isolates its path with a value tooltip; the whole net lights up during a pass; a live loss counter | Magenta/pink colouring |

**Takeaway:** the references are strongest when there is **one hero object** (a neuron, a network, a chamber) in a dark, calm space, with a few readable glass panels. They are weakest when they pile up fake numbers. Our version keeps the cinematic quality, and every number on screen is real.

---

## 1. Product concept

HLM Neural Lab is a browser-based AI laboratory. The model you see is the model that runs: every neuron, weight, activation, gradient and loss value on screen comes from a live TensorFlow.js computation. You control it with your bare hands through an ordinary webcam, or with a mouse, keyboard or touch.

You don't just watch a network, you **hold one**. You unfold it, trace a signal through it, change a weight by pinching it, train it, break it and fix it.

Core principles:
1. **Truth labels.** Each number carries a small badge: `LIVE` (computed) or `ILLUSTRATIVE` (animation only). No fake metrics anywhere.
2. **One hero, few panels.** Each module has one main 3D object and no more than three glass panels.
3. **Gestures are a layer, not a requirement.** Every action can also be done with a mouse, keyboard or touch. Gestures map to the same "intents".
4. **Bilingual from day one.** English and Arabic (Modern Standard Arabic), with a full right-to-left (RTL) layout. Technical terms stay available in English.

---

## 2. Three visual directions (choose one)

Live previews: https://claude.ai/artifact/A9UVR73bpQKHZHQA8bYv3N (private to the owner)

### A · Orbital
The network floats in deep space as a sphere of light. When you open your palm, the sphere **unfolds** into clean layers, like a constellation turning into a diagram. Typography is Space Grotesk, Inter and JetBrains Mono.
- **Best for:** first impressions, large lecture screens, vertical reels.
- **Trade-off:** the most cinematic of the three, so it needs a lighter fallback scene on slow laptops.

### B · Instrument
A precise scientific instrument on a charcoal measuring grid. The network is laid out flat in columns (closest to the video). Line thickness shows weight size; solid cyan means a positive weight, dashed silver a negative one. Pointing at a neuron fills in its formula with live values. Uses the IBM Plex family, which has a matching Arabic font.
- **Best for:** clear teaching, note-taking, research sessions, low-end devices.
- **Trade-off:** calmer and less theatrical. The "wow" comes from clarity, not spectacle.

### C · Chamber
A spatial lab where the model lives inside a glass chamber with a glowing floor ring. A **ring menu appears around your hand**, and each module is a room the camera glides into. Typography is Sora, Inter and JetBrains Mono.
- **Best for:** a spatial-computing feel, gesture menus, exhibitions.
- **Trade-off:** the most 3D work, and text panels must stay flat and readable inside the space.

**Hybrid option:** use B as the working layout inside each module, with A or C as the entry scene and the transitions between modules. This is my recommendation: it gives clear teaching screens and a memorable first impression.

---

## 3. Original creative features

Each feature has a teaching purpose, and each is labelled LIVE or ILLUSTRATIVE.

| Feature | What it does | Why it teaches | Truth |
|---|---|---|---|
| **Unfold / Reassemble** | Open palm: the network cloud morphs into tidy layers. Closed fist: it folds back. | Shows that a "messy brain" image is really an ordered graph | Layout animation; the values shown are LIVE |
| **Signal Journey** | A cinematic camera follows one input sample through the network, stopping at each neuron to show `z = Σwx + b` and `a = f(z)` with real numbers | Makes forward propagation concrete | LIVE |
| **Weight Sculpting** | Pinch a connection and stretch it to change its weight; the output, loss and decision boundary update instantly | Cause and effect of a single parameter | LIVE |
| **Lesion Lab** | Pinch a neuron out of the network (ablation) and see the change in accuracy | An honest, simple form of explainability; shows redundancy | LIVE |
| **Gradient Rain** | In single-step mode, gradients flow backward along the edges; brightness equals the real `∂L/∂w` | Backpropagation you can see | LIVE magnitudes; the particle motion is ILLUSTRATIVE |
| **Ghost Boundaries** | Faint decision boundaries from earlier epochs; scrub through training history with your hand | How learning unfolds over time | LIVE (snapshots) |
| **Confusion Constellation** | Mistakes from Air Drawing AI shown as a star map of which digits get confused with which | Reading errors, not just accuracy | LIVE |
| **Constellation Hand** | Your tracked hand is drawn as 21 glowing joints in the same style as the network | Instant feedback that tracking works; never shows your face | LIVE tracking |
| **Lecture Remote** | Presenter mode: large type, hidden chrome, gesture "next step", laser-pointer fingertip | Built for university lecturers | — |
| **Reel Mode** | 9:16 framing, safe areas, scripted camera paths, and a recording of the **3D canvas only** (never the webcam image) | Shareable showcase clips for thehlmverse | — |
| **Adaptive Hints** | Detects repeated failed gestures or stalled missions and offers a short hint or the mouse alternative | Lowers frustration | — |

---

## 4. System architecture

```
Vite + React 18 + TypeScript (strict)
├─ app/            shell, routing, cinematic module transitions (Framer Motion), settings
├─ i18n/           en + ar dictionaries, RTL switch (dir="rtl"), term glossary that keeps English terms
├─ input/          ONE intent layer: pointer · keyboard · touch · gesture → Intent events
│   └─ gesture/
│       ├─ camera.ts          getUserMedia lifecycle (start/stop/permission/error states)
│       ├─ tracker.ts         MediaPipe HandLandmarker (VIDEO mode, GPU delegate, self-hosted .task + wasm)
│       ├─ filter.ts          One-Euro filter per landmark (smoothing without lag)
│       ├─ classify.ts        pure functions: palm / point / pinch / fist / swipe / two-hand spread
│       ├─ machine.ts         state machine: confidence thresholds, dwell times, cooldowns, context masks
│       └─ calibrate.ts       per-user hand size and pinch distance, saved locally
├─ ml/
│   ├─ engine.worker.ts       TF.js in a Web Worker (training never blocks rendering or tracking)
│   ├─ mlp.ts                 custom dense layers so weights, activations and gradients are inspectable
│   ├─ datasets.ts            seeded XOR / circle / spiral / moons / gaussian + reproducible splits
│   ├─ mnist/                 CNN model files + preprocessing (MNIST-style centring)
│   └─ xai.ts                 input-gradient saliency, Grad-CAM (CNN), occlusion maps, ablation
├─ viz/            React Three Fiber scenes: network graph (instanced meshes), boundary maps,
│                  particle systems, post-processing (bloom), quality tiers
├─ modules/        explorer · build · train · airdraw · mind · battle · missions · analytics
├─ research/       conditions (text / mouse viz / gesture viz), consent, pre/post tests,
│                  timings, error counts, SUS questionnaire, anonymous IDs, IndexedDB, CSV/JSON export
└─ scripts/        train-mnist.ts (tfjs-node) → public/models/mnist/*  (reproducible, seeded)
```

Key decisions:
- **Custom MLP on TF.js ops** (not `tf.Sequential` alone) for Explorer, Build and Train, so each neuron's `z`, `a`, `∂L/∂w` and update can be read and shown. A `tf.layers` CNN for MNIST, with intermediate outputs taken from the real layers.
- **Worker split:** MediaPipe runs on the main thread (it needs the video element and GPU); TF.js training runs in a worker, sending snapshots about 10–20 times per second. Rendering reads the latest snapshot.
- **Quality tiers:** detected automatically from the frame rate (High: bloom + particles; Medium; Low: 2D canvas fallback). Users can override this.
- **Privacy:** frames are processed locally and never stored or uploaded. The camera stops when you leave a gesture module or the tab is hidden.
- **No paid APIs, no backend.** It is a static site, deployable anywhere.

---

## 5. Feasibility and honest limits

- **Hand tracking quality** depends on lighting, the webcam's frame rate and the background. Plan for 20–30 fps on a typical laptop. Two-hand zoom is the least reliable gesture, so the mouse wheel or a pinch on screen will always be available.
- **Gesture conflicts:** drag and swipe look alike. Each module enables only the gestures it needs, and swipe requires a fast, flat motion with a cooldown.
- **Air-drawn digits are not MNIST.** Drawing in the air produces wobbly, unevenly thick strokes. I'll apply MNIST-style preprocessing (bounding box to 20×20, centre of mass in 28×28, stroke thickening) and train with augmentation (jitter, thickness, rotation). Expect lower accuracy than on MNIST test data, and the app will say so.
- **Explanations are not proof.** Saliency, Grad-CAM and ablation show sensitivity and correlation, not cause. Each explanation panel includes a short "what this can and cannot tell you" note.
- **Testing in this environment:** I can't use a real webcam here. Gesture logic will be unit-tested with recorded landmark sequences (fixtures). The ML and UI will be tested with automated tests and a headless browser. **Real-camera testing needs you, on a real laptop.** The testing document will include a checklist for it.
- **Mobile:** works on modern phones in a limited form (touch is the main input; the hand tracker runs on capable devices). The full experience targets laptops and desktops with Chrome or Edge. Safari is supported with reduced effects.
- **Research mode** gives the tools for a study, not the ethics approval. Consent text and IRB approval are the researcher's responsibility. The app makes no claim that gestures improve learning.
- **Model files:** the MediaPipe hand model (~7.5 MB) and the MNIST CNN (< 1 MB) are self-hosted. A script retrains the CNN reproducibly.

---

## 6. Phased plan

| Phase | Scope | "Done" means |
|---|---|---|
| **0 · Foundations** | Project setup, design tokens for the chosen direction, EN/AR + RTL, app shell, intent layer, quality tiers | Builds, lints and tests green; RTL verified |
| **1 · Hand tracking core** | Camera lifecycle, MediaPipe, One-Euro smoothing, classifier, state machine, calibration, Constellation Hand, interactive tutorial, debug overlay | Fixture tests pass; mouse fallback for every action |
| **2 · Neural Explorer + Build Your AI** | 3D network renderer, neuron inspector, step-by-step forward pass, architecture editor with validation | Values match a reference computation in tests |
| **3 · Live Training Lab** | Worker engine, datasets, train/val loss, accuracy, decision boundary, Gradient Rain, pause/resume/reset/step | Tested: metrics match TF.js; seeded runs reproducible |
| **4 · Air Drawing AI** | MNIST training script + model, air canvas, preprocessing view, probabilities, layer activations | Model test accuracy reported; drawing pipeline tested |
| **5 · Inside AI's Mind + Battle Lab** | Saliency / Grad-CAM / occlusion / ablation; A-vs-B on identical seeded splits | Limitations text present; fair-comparison tests |
| **6 · Missions + Analytics + Research mode** | Missions with explanatory feedback, learning paths, progress, research conditions, export | Export files validated; no camera data stored |
| **7 · Showcase + release** | Lecture Remote, Reel Mode, performance pass, README, gesture guide, testing docs, known limits, production build | Production build verified in a headless browser |

**First milestone, as you asked:** Phases 0–4 (hand tracking, Explorer, Build, Training, Air Drawing).
