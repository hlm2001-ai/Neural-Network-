# HLM VERSE — Inside AI · Episode 01
### How Large Language Models Work

A 45-second cinematic educational Reel (1080×1920, 9:16, 60 fps), built in
**Remotion + React + TypeScript + Three.js** (React Three Fiber, custom GLSL,
particle systems, bloom), with an original synthesised score.

| Deliverable | Path |
|---|---|
| Final video (H.264, AAC 320k) | `out/HLMVERSE_InsideAI_E01.mp4` |
| Instagram cover (1080×1920; centre 4:5 safe for the grid) | `out/cover.png` |
| Original score + SFX (48 kHz / 24-bit) | `public/audio/score.wav` |
| Full source | `src/`, `scripts/` |

---

## The film: one continuous camera journey

Nothing cuts. A single keyframed camera (`src/camera.ts`, cubic Hermite
interpolation with per-key tangents) travels down through one stacked 3D
world. Every scene lives at its own height, and in the final reveal the
camera pulls back to show that they were one system all along.

| Time | Scene | What happens |
|---|---|---|
| 0–4 s | **Hook** | A glass chat panel assembles from light. *"The cat sat on the"* is typed and sent, and the sentence dissolves into particles while the camera flies through the interface. |
| 4–10 s | **01 Tokenization** | The particles re-form as glass token blocks. The row splits at token boundaries, the **real token IDs** appear, and *Tokenization* splits into `Token` + `ization` to show that a token can be part of a word. |
| 10–16 s | **02 Embeddings** | The blocks flip into vector strips (lists of numbers), and a positional wave is added. They fly into a 3D space where related words cluster (*cat ↔ kitten, tiger*; *The ↔ the*). |
| 16–24 s | **03 Attention** | Causal attention arcs from 3 heads only look back, never ahead, with a causal-mask grid. An energy front then passes down through stacked transformer layers: self-attention, feed-forward and the residual stream. |
| 24–34 s | **04 Next-token prediction** | A beam reaches the output, and a probability bar appears for each candidate. A sampling marker hops between candidates and lands on *mat*. The chip flies into the sentence, the distribution reshuffles, and *"."* is sampled next. |
| 34–40 s | **Reveal** | The camera pulls far back and up to show the whole architecture: Input → Tokenization → Embeddings → Attention → Transformer layers → Prediction, with a glowing **Repeat** loop. *One token at a time. / رمزًا تلو الآخر.* |
| 40–45 s | **Brand** | Everything converges into a living plexus orb, then HLM VERSE, *Inside AI · Episode 01*, @thehlmverse, and a cinematic fade. |

The background is never static. It contains a camera-wrapped particle field,
an aurora ribbon, plexus orbs, falling data streams, drifting maths and code
glyphs, volumetric light shafts and a wireframe wave terrain, all driven by
`useCurrentFrame()`. Energy pulses are synchronised with the music.

## Accuracy notes

- **Tokens are real.** They come from the `cl100k_base` tokenizer via
  `js-tiktoken`, baked by `scripts/bake-tokens.mjs` into `src/data/tokens.json`.
  For example, `The`=791, `␣cat`=8415, `␣sat`=7731, `␣on`=389, `␣the`=279 and
  `␣mat`=5634; `Tokenization` → `Token` (3404) + `ization` (2065). The ␣ marker
  shows a leading space that belongs to the token.
- **These values are illustrative, and the film labels them on screen:**
  - the embedding numbers and the 3D space ("3D view of a 1000s-dimensional space");
  - the attention weights ("3 of many attention heads");
  - the probabilities: mat 65 %, floor 20 %, chair 10 %, roof 5 % ("Illustrative probabilities").
- Generation is shown as **autoregressive**: one token is *sampled*, which is
  usually a likely one but not always the top one. It is appended to the
  context, and the whole process repeats.
- Attention is presented as one mechanism among others: feed-forward layers
  and the residual stream are shown too. It is not presented as a full
  explanation of the model's "reasoning", and the model is never shown as a
  human brain.

## Typography

- English is primary: Inter Thin/ExtraLight/Light.
- Arabic (Modern Standard Arabic) appears beneath important text, set in
  IBM Plex Sans Arabic Light with `dir="rtl"`, so letters join correctly.
- Technical labels use IBM Plex Mono.
- All text stays inside the Reels safe area. There are no boxes behind
  captions; legibility comes from a soft shadow and vignette.

## Audio

`scripts/make_audio.py` synthesises everything from scratch (sines, filtered
noise and a synthetic reverb), so there are no samples and no licensing
issues:

- **Score:** calm ambient electronic in D minor at 90 BPM, so one beat is 40
  video frames. Chord changes land on the scene cuts. The score builds
  through the reveal and resolves to D major on the brand.
- **SFX:** typing, send, dissolve shimmer, glass taps as the token blocks
  assemble, the split, ID blips, the sub-word scan and crack, embedding
  bells, attention glissandi, layer pulses, probability-bar rises, sampling
  ticks, pick chimes, fly and land, a long reveal riser, and a brand boom
  and bell. Each sound sits on the exact frame of its visual event.

The mix is quiet and elegant, with peaks at −1 dBFS.

## Render it yourself

Requirements: Node 18+, Python 3 with `numpy scipy soundfile`, and ffmpeg
(Remotion bundles its own).

```bash
npm install
npm run tokens        # optional: re-bake the real tokenizer output
npm run audio         # optional: regenerate public/audio/score.wav
npm run studio        # live preview in Remotion Studio
npm run render        # → out/HLMVERSE_InsideAI_E01.mp4
npm run cover         # → out/cover.png
```

- Rendering uses `--gl=swangle`, so it works without a GPU. On a machine
  with a GPU, `--gl=angle` is much faster.
- To render single frames for review, run
  `node scripts/stills.mjs 300 880 2330`, which writes `out/stills/`.
  Set `SCALE=1` for full size.
- To build a contact sheet, run `python3 scripts/sheet.py out/sheet.jpg f0300 f0880`.

## Project map

```
src/
  Root.tsx            compositions: InsideAI01 (2700 f @ 60 fps), Cover
  Video.tsx           ThreeCanvas world + HTML overlay + audio
  timeline.ts         scene ranges, world layout, easing helpers
  camera.ts           the single continuous camera path
  theme.ts, fonts.ts  HLM VERSE palette, local fonts
  three/              World, Background (living layers), Hook, Tokens,
                      Embeddings, Attention (+ layers), Prediction, Reveal,
                      PostFX (bloom), shared shaders/materials
  overlay/            titles, captions, notes, projected labels, brand
scripts/              tokenizer bake, audio synthesis, stills, contact sheets
public/fonts, public/audio
```

## Brand assets

No logo file was supplied, so the brand moment uses a typographic **HLM
VERSE** wordmark (Inter 200, animated tracking). To use the original logo:

1. Put it in `public/` (e.g. `public/logo.png`).
2. Replace the wordmark `div` in `Brand` (`src/overlay/Overlay.tsx`) with
   `<Img src={staticFile('logo.png')} />`. Keep its fade and scale animation.

## Licences

- Inter and IBM Plex are under the SIL Open Font License 1.1; see `public/fonts/`.
- The music and sound design are original, generated by `scripts/make_audio.py`.
- Remotion is free for individuals and small teams. Companies above its
  threshold need a company licence; see remotion.dev/license.
