import * as THREE from 'three';
import {useMemo} from 'react';
import {useCurrentFrame} from 'remotion';
import {Y, clamp, easeInOutCubic, easeOutBack, easeOutCubic, lerp, prog, win} from '../timeline';
import {ADDITIVE} from './util';
import {BLOCK_D, BLOCK_H, CONT, FACE_SCALE, PROMPT, makeGlass, rowLayout, tokenColor, tokenFaceTexture} from './kit';
import {Flares, type Flare} from './Flares';
import {GlassBlock, unitBox} from './Tokens';
import {STACK_BOTTOM, colX} from './Attention';

export const CHIP_Y = Y.pred + 2.55;
export const CHIP_S = 0.72;
export const BAR_BASE = Y.pred - 1.85;
export const BAR_MAX = 3.4;
export const barX = (b: number) => (b - 1.5) * 1.0;
// Illustrative probabilities (as stated on screen) — not measured model outputs
export const DIST1 = [
  {w: 'mat', p: 0.65},
  {w: 'floor', p: 0.2},
  {w: 'chair', p: 0.1},
  {w: 'roof', p: 0.05},
];
export const DIST2 = [
  {w: '.', p: 0.58},
  {w: 'and', p: 0.18},
  {w: ',', p: 0.14},
  {w: 'with', p: 0.1},
];
export const HOPS = [
  {f: 1652, b: 1},
  {f: 1663, b: 3},
  {f: 1675, b: 0},
  {f: 1688, b: 2},
  {f: 1703, b: 1},
  {f: 1720, b: 0},
  {f: 1740, b: 2},
  {f: 1764, b: 0},
];
export const HOPS2 = [
  {f: 1924, b: 2},
  {f: 1934, b: 1},
  {f: 1946, b: 0},
];
export const T_BEAM = 1446;
export const T_BARS = 1500;
export const T_PICK = 1764;
export const T_FLY = 1784;
export const T_LAND = 1838;
export const T_SWAP = 1880;
export const T_PICK2 = 1946;
export const T_LAND2 = 1990;

export const barHeight = (f: number, b: number) => {
  const rise = prog(f, T_BARS + b * 16, T_BARS + 46 + b * 16, easeOutBack);
  const swap = prog(f, T_SWAP, T_SWAP + 36, easeInOutCubic);
  const p = lerp(DIST1[b].p, DIST2[b].p, swap);
  return Math.max(0.02, p * BAR_MAX * rise);
};

export const chipTexts = (f: number) => {
  const t = PROMPT.map((p) => p.text);
  if (f >= T_LAND) t.push(CONT[0].text);
  if (f >= T_LAND2) t.push(CONT[1].text);
  return t;
};

/** chip layout incl. the empty slot for the next token */
export const chipLayout = (f: number) => {
  const all = [...PROMPT.map((p) => p.text), CONT[0].text, CONT[1].text];
  const layN = (count: number) => rowLayout(all.slice(0, count), 0.1).map((l) => ({cx: l.cx * CHIP_S, w: l.w * CHIP_S}));
  const a = layN(PROMPT.length + 1);
  const b = layN(PROMPT.length + 2);
  const m = prog(f, T_LAND + 6, T_LAND + 44, easeInOutCubic);
  return b.map((lb, i) => {
    const la = a[i] ?? lb;
    return {cx: lerp(la.cx, lb.cx, m), w: lb.w};
  });
};

