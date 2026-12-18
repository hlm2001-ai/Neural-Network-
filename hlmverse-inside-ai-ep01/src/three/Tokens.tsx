import * as THREE from 'three';
import {useMemo} from 'react';
import {useCurrentFrame} from 'remotion';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {FONT} from '../theme';
import {Y, clamp, easeInOutCubic, easeOutBack, easeOutCubic, lerp, prog, rng, win} from '../timeline';
import {SOFT_POINT_FRAG} from './glsl';
import {ADDITIVE, col, sampleText} from './util';
import {BLOCK_D, BLOCK_H, FACE_SCALE, PROMPT, TOKEN_FONT_PX, labelTexture, makeGlass, makeTextMat, rowLayout, tokenColor, tokenFaceTexture} from './kit';
import {INPUT, PANEL, PROMPT_TEXT, T_LIFT, panelPx} from './Hook';
import {Flares, type Flare} from './Flares';
import tokens from '../data/tokens.json';

export const unitBox = new RoundedBoxGeometry(1, 1, 1, 5, 0.14);

export const TEXTS = PROMPT.map((t) => t.text);
export const strips = {y: Y.emb + 3.4, gap: 0.9, w: 0.62, h: 2.7, d: 0.1};
export const stripX = (i: number) => (i - (PROMPT.length - 1) / 2) * strips.gap;

/** illustrative embedding values (deterministic, NOT real model weights) */
export const vectorValues = (id: number) => {
  const r = rng(id * 13 + 7);
  return Array.from({length: 7}, () => (r() * 2 - 1) * 0.95);
};
export const fmt = (v: number) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);

/* ───────────── A glass token block with a front (token) face and back (vector) face ───────────── */
export const GlassBlock: React.FC<{
  pos: [number, number, number];
  size: [number, number, number];
  color: string;
  opacity: number;
  faceTex?: THREE.Texture;
  faceSize?: [number, number];
  faceOpacity?: number;
  backTex?: THREE.Texture;
  backSize?: [number, number];
  backOpacity?: number;
  rotY?: number;
  rotX?: number;
  glow?: number;
  time: number;
}> = (p) => {
  const glass = useMemo(() => makeGlass(p.color), [p.color]);
  const faceMat = useMemo(() => (p.faceTex ? makeTextMat(p.faceTex) : null), [p.faceTex]);
  const backMat = useMemo(() => (p.backTex ? makeTextMat(p.backTex) : null), [p.backTex]);
  glass.uniforms.uOpacity.value = p.opacity;
  glass.uniforms.uTime.value = p.time;
  glass.uniforms.uGlow.value = p.glow ?? 0;
  if (faceMat) faceMat.uniforms.uOpacity.value = (p.faceOpacity ?? 1) * clamp(Math.cos(p.rotY ?? 0) * 3);
  if (backMat) backMat.uniforms.uOpacity.value = (p.backOpacity ?? 1) * clamp(-Math.cos(p.rotY ?? 0) * 3);
  if (p.opacity <= 0.002 && (p.faceOpacity ?? 0) <= 0.002) return null;
  return (
    <group position={p.pos} rotation={[p.rotX ?? 0, p.rotY ?? 0, 0]}>
      <mesh geometry={unitBox} material={glass} scale={p.size} renderOrder={2} />
      {faceMat && p.faceSize ? (
        <mesh material={faceMat} position={[0, 0, p.size[2] / 2 + 0.006]} renderOrder={3}>
          <planeGeometry args={p.faceSize} />
        </mesh>
      ) : null}
      {backMat && p.backSize ? (
        <mesh material={backMat} position={[0, 0, -p.size[2] / 2 - 0.006]} rotation={[0, Math.PI, 0]} renderOrder={3}>
          <planeGeometry args={p.backSize} />
        </mesh>
      ) : null}
    </group>
  );
};

