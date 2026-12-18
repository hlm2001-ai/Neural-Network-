import * as THREE from 'three';
import {useMemo} from 'react';
import {useCurrentFrame} from 'remotion';
import {Y, clamp, easeInOutCubic, easeInOutSine, easeOutCubic, lerp, prog, win} from '../timeline';
import {ADDITIVE, col} from './util';
import {PROMPT, makeGlass, tokenColor} from './kit';
import {Label} from './Billboard';
import {Flares, type Flare} from './Flares';
import {EMB, SPACE_C} from './Embeddings';
import {unitBox} from './Tokens';

export const N = PROMPT.length;
export const COL_GAP = 0.95;
export const colX = (i: number) => (i - (N - 1) / 2) * COL_GAP;
export const layerY = (k: number) => Y.layer0 - k * Y.layerGap;
export const STACK_BOTTOM = layerY(Y.layers - 1) - 1.0;
export const HEAD_COLORS = ['#2ee6a6', '#3fd6d0', '#c8ffe9'];

/** illustrative causal attention weights: w[head][query][key], key ≤ query (softmax over allowed keys) */
export const WEIGHTS: number[][][] = (() => {
  const score = (h: number, i: number, j: number) => {
    if (h === 0) return j === i - 1 ? 2.2 : j === i ? 0.8 : 0;
    if (h === 1) return j === 1 ? 2.4 : j === i ? 0.6 : 0;
    return j === 0 ? 1.2 : i === 4 && j === 2 ? 1.4 : 0.4;
  };
  return [0, 1, 2].map((h) =>
    Array.from({length: N}, (_, i) => {
      const e = Array.from({length: N}, (_, j) => (j <= i ? Math.exp(score(h, i, j)) : 0));
      const s = e.reduce((a, b) => a + b, 0);
      return e.map((v) => v / s);
    }),
  );
})();

