# Gesture guide

Hand control is optional. **Every gesture has a mouse, keyboard and touch alternative.**
Turn it on with **Hand control** in the top bar, or with *Turn on hand control* in the Gesture Guide.
The browser then asks for camera permission.

Hand tracking runs locally with MediaPipe Hand Landmarker (21 landmarks per hand, up to 2 hands).
No frame leaves the device, and the camera stops when hand control is off or the tab is hidden.

## Gestures

| Gesture | How | What it does | Alternative |
| --- | --- | --- | --- |
| **Point** | Index finger extended, others curled | Moves the cursor. Hovering highlights neurons and buttons. | Mouse pointer · Tab key |
| **Pinch** | Touch thumb and index tips | Presses the button under the cursor, selects a neuron, puts the pen down | Click · Enter · tap |
| **Pinch and move** | Pinch, then move the hand | Rotates the 3D network, drags sliders, draws in the air | Mouse drag · arrow keys · touch drag |
| **Open palm** (hold still ≈0.3 s) | All fingers extended | Explorer and Home: reveal/unfold the network. Training: start training. Air Drawing: clear the canvas. | “Reveal layers” button · R key · Train button · Clear |
| **Fist** (hold still ≈0.3 s) | All fingers curled | Explorer: pause/resume the flow. Training: pause. | Space key · Pause button |
| **Swipe** | Open hand moved quickly sideways (≥26 % of the frame width in ≤0.38 s) | Next / previous module (reversed in Arabic/RTL) | Navigation tabs · `[` and `]` keys |
| **Two-hand zoom** | Pinch with both hands, then spread or close them | Zooms the 3D view | Mouse wheel · `+` / `−` keys · two-finger pinch |
| **Air drawing** | Pinch = pen down, release = pen up | Draws a digit; it is recognised 0.65 s after the last stroke | Draw with mouse or finger |

The cursor follows a point just beyond the **index knuckle**, not the fingertip.
That point barely moves when you pinch, so the cursor does not jump off a button at the moment you press it.

## Context awareness

Each screen declares which gestures it accepts. Gestures it does not need are ignored there:

| Screen | Accepted |
| --- | --- |
| Home | pinch-click, swipe, palm, fist |
| Neural Explorer | pinch-click, pinch-drag on the 3D stage, palm, fist, two-hand zoom, swipe |
| Build Your AI | pinch-click, slider drag, swipe |
| Live Training | pinch-click, palm (train), fist (pause), swipe |
| Air Drawing | pinch-click, pinch-draw, palm (clear). **Swipe is disabled** so drawing strokes never change the page. |
| Gesture Guide | pinch-click, palm, fist, two-hand zoom, swipe: all are detected for the tutorial; a swipe does not change the page here |

## Accidental-trigger prevention

Defaults are in `src/input/gesture/machine.ts` (`DEFAULT_SETTINGS`):

| Mechanism | Value |
| --- | --- |
| MediaPipe detection / presence / tracking confidence | 0.6 / 0.6 / 0.5 |
| Minimum handedness score to accept a hand | 0.6 |
| Pose must be stable before it counts | 90 ms |
| Palm / fist commands: hold time | 300 ms, and the hand must be still (wrist moves < 4.5 % of the frame) |
| Command cooldown (palm, fist) | 900 ms |
| Swipe cooldown | 900 ms |
| Pinch: start / release delay | 50 ms / 90 ms |
| Pinch hysteresis (thumb–index distance ÷ palm size) | enter < 0.32, release > 0.46 (or your calibrated values) |
| Cursor smoothing | One Euro filter (min cutoff 1.2 Hz, β 0.03) |
| Active zone | the outer 14 % of the camera frame maps to the screen edges, so corners are reachable without leaving the frame |

The pose classifier works on ratios relative to palm size, so it does not depend on the distance to the camera.
A pinch also requires the index finger to be reasonably extended. This stops a loose fist from counting as a pinch.

## Calibration

Gesture Guide → **Pinch calibration**. Follow the prompts: hold the hand open, then pinch, about 2.5 s each.
The lab measures your own open and closed thumb–index ratios (median of the samples) and sets:

* enter threshold = closed + 0.35 × (open − closed)
* release threshold = closed + 0.50 × (open − closed)

The values are saved in the browser (localStorage). **Reset to default** restores 0.32 / 0.46.

## Tips for reliable tracking

* Light on your hand, not behind it. A plain background helps.
* Keep your hand 40–80 cm from the camera, palm facing the camera.
* Small, deliberate movements work better than fast ones. Swipes are the exception: they should be quick.
* If the cursor jitters, recalibrate the pinch and check the lighting. The HUD shows FPS and the detected pose.
