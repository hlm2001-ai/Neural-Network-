# Known limitations

An honest list of what the current version does **not** do, or does only partly.

## Scope

* **Milestone 1 only.** Inside AI's Mind (XAI), AI Battle Lab, AI Missions, Learning Analytics, research mode (conditions, pre/post tests, consent, export) and lecture/reel modes are **not built yet**. The Home page and the Roadmap page list them as upcoming. No screen pretends they exist.

## Hand tracking

* **Not yet tested with a real hand on a real webcam by us.** The automated tests check the full pipeline with synthetic landmark data and a fake camera. Real-world thresholds may need tuning after user testing (see the manual checklist in `TESTING.md`).
* Tracking quality depends on light, background, camera and distance. Low light, backlight and busy backgrounds reduce accuracy.
* Gloves, partly hidden hands and hands at the edge of the frame are unreliable. This is a MediaPipe limitation.
* The pose classifier is rule-based (geometry of the 21 landmarks), not learned. Unusual hand shapes (e.g. limited finger mobility) may need calibration, or the mouse/keyboard alternatives.
* Only the pinch is calibrated per user. The other thresholds are fixed defaults.
* Fast movement adds a little latency, because the One Euro filter trades jitter for lag.
* Sustained hand control uses noticeable CPU/GPU on low-end laptops. Use the Low quality tier, or turn hand control off.

## Machine learning

* The Training Lab trains small fully-connected networks on 2-D toy datasets (XOR, circle, spiral, moons, two clusters). It is built for teaching, not for real datasets.
* Training uses an exact, inspectable TypeScript engine (CPU, Web Worker), not TF.js. It is fast for these sizes, but would not scale to large networks.
* The Explorer uses the network from Build/Training. Until you train, it shows **untrained (random) weights**, and says so on screen.
* The flowing particles in the 3D views are **ILLUSTRATIVE**. Their density follows the real |w·a| contribution, but their motion is decoration.
* **Air Drawing accuracy:** the CNN scores 98.63 % on the MNIST test set. Air-drawn digits look different (thicker, shakier, other proportions), so real accuracy will be lower. The app says this next to the model card. We have not measured accuracy on real air-drawn digits yet.
* The MNIST model only knows single digits 0–9. Letters or several digits get a (wrong) digit prediction. The probabilities show the uncertainty.

## Platform

* Camera access needs HTTPS or `localhost`.
* WebGL is required for the 3D views. Without it the Explorer falls back to a 2D graph, and the home hero is hidden.
* The three.js and TF.js chunks are large (≈ 220 KB and ≈ 250 KB gzipped). TF.js is loaded only on Air Drawing, and MediaPipe only when hand control is turned on.
* Safari: MediaPipe falls back to the CPU delegate when the GPU delegate fails, which is slower.
* The interface languages are English and Arabic (Modern Standard Arabic). Numbers are shown in Western digits in both.