const arcMaterial = (hex: string) =>
  new THREE.ShaderMaterial({
    ...ADDITIVE,
    uniforms: {uGrow: {value: 0}, uOpacity: {value: 0}, uTime: {value: 0}, uColor: {value: col(hex)}, uFlow: {value: 0}},
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      uniform float uGrow; uniform float uOpacity; uniform float uTime; uniform vec3 uColor; uniform float uFlow; varying vec2 vUv;
      void main(){
        float u = vUv.x;
        float body = smoothstep(uGrow, uGrow - 0.06, u);
        float head = smoothstep(0.08, 0.0, abs(u - uGrow)) * step(uGrow, 0.999);
        float pulse = pow(fract(u * 1.5 - uTime * 0.9), 10.0) * uFlow;
        float a = (body * (0.45 + pulse * 1.6) + head * 1.5) * uOpacity;
        vec3 c = mix(uColor, vec3(1.0), clamp(head + pulse * 0.6, 0.0, 1.0));
        gl_FragColor = vec4(c * a, a);
      }`,
  });

type Arc = {h: number; i: number; j: number; w: number; geo: THREE.TubeGeometry; mat: THREE.ShaderMaterial};

const buildArcs = (scale: number, heads: number[], yLift = 0) => {
  const arcs: Arc[] = [];
  for (const h of heads) {
    const th = (h - 1) * 0.62;
    const up = new THREE.Vector3(0, Math.cos(th), Math.sin(th));
    for (let i = 1; i < N; i++)
      for (let j = 0; j < i; j++) {
        const w = WEIGHTS[h][i][j];
        const a = new THREE.Vector3(colX(j), yLift, 0);
        const b = new THREE.Vector3(colX(i), yLift, 0);
        const hgt = (0.32 + 0.26 * (i - j) + h * 0.1) * scale;
        const curve = new THREE.CubicBezierCurve3(a, a.clone().addScaledVector(up, hgt), b.clone().addScaledVector(up, hgt), b);
        const geo = new THREE.TubeGeometry(curve, 48, (0.004 + w * 0.03) * Math.sqrt(scale), 6, false);
        arcs.push({h, i, j, w, geo, mat: arcMaterial(HEAD_COLORS[h])});
      }
  }
  return arcs;
};

/* ───────────── 03 — attention row ───────────── */
export const AttentionRow: React.FC<{brand: number}> = ({brand}) => {
  const frame = useCurrentFrame();
  const t = frame / 60;
  const arcs = useMemo(() => buildArcs(1, [0, 1, 2]), []);
  const orbMats = useMemo(() => PROMPT.map((_, i) => makeGlass(tokenColor(i), {body: 0.12})), []);
  const orbGeo = useMemo(() => new THREE.SphereGeometry(0.2, 40, 24), []);
  const maskMats = useMemo(
    () => Array.from({length: N * N}, () => new THREE.MeshBasicMaterial({color: '#2ee6a6', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false})),
    [],
  );

  const main = win(frame, 930, 1250, 40, 50);
  const rv = win(frame, 2100, 2470, 60, 60) * 0.85;
  const vis = Math.max(main, rv) * (1 - brand);
  if (vis <= 0.001) return null;

  // arrival from embedding space
  const rot = (frame / 60) * 0.12;
  const flares: Flare[] = [];
  const orbPos = PROMPT.map((_, i) => {
    const a = frame >= 2000 ? 1 : prog(frame, 940 + i * 6, 1000 + i * 6, easeInOutCubic);
    const e = new THREE.Vector3(...EMB[i]).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot).add(SPACE_C);
    const r = new THREE.Vector3(colX(i), Y.att, 0);
    const p = e.lerp(r, a);
    p.z += Math.sin(a * Math.PI) * 1.4;
    return p;
  });
  // context mixing: information flows along arcs into the newest token
  const mix = prog(frame, 1110, 1190, easeInOutSine);
  PROMPT.forEach((_, i) => {
    const m = orbMats[i];
    m.uniforms.uOpacity.value = vis;
    m.uniforms.uTime.value = t;
    m.uniforms.uGlow.value = i === N - 1 ? mix * 0.9 : 0.1;
    const p = orbPos[i];
    flares.push({p: [p.x, p.y, p.z], a: vis * (0.9 + (i === N - 1 ? mix * 1.2 : 0)), s: 0.5 + (i === N - 1 ? mix * 0.5 : 0), c: tokenColor(i)});
    flares.push({p: [p.x, p.y, p.z], a: vis, s: 0.1, c: '#ffffff'});
  });

  arcs.forEach((a) => {
    const start = 1010 + a.h * 34 + (a.i === N - 1 ? 0 : 14) + a.j * 3;
    const grow = Math.max(prog(frame, start, start + 34, easeOutCubic), rv > 0.01 ? 1 : 0);
    const focus = a.i === N - 1 ? 1 : 0.3;
    a.mat.uniforms.uGrow.value = grow;
    a.mat.uniforms.uOpacity.value = vis * focus * (0.35 + a.w * 1.4) * (1 - prog(frame, 1200, 1245)) + (rv > 0.01 ? rv * focus * (0.3 + a.w) : 0);
    a.mat.uniforms.uTime.value = t + a.j * 0.2;
    a.mat.uniforms.uFlow.value = 0.4 + (a.i === N - 1 ? mix * 1.6 : 0);
  });

  // causal mask (lower-triangular)
  const maskA = win(frame, 1046, 1200, 30, 30) * (1 - brand);
  const cell = 0.23;
  const maskY = Y.att - 1.72;
  maskMats.forEach((m, k) => {
    const i = Math.floor(k / N);
    const j = k % N;
    const allowed = j <= i;
    const d = prog(frame, 1046 + (i + j) * 4, 1070 + (i + j) * 4);
    m.opacity = maskA * d * (allowed ? 0.12 + WEIGHTS[0][i][j] * 0.55 : 0.035);
    m.color.set(allowed ? (i === N - 1 ? '#9cf7d6' : '#2ee6a6') : '#17c3b2');
  });

  return (
    <group>
      {orbPos.map((p, i) => (
        <mesh key={i} geometry={orbGeo} material={orbMats[i]} position={p} />
      ))}
      {arcs.map((a, k) => (a.mat.uniforms.uOpacity.value > 0.002 ? <mesh key={k} geometry={a.geo} material={a.mat} position={[0, Y.att, 0]} frustumCulled={false} /> : null))}
      <Flares items={flares} />
      {PROMPT.map((tk, i) => (
        <Label
          key={i}
          text={tk.text.trim()}
          pos={[colX(i), Y.att - 0.47, 0.1]}
          height={0.3}
          opacity={vis * Math.max(prog(frame, 990 + i * 6, 1020 + i * 6), rv > 0.01 ? 1 : 0)}
          color={i === N - 1 ? '#effff8' : '#cfeee2'}
          opts={{size: 96, weight: i === N - 1 ? 400 : 300}}
        />
      ))}
      {maskA > 0.002
        ? maskMats.map((m, k) => {
            const i = Math.floor(k / N);
            const j = k % N;
            return (
              <mesh key={k} material={m} position={[(j - 2) * (cell + 0.03), maskY - (i - 2) * (cell + 0.03), 0.3]}>
                <planeGeometry args={[cell, cell]} />
              </mesh>
            );
          })
        : null}
    </group>
  );
};

/* ───────────── Transformer layer stack with residual streams ───────────── */
export const frontY = (f: number) => lerp(Y.att, STACK_BOTTOM - 0.5, prog(f, 1212, 1410, easeInOutSine));

export const LayerStack: React.FC<{brand: number}> = ({brand}) => {
  const frame = useCurrentFrame();
  const t = frame / 60;
  const plates = useMemo(
    () =>
      Array.from({length: Y.layers}, (_, k) => ({
        mat: makeGlass(k % 2 ? '#17c3b2' : '#14c994', {body: 0.06, rim: 0.75}),
        arcs: buildArcs(0.45, [0], 0.07),
      })),
    [],
  );
  const ffn = useMemo(() => {
    // per-position feed-forward "expansion": each column fans out to a ring of hidden units
    const seg: number[] = [];
    for (let i = 0; i < N; i++)
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        seg.push(colX(i), 0.05, 0, colX(i) + Math.cos(a) * 0.34, 0.05, Math.sin(a) * 0.34);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seg), 3));
    return g;
  }, []);
  const ffnMats = useMemo(
    () => plates.map(() => new THREE.LineBasicMaterial({color: '#9cf7d6', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false})),
    [plates],
  );
  const colMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        ...ADDITIVE,
        uniforms: {uTime: {value: 0}, uFront: {value: 0}, uOpacity: {value: 0}, uTop: {value: Y.att}, uBottom: {value: STACK_BOTTOM}},
        vertexShader: `varying float vY; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vY = w.y; gl_Position = projectionMatrix*viewMatrix*w; }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uFront; uniform float uOpacity; uniform float uTop; uniform float uBottom; varying float vY;
          void main(){
            float filled = step(uFront, vY);
            float dh = (vY - uFront) * 2.2; float head = exp(-dh*dh);
            float pulse = pow(fract(-vY * 0.35 - uTime * 1.2), 14.0);
            float a = (filled * (0.25 + pulse * 0.9) + head * 1.6) * uOpacity;
            vec3 c = mix(vec3(0.07,0.88,0.63), vec3(0.85,1.0,0.95), clamp(head + pulse*0.5, 0.0, 1.0));
            gl_FragColor = vec4(c * a, a);
          }`,
      }),
    [],
  );

  const main = win(frame, 1196, 99999, 30, 1);
  const vis = main * (1 - brand);
  if (vis <= 0.001) return null;
  const front = frame > 2040 ? STACK_BOTTOM - 0.5 : frontY(frame);
  const rv = win(frame, 2060, 2470, 60, 60);
  colMat.uniforms.uTime.value = t;
  colMat.uniforms.uFront.value = front;
  colMat.uniforms.uOpacity.value = vis * (1 - prog(frame, 1500, 1580) * 0.55 + rv * 0.4);

  const flares: Flare[] = [];
  const colLen = Y.att - STACK_BOTTOM;
  const plateEls = plates.map((pl, k) => {
    const y = layerY(k);
    const reached = clamp((Y.att - front - (Y.att - y) + 1.4) / 1.4);
    const act = Math.exp(-Math.pow((y - front) / 1.4, 2));
    const settle = frame > 2040 ? 1 : 0;
    const appear = Math.max(easeOutCubic(reached), settle);
    pl.mat.uniforms.uOpacity.value = vis * appear;
    pl.mat.uniforms.uTime.value = t + k;
    pl.mat.uniforms.uGlow.value = act * 0.14 + rv * 0.12;
    pl.arcs.forEach((a) => {
      a.mat.uniforms.uGrow.value = Math.max(prog(frame, 1212 + k * 30 + a.j * 3, 1250 + k * 30 + a.j * 3, easeOutCubic), settle);
      a.mat.uniforms.uOpacity.value = vis * appear * (0.25 + a.w * 1.1) * (0.5 + act * 1.5 + rv * 0.4);
      a.mat.uniforms.uTime.value = t;
      a.mat.uniforms.uFlow.value = 0.3 + act * 2;
    });
    ffnMats[k].opacity = vis * appear * (0.08 + act * 0.5 + rv * 0.08);
    for (let i = 0; i < N; i++) {
      if (act > 0.05)
        for (let q = 0; q < 10; q++) {
          const ang = (q / 10) * Math.PI * 2 + t * 0.4;
          flares.push({p: [colX(i) + Math.cos(ang) * 0.34, y + 0.05, Math.sin(ang) * 0.34], a: act * vis * 0.9, s: 0.09, c: '#c8ffe9'});
        }
      flares.push({p: [colX(i), y + 0.05, 0], a: vis * appear * (0.35 + act * 1.1), s: 0.3 + act * 0.3, c: tokenColor(i)});
    }
    return (
      <group key={k} position={[0, y, 0]}>
        <mesh geometry={unitBox} material={pl.mat} scale={[6.0 * (0.6 + 0.4 * appear), 0.07, 2.4 * (0.6 + 0.4 * appear)]} renderOrder={1} />
        {pl.arcs.map((a, q) => (
          <mesh key={q} geometry={a.geo} material={a.mat} frustumCulled={false} />
        ))}
        <lineSegments geometry={ffn} material={ffnMats[k]} />
      </group>
    );
  });
  return (
    <group>
      {plateEls}
      {PROMPT.map((_, i) => (
        <mesh key={i} material={colMat} position={[colX(i), Y.att - colLen / 2, 0]}>
          <cylinderGeometry args={[0.018, 0.018, colLen, 8, 1, true]} />
        </mesh>
      ))}
      <Flares items={flares} />
    </group>
  );
};