/* ───────────── text → particles → tokens ───────────── */
const PART_FONT = 128;
export const TokenParticles: React.FC = () => {
  const frame = useCurrentFrame();
  const {geo, mat} = useMemo(() => {
    const font = `300 ${PART_FONT}px "${FONT.en}"`;
    const s = sampleText(PROMPT_TEXT, font, {step: 3, height: 200});
    // token boundaries in the sampled sentence
    const prefix: number[] = [0];
    let acc = '';
    for (const t of TEXTS) {
      acc += t;
      prefix.push(s.measure(acc));
    }
    const spaceW = s.measure(' ');
    const packed = rowLayout(TEXTS, 0.02);
    const faces = TEXTS.map((t) => tokenFaceTexture(t, '#fff'));
    const k = (TOKEN_FONT_PX / PART_FONT) * FACE_SCALE;
    const ps = INPUT.size / PART_FONT; // sample px → panel px
    const r = rng(42);
    const textN = s.pts.length;
    const dustN = 1500;
    const N = textN + dustN;
    const start = new Float32Array(N * 3);
    const end = new Float32Array(N * 3);
    const rnd = new Float32Array(N * 4);
    const color = new Float32Array(N * 3);
    const tok = new Float32Array(N);
    const kind = new Float32Array(N);
    const float = Math.sin((T_LIFT / 60) * 1.1) * 0.03;
    s.pts.forEach((pt, i) => {
      const [sx, sy, sz] = panelPx(INPUT.x + pt.x * ps, INPUT.y + 2 + pt.y * ps);
      start.set([sx, sy + float, sz], i * 3);
      let ti = 0;
      while (ti < TEXTS.length - 1 && pt.x >= prefix[ti + 1]) ti++;
      const lead = TEXTS[ti].startsWith(' ');
      const wordStart = prefix[ti] + (lead ? spaceW : 0);
      const f = faces[ti];
      const faceW = f.wPx * FACE_SCALE;
      const wordLeft = packed[ti].cx - faceW / 2 + f.textStartPx * FACE_SCALE;
      end.set([wordLeft + (pt.x - wordStart) * k, Y.tok - pt.y * k - 0.012, BLOCK_D / 2 + 0.02], i * 3);
      rnd.set([r(), r(), r(), r()], i * 4);
      const c = col(tokenColor(ti)).lerp(new THREE.Color('#ffffff'), 0.35);
      color.set([c.r, c.g, c.b], i * 3);
      tok[i] = ti;
      kind[i] = 0;
    });
    for (let j = 0; j < dustN; j++) {
      const i = textN + j;
      start.set([(r() - 0.5) * PANEL.w * 0.95, PANEL.cy + (r() - 0.5) * PANEL.h * 0.9, panelPx(0, 0)[2] + (r() - 0.5) * 0.2], i * 3);
      const ti = Math.floor(r() * TEXTS.length);
      end.set([packed[ti].cx + (r() - 0.5) * packed[ti].w * 1.6, Y.tok + (r() - 0.5) * 1.4, (r() - 0.5) * 1.2], i * 3);
      rnd.set([r(), r(), r(), r()], i * 4);
      const c = col(tokenColor(ti));
      color.set([c.r, c.g, c.b], i * 3);
      tok[i] = ti;
      kind[i] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(start, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 3));
    g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    g.setAttribute('aTok', new THREE.BufferAttribute(tok, 1));
    g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    const m = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uF: {value: 0}},
      vertexShader: /* glsl */ `
        uniform float uF; attribute vec3 aEnd; attribute vec4 aRnd; attribute vec3 aColor; attribute float aTok; attribute float aKind;
        varying vec3 vColor; varying float vAlpha;
        void main(){
          float dust = aKind;
          float t0 = ${T_LIFT.toFixed(1)} + 4.0 + aRnd.x * 22.0 + aTok * 7.0 + dust * aRnd.y * 20.0;
          float dur = 66.0 + aRnd.y * 22.0;
          float p = clamp((uF - t0) / dur, 0.0, 1.0);
          float e = p < 0.5 ? 4.0*p*p*p : 1.0 - pow(-2.0*p + 2.0, 3.0) / 2.0;
          vec3 sw = (aRnd.yzw - 0.5) * vec3(2.6, 2.0, 2.4) * (1.0 + dust * 1.2);
          float arc = sin(3.14159 * e);
          vec3 pos = mix(position, aEnd, e) + sw * arc + vec3(0.0, 0.25, 0.0) * arc;
          // a gentle lift before flight
          float lift = clamp((uF - ${T_LIFT.toFixed(1)}) / 14.0, 0.0, 1.0) * (1.0 - e);
          pos += vec3(0.0, 0.05, 0.12) * lift;
          pos += (aRnd.wzy - 0.5) * 0.018 * sin(uF * 0.12 + aRnd.x * 40.0);
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mv;
          float size = mix(0.014, 0.05, arc) * mix(1.0, 1.4, dust);
          gl_PointSize = clamp(size * projectionMatrix[1][1] * 960.0 / -mv.z, 0.0, 22.0);
          float on = step(${T_LIFT.toFixed(1)}, uF);
          float settle = 1.0 - smoothstep(250.0 + aTok * 6.0, 300.0 + aTok * 6.0, uF);
          float dustA = (1.0 - smoothstep(0.55, 1.0, p)) * smoothstep(0.0, 0.08, p) * 0.7;
          vAlpha = on * mix(settle * (0.75 + 0.5 * arc), dustA, dust) * smoothstep(1.0, 3.5, -mv.z);
          vColor = aColor * (1.0 + arc * 0.6);
        }`,
      fragmentShader: SOFT_POINT_FRAG,
    });
    return {geo: g, mat: m};
  }, []);
  if (frame < T_LIFT - 1 || frame > 320) return null;
  mat.uniforms.uF.value = frame;
  return <points geometry={geo} material={mat} frustumCulled={false} />;
};