export const Prediction: React.FC<{brand: number}> = ({brand}) => {
  const frame = useCurrentFrame();
  const t = frame / 60;
  const faces = useMemo(() => [...PROMPT, ...CONT].map((p, i) => tokenFaceTexture(p.text, tokenColor(i))), []);
  const barMats = useMemo(() => DIST1.map((_, b) => makeGlass(b === 0 ? '#2ee6a6' : '#17c3b2', {body: 0.1})), []);
  const coreMats = useMemo(
    () => DIST1.map(() => new THREE.MeshBasicMaterial({color: '#2ee6a6', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false})),
    [],
  );
  const slotMat = useMemo(() => makeGlass('#9cf7d6', {body: 0.02, rim: 0.7}), []);
  const beam = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(colX(4), STACK_BOTTOM + 0.4, 0),
      new THREE.Vector3(colX(4) + 1.0, Y.pred + 6.0, -1.0),
      new THREE.Vector3(3.3, Y.pred + 2.6, -1.4),
      new THREE.Vector3(2.2, Y.pred + 0.9, -1.3),
      new THREE.Vector3(0, Y.pred + 0.6, -1.2),
    ]);
    const geo = new THREE.TubeGeometry(curve, 120, 0.035, 8, false);
    const mat = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uGrow: {value: 0}, uOpacity: {value: 0}, uTime: {value: 0}},
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `uniform float uGrow; uniform float uOpacity; uniform float uTime; varying vec2 vUv;
        void main(){ float u = vUv.x; float body = smoothstep(uGrow, uGrow-0.05, u); float hd = smoothstep(0.06,0.0,abs(u-uGrow))*step(uGrow,0.999);
          float pulse = pow(fract(u*3.0 - uTime*1.4), 8.0);
          float a = (body*(0.35+pulse*1.2) + hd*2.0) * uOpacity; vec3 c = mix(vec3(0.07,0.88,0.63), vec3(0.9,1.0,0.96), clamp(hd+pulse*0.5,0.0,1.0)); gl_FragColor = vec4(c*a, a); }`,
    });
    return {curve, geo, mat};
  }, []);

  const vis = win(frame, 1430, 99999, 30, 1) * (1 - brand);
  if (vis <= 0.001) return null;
  const flares: Flare[] = [];

  // beam from the last position's final representation → output layer
  beam.mat.uniforms.uGrow.value = prog(frame, T_BEAM, T_BEAM + 50, easeInOutCubic);
  beam.mat.uniforms.uOpacity.value = vis * 0.8 * (1 - prog(frame, 1640, 1720) * 0.85);
  beam.mat.uniforms.uTime.value = t;
  const hub = new THREE.Vector3(0, Y.pred + 0.6, -1.2);
  const hubA = prog(frame, T_BEAM + 44, T_BEAM + 56) * vis;
  const hubFlash = frame >= T_BEAM + 50 ? Math.exp(-(frame - T_BEAM - 50) / 16) : 0;
  flares.push({p: hub.toArray() as [number, number, number], a: hubA * (0.6 + hubFlash * 2), s: 0.5 + hubFlash * 1.4, c: '#9cf7d6'});

  // sampling marker
  let marker = -1;
  let markerX = 0;
  const hops = frame < T_SWAP ? HOPS : HOPS2;
  for (let k = 0; k < hops.length; k++) if (frame >= hops[k].f) marker = k;
  if (marker >= 0) {
    const cur = hops[marker];
    const prev = hops[Math.max(0, marker - 1)];
    const m = prog(frame, cur.f, cur.f + 6, easeOutCubic);
    markerX = lerp(barX(prev.b), barX(cur.b), marker === 0 ? 1 : m);
  }
  const final = frame >= T_PICK && frame < T_SWAP ? 0 : frame >= T_PICK2 ? 0 : -1;
  const markerA = (frame < T_SWAP ? win(frame, HOPS[0].f - 4, T_FLY + 10, 6, 16) : win(frame, HOPS2[0].f - 4, T_PICK2 + 30, 6, 16)) * vis;

  const bars = DIST1.map((_, b) => {
    const h = barHeight(frame, b);
    const hovered = marker >= 0 && hops[marker].b === b && markerA > 0.05;
    const picked = final === b;
    const dim = final >= 0 && !picked ? 0.45 : 1;
    const m = barMats[b];
    m.uniforms.uOpacity.value = vis * dim * prog(frame, T_BARS - 10 + b * 16, T_BARS + 10 + b * 16);
    m.uniforms.uTime.value = t;
    m.uniforms.uGlow.value = (hovered ? 0.5 : 0) + (picked ? 0.55 : 0);
    coreMats[b].opacity = vis * dim * (0.16 + (picked ? 0.22 : 0) + (hovered ? 0.15 : 0)) * prog(frame, T_BARS + b * 16, T_BARS + 30 + b * 16);
    // energy filaments from hub to bar tops
    const fil = win(frame, T_BARS + b * 16, T_BARS + 60 + b * 16, 6, 24);
    if (fil > 0.01) {
      const top = new THREE.Vector3(barX(b), BAR_BASE + h, 0);
      for (let q = 0; q < 6; q++) {
        const u = clamp((frame - T_BARS - b * 16) / 40 - q * 0.08);
        flares.push({p: hub.clone().lerp(top, u).toArray() as [number, number, number], a: fil * 0.8 * (1 - q * 0.12), s: 0.16, c: '#c8ffe9'});
      }
    }
    flares.push({p: [barX(b), BAR_BASE + h, 0], a: vis * dim * prog(frame, T_BARS + b * 16, T_BARS + 40 + b * 16) * (0.6 + (picked ? 0.6 : 0)), s: 0.36 + (picked ? 0.3 : 0), c: b === 0 ? '#9cf7d6' : '#3fd6d0'});
    return (
      <group key={b} position={[barX(b), BAR_BASE + h / 2, 0]}>
        <mesh geometry={unitBox} material={m} scale={[0.62, h, 0.4]} renderOrder={2} />
        <mesh material={coreMats[b]} scale={[0.2, Math.max(0.01, h - 0.08), 0.12]}>
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
      </group>
    );
  });
  if (markerA > 0.01) {
    const top = BAR_BASE + barHeight(frame, Math.round((markerX + 1.5 * 1.0) / 1.0)) + 0.45;
    flares.push({p: [markerX, top, 0.1], a: markerA * 1.4, s: 0.55, c: '#effff8'});
    flares.push({p: [markerX, top, 0.1], a: markerA, s: 0.14, c: '#ffffff'});
  }
  // base plate glow line
  flares.push({p: [0, BAR_BASE, 0], a: vis * 0.25, s: 2.2, c: '#12e0a0'});

  // context chips (the running sentence)
  const lay = chipLayout(frame);
  const chipA = prog(frame, 1452, 1500) * vis;
  const texts = chipTexts(frame);
  const chips = texts.map((_, i) => {
    const isNew1 = i === PROMPT.length;
    const isNew2 = i === PROMPT.length + 1;
    const land = isNew1 ? T_LAND : isNew2 ? T_LAND2 : 0;
    const glow = land ? Math.exp(-Math.max(0, frame - land) / 20) * 1.2 : 0;
    const l = lay[i] ?? lay[lay.length - 1];
    return (
      <GlassBlock
        key={i}
        pos={[l.cx, CHIP_Y, 0]}
        size={[l.w, BLOCK_H * CHIP_S, BLOCK_D * CHIP_S]}
        color={tokenColor(i)}
        opacity={chipA}
        faceTex={faces[i].tex}
        faceSize={[faces[i].wPx * FACE_SCALE * CHIP_S, faces[i].hPx * FACE_SCALE * CHIP_S]}
        faceOpacity={chipA}
        glow={glow}
        time={t + i}
      />
    );
  });
  // flying chip(s): from the chosen bar into the slot
  const flying: React.ReactNode[] = [];
  const fly = (k: number, t0: number, t1: number) => {
    if (frame < t0 || frame >= t1) return;
    const idx = PROMPT.length + k;
    const target = chipLayout(t1)[idx];
    const u = prog(frame, t0, t1, easeInOutCubic);
    const from = new THREE.Vector3(barX(0), BAR_BASE + barHeight(frame, 0) + 0.5, 0.2);
    const to = new THREE.Vector3(target.cx, CHIP_Y, 0);
    const p = from.clone().lerp(to, u);
    p.z += Math.sin(u * Math.PI) * 1.6;
    p.x += Math.sin(u * Math.PI) * 0.6;
    const s = lerp(1.15, 1, u);
    flares.push({p: p.toArray() as [number, number, number], a: 1.2 * (1 - u * 0.5), s: 0.9, c: '#9cf7d6'});
    flying.push(
      <GlassBlock
        key={`fly${k}`}
        pos={p.toArray() as [number, number, number]}
        size={[target.w * s, BLOCK_H * CHIP_S * s, BLOCK_D * CHIP_S * s]}
        color={tokenColor(idx)}
        opacity={prog(frame, t0, t0 + 10)}
        faceTex={faces[idx].tex}
        faceSize={[faces[idx].wPx * FACE_SCALE * CHIP_S * s, faces[idx].hPx * FACE_SCALE * CHIP_S * s]}
        faceOpacity={prog(frame, t0, t0 + 10)}
        rotX={Math.sin(u * Math.PI) * -0.4}
        glow={1}
        time={t}
      />,
    );
  };
  fly(0, T_FLY, T_LAND);
  fly(1, T_PICK2 + 6, T_LAND2);
  // empty slot (the position to be predicted)
  const slotIdx = frame < T_LAND ? PROMPT.length : PROMPT.length + 1;
  const slotA = (frame < T_LAND ? win(frame, 1470, T_LAND, 30, 4) : win(frame, T_LAND + 30, T_LAND2, 30, 4)) * vis;
  const slotL = chipLayout(frame)[slotIdx] ?? {cx: 0, w: 0.5};
  slotMat.uniforms.uOpacity.value = slotA * (0.55 + 0.45 * Math.sin(t * 5));
  slotMat.uniforms.uTime.value = t;

  return (
    <group>
      <mesh geometry={beam.geo} material={beam.mat} frustumCulled={false} />
      {bars}
      {chips}
      {flying}
      {slotA > 0.002 ? (
        <mesh geometry={unitBox} material={slotMat} position={[slotL.cx, CHIP_Y, 0]} scale={[Math.max(0.42, slotL.w), BLOCK_H * CHIP_S, BLOCK_D * CHIP_S]} />
      ) : null}
      <Flares items={flares} />
    </group>
  );
};
