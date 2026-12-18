# Testing

```bash
npm test                              # unit tests (vitest, Node)
npx tsc -b                            # strict type-check
npm run build && npm run test:e2e     # end-to-end tests of the production build (Playwright, Chromium)
```

## Unit tests (`tests/unit`, 46 tests)

| File | What it proves |
| --- | --- |
| `mlp.test.ts` | Backprop gradients match finite differences for every activation (ReLU, Leaky ReLU, tanh, sigmoid, linear). They also match **TF.js autodiff** on the same weights. A 2-hidden-layer net reaches ≥ 95 % validation accuracy on XOR, while a net with no hidden layer stays < 75 % (XOR is not linearly separable). SGD, Momentum and Adam all reduce the loss. The same seed gives identical runs. |
| `datasets.test.ts` | Generators stay in range with balanced classes. Splits are reproducible and disjoint. Feature transforms are correct. Architecture validation flags every documented problem. |
| `gesture.test.ts` | Pose classification of synthetic hands at different sizes and positions. Pinch hysteresis. Dwell and cooldown. Swipe detection, and no swipe from slow movement. Two-hand zoom. One Euro smoothing. Mirroring and the active zone. The cursor anchor stays put while pinching. |
| `mnist.test.ts` | The committed CNN scores ≥ 97 % on 500 held-out MNIST digits. Activation shapes for every layer. Preprocessing (crop, fit, centre of mass). An off-centre canvas drawing of real MNIST digits is still recognised (≥ 95 %). |
| `i18n.test.ts` | English and Arabic have exactly the same keys and the same `{placeholders}`. |

## End-to-end tests (`tests/e2e/run.mjs`, 12 tests)

These run the **production build** (`vite preview`) in headless Chromium with a fake webcam and software WebGL.
Hand gestures are injected as synthetic landmark frames through the test hook `window.__hlm`.
The hook is enabled only in dev or with `?testhooks=1`. The frames pass through the **same** state machine, routing and UI as real MediaPipe output.

1. Home loads, the 3D hero canvas fills the hero, and TF.js / the hand model are **not** loaded up front.
2. Arabic switches the document to `dir="rtl"`.
3. Build: validation reacts to the architecture (e.g. no features, all-linear layers).
4. Training lab: a real network learns XOR to ≥ 90 % validation accuracy. A single step shows the gradients panel.
5. Explorer: selecting a neuron shows its real formula with numbers.
6. Air Drawing: a mouse-drawn “1” is recognised as 1 by the CNN.
7. Gestures: a pinch presses a button.
8. Gestures: an open palm held still reveals the network, and a fist pauses it.
9. Gestures: a swipe moves Build → Training. On Air Drawing a swipe does **not** navigate.
10. Gestures: pinch-drag draws on the air canvas and produces a prediction.
11. Camera path: the fake webcam starts and MediaPipe loads the **local** model (no request to Google's CDN). The video track is live, then **stopped** when hand control is turned off.
12. Mobile (390 px): no horizontal overflow on any module.

Screenshots are written to `tests/e2e/artifacts/` (git-ignored).

## Manual checklist (real webcam: cannot be automated)

Automated tests cannot judge how gestures *feel* with a real hand, camera and lighting. Please check:

- [ ] Hand control turns on, the permission prompt appears, and the PiP preview shows your hand with the skeleton. Turning it off turns the camera light off.
- [ ] Switching to another tab turns the camera light off. Coming back resumes tracking.
- [ ] The cursor follows the hand smoothly. All four screen corners are reachable.
- [ ] Pinch presses buttons without the cursor slipping. Run the calibration if pinches are missed or too eager.
- [ ] Explorer: pinch-drag rotates, two-hand pinch zooms, open palm reveals, fist pauses.
- [ ] Training: open palm starts, fist pauses.
- [ ] Swipe changes module, and normal pointing never triggers it by accident.
- [ ] Air Drawing: digits 0–9 drawn in the air are recognised most of the time. Note which digits fail.
- [ ] Arabic: layout mirrors, and swipe direction follows the reading direction.
- [ ] Performance: FPS in the HUD stays above ~20. Try the Low quality tier on weaker machines.
- [ ] Browsers: Chrome/Edge, Firefox, Safari (macOS and iOS).

Results of the last automated run are recorded in the commit that adds them. Run the commands above to reproduce.