/* ───────────── the token row: assemble → split → ids → flip into vectors → descend ───────────── */
export const TokenRow: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / 60;
  const assets = useMemo(() => {
    return PROMPT.map((tk, i) => {
      const face = tokenFaceTexture(tk.text, tokenColor(i));
      const id = labelTexture(String(tk.id), {family: FONT.mono, size: 64, weight: 400});
      const vals = vectorValues(tk.id);
      // vector strip texture
      const c = document.createElement('canvas');
      c.width = 300;
      c.height = 1300;
      const ctx = c.getContext('2d')!;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(70, 60);
      ctx.lineTo(40, 60);
      ctx.lineTo(40, 1240);
      ctx.lineTo(70, 1240);
      ctx.moveTo(230, 60);
      ctx.lineTo(260, 60);
      ctx.lineTo(260, 1240);
      ctx.lineTo(230, 1240);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `400 58px "${FONT.mono}"`;
      vals.forEach((v, k) => ctx.fillText(fmt(v), 150, 150 + k * 140));
      ctx.globalAlpha = 0.7;
      ctx.fillText('⋮', 150, 150 + 7 * 140 - 10);
      const vtex = new THREE.CanvasTexture(c);
      vtex.colorSpace = THREE.SRGBColorSpace;
      vtex.anisotropy = 8;
      return {face, id, vtex};
    });
  }, []);
  const idMats = useMemo(() => assets.map((a) => makeTextMat(a.id.tex, '#9cf7d6')), [assets]);

  // phase 1: tokenization at y = 0
  const gap = lerp(0.02, 0.16, prog(frame, 318, 372, easeOutBack));
  const row = rowLayout(TEXTS, gap);
  const flares: Flare[] = [];
  const blocks = PROMPT.map((tk, i) => {
    const color = tokenColor(i);
    const appear = prog(frame, 214 + i * 7, 262 + i * 7, easeOutCubic);
    const faceIn = prog(frame, 236 + i * 7, 286 + i * 7);
    // descent + flip into a vector strip (600 → 690)
    const d0 = 598 + i * 6;
    const dp = prog(frame, d0, d0 + 84, easeInOutCubic);
    const flip = prog(frame, d0 + 12, d0 + 70, easeInOutCubic);
    const morph = prog(frame, d0 + 20, d0 + 60, easeInOutCubic);
    const from: [number, number, number] = [row[i].cx, Y.tok, 0];
    const to: [number, number, number] = [stripX(i), strips.y, 0];
    const pos: [number, number, number] = [
      lerp(from[0], to[0], dp),
      lerp(from[1], to[1], dp) + Math.sin(dp * Math.PI) * 0.6,
      Math.sin(dp * Math.PI) * 1.2,
    ];
    const size: [number, number, number] = [
      lerp(row[i].w, strips.w, morph),
      lerp(BLOCK_H, strips.h, morph),
      lerp(BLOCK_D, strips.d, morph),
    ];
    // collapse into a point of light → flies into embedding space (handled in Embeddings)
    const collapse = prog(frame, 748 + i * 8, 778 + i * 8, easeInOutCubic);
    size[1] *= 1 - collapse * 0.97;
    size[0] *= 1 - collapse * 0.7;
    const opacity = appear * (1 - collapse);
    const glow = Math.exp(-Math.max(0, frame - (262 + i * 7)) / 16) * appear * 0.45 + Math.exp(-Math.abs(frame - 345) / 10) * 0.25;
    // reveal (summary) state
    const rv = win(frame, 2070 + i * 6, 2470, 50, 60);
    // separation sparks
    if (i > 0) {
      const sp = Math.exp(-Math.max(0, frame - 336) / 14) * (frame >= 330 ? 1 : 0);
      if (sp > 0.01) {
        const bx = (row[i - 1].cx + row[i - 1].w / 2 + row[i].cx - row[i].w / 2) / 2;
        flares.push({p: [bx, Y.tok, BLOCK_D / 2], a: sp * 1.4, s: 0.5 * (0.6 + sp), c: '#c8ffe9'});
      }
    }
    // scan beam over the vector numbers (computing feel)
    const vecIn = prog(frame, d0 + 50, d0 + 80);
    return (
      <group key={i}>
        {frame < 800 ? (
          <GlassBlock
            pos={pos}
            size={size}
            color={color}
            opacity={opacity}
            faceTex={assets[i].face.tex}
            faceSize={[assets[i].face.wPx * FACE_SCALE, assets[i].face.hPx * FACE_SCALE]}
            faceOpacity={faceIn * (1 - morph) * (1 - collapse)}
            backTex={assets[i].vtex}
            backSize={[strips.w * 0.98, strips.h * 0.98]}
            backOpacity={vecIn * (1 - collapse)}
            rotY={flip * Math.PI}
            glow={glow + vecIn * 0.15}
            time={t + i}
          />
        ) : null}
        {rv > 0.001 ? (
          <GlassBlock
            pos={[row[i].cx, Y.tok, 0]}
            size={[row[i].w, BLOCK_H, BLOCK_D]}
            color={color}
            opacity={rv}
            faceTex={assets[i].face.tex}
            faceSize={[assets[i].face.wPx * FACE_SCALE, assets[i].face.hPx * FACE_SCALE]}
            faceOpacity={rv}
            glow={0.25}
            time={t + i}
          />
        ) : null}
      </group>
    );
  });
  // token ids under each block
  const idA = win(frame, 372, 600, 30, 24);
  idMats.forEach((m, i) => (m.uniforms.uOpacity.value = idA * prog(frame, 372 + i * 6, 400 + i * 6)));
  return (
    <group>
      {blocks}
      {idA > 0.001
        ? assets.map((a, i) => (
            <mesh key={i} material={idMats[i]} position={[row[i].cx, Y.tok - 0.56, 0.1]}>
              <planeGeometry args={[0.2 * a.id.aspect, 0.2]} />
            </mesh>
          ))
        : null}
      <Flares items={flares} />
    </group>
  );
};

/* ───────────── sub-word example: "Tokenization" → "Token" + "ization" ───────────── */
export const Subword: React.FC = () => {
  const frame = useCurrentFrame();
  const parts = (tokens.samples as Record<string, {id: number; text: string}[]>)['Tokenization'];
  const assets = useMemo(
    () =>
      parts.map((p) => ({
        face: tokenFaceTexture(p.text, '#fff'),
        id: labelTexture(String(p.id), {family: FONT.mono, size: 64, weight: 400}),
      })),
    [parts],
  );
  const idMats = useMemo(() => assets.map((a) => makeTextMat(a.id.tex, '#9cf7d6')), [assets]);
  if (frame < 420 || frame > 610) return null;
  const vis = win(frame, 428, 592, 30, 26);
  const split = prog(frame, 492, 530, easeOutBack);
  const lay = rowLayout(
    parts.map((p) => p.text),
    lerp(0.0, 0.2, split),
    0.1,
  );
  const y = Y.tok - 1.85;
  const scanX = lerp(lay[0].cx - lay[0].w / 2, lay[1].cx + lay[1].w / 2, prog(frame, 452, 494, easeInOutCubic));
  const scanA = win(frame, 452, 496, 8, 10);
  const flares: Flare[] = [];
  if (scanA > 0.01) {
    for (let k = 0; k < 6; k++) flares.push({p: [scanX, y - 0.3 + k * 0.12, BLOCK_D / 2 + 0.02], a: scanA * 0.6, s: 0.12, c: '#c8ffe9'});
  }
  const sp = frame >= 494 ? Math.exp(-(frame - 494) / 12) : 0;
  if (sp > 0.01) flares.push({p: [(lay[0].cx + lay[0].w / 2 + lay[1].cx - lay[1].w / 2) / 2, y, 0.2], a: sp * 1.6, s: 0.6, c: '#effff8'});
  idMats.forEach((m) => (m.uniforms.uOpacity.value = vis * prog(frame, 520, 548)));
  return (
    <group>
      {parts.map((p, i) => (
        <GlassBlock
          key={i}
          pos={[lay[i].cx, y, 0]}
          size={[lay[i].w, BLOCK_H * 0.92, BLOCK_D]}
          color={i === 0 ? '#3fd6d0' : '#9cf7d6'}
          opacity={vis}
          faceTex={assets[i].face.tex}
          faceSize={[assets[i].face.wPx * FACE_SCALE, assets[i].face.hPx * FACE_SCALE]}
          faceOpacity={vis}
          glow={sp * 0.8}
          time={frame / 60}
        />
      ))}
      {assets.map((a, i) => (
        <mesh key={i} material={idMats[i]} position={[lay[i].cx, y - 0.53, 0.1]}>
          <planeGeometry args={[0.2 * a.id.aspect, 0.2]} />
        </mesh>
      ))}
      <Flares items={flares} />
    </group>
  );
};
