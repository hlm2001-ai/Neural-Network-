import * as THREE from 'three';
import {useMemo} from 'react';
import {useCurrentFrame} from 'remotion';
import {FONT} from '../theme';
import {Y, clamp, easeInOutCubic, easeOutCubic, lerp, prog, rng, win} from '../timeline';
import {SOFT_POINT_FRAG} from './glsl';
import {ADDITIVE} from './util';
import {PROMPT, tokenColor} from './kit';
import {Label} from './Billboard';
import {Flares, type Flare} from './Flares';
import {stripX, strips} from './Tokens';

export const SPACE_C = new THREE.Vector3(0, Y.emb - 1.1, -1);
export const SPACE_R = 3.4;
// Illustrative 3D placement (a simplified projection; real embeddings have thousands of dimensions)
export const EMB: [number, number, number][] = [
  [-2.0, 1.25, 0.7], // The
  [2.05, 1.35, -0.5], // cat
  [0.55, -1.75, 1.4], // sat
  [-1.75, -1.25, -1.2], // on
  [-1.6, 1.05, 1.35], // the
];
const NEIGHBORS: {w: string; p: [number, number, number]; of: number}[] = [
  {w: 'kitten', p: [2.65, 1.95, -0.05], of: 1},
  {w: 'dog', p: [1.45, 2.15, -1.25], of: 1},
  {w: 'tiger', p: [2.85, 0.75, -1.3], of: 1},
  {w: 'sit', p: [1.2, -2.15, 0.85], of: 2},
  {w: 'stood', p: [-0.05, -2.3, 1.95], of: 2},
  {w: 'in', p: [-2.4, -0.7, -1.75], of: 3},
  {w: 'under', p: [-2.45, -1.85, -0.5], of: 3},
  {w: 'a', p: [-2.55, 1.7, 1.45], of: 0},
];
export const embWorld = (i: number) => SPACE_C.clone().add(new THREE.Vector3(...EMB[i]));

const T_SPACE = 690;
const arriveAt = (i: number) => 812 + i * 8;

export const Embeddings: React.FC<{brand: number}> = ({brand}) => {
  const frame = useCurrentFrame();
  const t = frame / 60;
  const {grid, gridMat, cloud, cloudMat, axes, axesMat} = useMemo(() => {
    // lat/long wire sphere
    const seg: number[] = [];
    const R = SPACE_R;
    for (let la = 1; la < 8; la++) {
      const phi = (la / 8) * Math.PI;
      for (let k = 0; k < 96; k++) {
        const a0 = (k / 96) * Math.PI * 2;
        const a1 = ((k + 1) / 96) * Math.PI * 2;
        seg.push(Math.sin(phi) * Math.cos(a0) * R, Math.cos(phi) * R, Math.sin(phi) * Math.sin(a0) * R);
        seg.push(Math.sin(phi) * Math.cos(a1) * R, Math.cos(phi) * R, Math.sin(phi) * Math.sin(a1) * R);
      }
    }
    for (let lo = 0; lo < 12; lo++) {
      const th = (lo / 12) * Math.PI * 2;
      for (let k = 0; k < 64; k++) {
        const p0 = (k / 64) * Math.PI;
        const p1 = ((k + 1) / 64) * Math.PI;
        seg.push(Math.sin(p0) * Math.cos(th) * R, Math.cos(p0) * R, Math.sin(p0) * Math.sin(th) * R);
        seg.push(Math.sin(p1) * Math.cos(th) * R, Math.cos(p1) * R, Math.sin(p1) * Math.sin(th) * R);
      }
    }
    const g = new THREE.BufferGeometry();
    const arr = new Float32Array(seg);
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const prog01 = new Float32Array(arr.length / 3);
    for (let i = 0; i < prog01.length; i++) prog01[i] = i / prog01.length;
    g.setAttribute('aK', new THREE.BufferAttribute(prog01, 1));
    const gm = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uOpacity: {value: 0}, uDraw: {value: 0}},
      vertexShader: `attribute float aK; varying float vK; varying float vZ; void main(){ vK = aK; vec4 mv = modelViewMatrix*vec4(position,1.0); vZ = position.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float uOpacity; uniform float uDraw; varying float vK; varying float vZ;
        void main(){ float a = step(vK, uDraw) * uOpacity * (0.07 + 0.05*smoothstep(-3.4, 3.4, vZ)); gl_FragColor = vec4(vec3(0.3,1.0,0.78)*a, a); }`,
    });
    // vocabulary cloud (faint clusters)
    const r = rng(5);
    const N = 1400;
    const centers = Array.from({length: 14}, () => new THREE.Vector3((r() - 0.5) * 5.2, (r() - 0.5) * 5.2, (r() - 0.5) * 5.2));
    const cp = new Float32Array(N * 3);
    const cs = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const c = centers[i % centers.length];
      const gx = (r() + r() + r() - 1.5) * 0.9;
      const gy = (r() + r() + r() - 1.5) * 0.9;
      const gz = (r() + r() + r() - 1.5) * 0.9;
      const v = new THREE.Vector3(c.x + gx, c.y + gy, c.z + gz);
      if (v.length() > SPACE_R * 0.97) v.setLength(SPACE_R * (0.6 + r() * 0.35));
      cp.set([v.x, v.y, v.z], i * 3);
      cs[i] = r();
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(cp, 3));
    cg.setAttribute('aSeed', new THREE.BufferAttribute(cs, 1));
    const cm = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uOpacity: {value: 0}, uTime: {value: 0}},
      vertexShader: /* glsl */ `uniform float uOpacity; uniform float uTime; attribute float aSeed; varying vec3 vColor; varying float vAlpha;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp(mix(0.03, 0.07, aSeed) * projectionMatrix[1][1]*960.0 / -mv.z, 0.0, 24.0);
          vAlpha = uOpacity * (0.25 + 0.35*sin(uTime*1.3 + aSeed*40.0)*0.5 + 0.2);
          vColor = mix(vec3(0.07,0.88,0.63), vec3(0.6,1.0,0.86), aSeed); }`,
      fragmentShader: SOFT_POINT_FRAG,
    });
    // axes
    const ax = new Float32Array([-4, 0, 0, 4, 0, 0, 0, -4, 0, 0, 4, 0, 0, 0, -4, 0, 0, 4]);
    const ag = new THREE.BufferGeometry();
    ag.setAttribute('position', new THREE.BufferAttribute(ax, 3));
    const am = new THREE.LineBasicMaterial({color: '#2ee6a6', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false});
    return {grid: g, gridMat: gm, cloud: cg, cloudMat: cm, axes: ag, axesMat: am};
  }, []);
  // vectors from origin to each token point
  const vecGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PROMPT.length * 6 + NEIGHBORS.length * 6), 3));
    return g;
  }, []);
  const vecMat = useMemo(
    () => new THREE.LineBasicMaterial({color: '#9cf7d6', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false}),
    [],
  );
  const simGeo = useMemo(() => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(NEIGHBORS.length * 6 + 6), 3)), []);
  const simMat = useMemo(
    () => new THREE.LineBasicMaterial({color: '#effff8', transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false}),
    [],
  );

  const main = win(frame, T_SPACE, 990, 60, 50);
  const rv = win(frame, 2090, 2470, 60, 60);
  const vis = Math.max(main, rv * 0.9) * (1 - brand);
  if (vis <= 0.001 && !(frame > 680 && frame < 1000)) return null;

  const rot = t * 0.12;
  gridMat.uniforms.uOpacity.value = vis;
  gridMat.uniforms.uDraw.value = Math.max(prog(frame, T_SPACE, T_SPACE + 70, easeOutCubic), rv);
  cloudMat.uniforms.uOpacity.value = vis * Math.max(prog(frame, T_SPACE + 20, T_SPACE + 90), rv);
  cloudMat.uniforms.uTime.value = t;
  axesMat.opacity = 0.22 * vis * Math.max(prog(frame, T_SPACE + 10, T_SPACE + 60), rv);

  // vector arrows + flying glows
  const vp = vecGeo.getAttribute('position') as THREE.BufferAttribute;
  const flares: Flare[] = [];
  PROMPT.forEach((_, i) => {
    const a = prog(frame, arriveAt(i) - 34, arriveAt(i), easeInOutCubic);
    const target = new THREE.Vector3(...EMB[i]);
    const grow = Math.max(prog(frame, arriveAt(i) - 6, arriveAt(i) + 26, easeOutCubic), rv);
    vp.setXYZ(i * 2, 0, 0, 0);
    vp.setXYZ(i * 2 + 1, target.x * grow, target.y * grow, target.z * grow);
    // flight from the strip (world) into the space (local)
    if (frame > arriveAt(i) - 40 && frame < arriveAt(i) + 2) {
      const from = new THREE.Vector3(stripX(i), strips.y, 0).sub(SPACE_C);
      // un-rotate so it lands exactly (space group is rotated)
      from.applyAxisAngle(new THREE.Vector3(0, 1, 0), -rot);
      const p = from.clone().lerp(target, a);
      p.y += Math.sin(a * Math.PI) * 0.8;
      flares.push({p: [p.x, p.y, p.z], a: 1.2, s: 0.55, c: tokenColor(i)});
    }
    const on = Math.max(clamp((frame - arriveAt(i)) / 6), rv) * vis;
    if (on > 0) {
      const pulse = Math.exp(-Math.max(0, frame - arriveAt(i)) / 16);
      flares.push({p: [target.x, target.y, target.z], a: on * (0.9 + pulse), s: 0.42 + pulse * 0.6, c: tokenColor(i)});
      flares.push({p: [target.x, target.y, target.z], a: on, s: 0.12, c: '#ffffff'});
    }
  });
  const nb = Math.max(prog(frame, 858, 896), rv * 0.6) * vis;
  const sp = simGeo.getAttribute('position') as THREE.BufferAttribute;
  NEIGHBORS.forEach((n, k) => {
    const o = EMB[n.of];
    const g = prog(frame, 862 + k * 4, 892 + k * 4, easeOutCubic);
    sp.setXYZ(k * 2, o[0], o[1], o[2]);
    sp.setXYZ(k * 2 + 1, lerp(o[0], n.p[0], g), lerp(o[1], n.p[1], g), lerp(o[2], n.p[2], g));
    if (nb > 0) flares.push({p: n.p, a: nb * 0.8, s: 0.22, c: '#9cf7d6'});
  });
  // "The" and " the" are different tokens with related meanings → close together
  sp.setXYZ(NEIGHBORS.length * 2, EMB[0][0], EMB[0][1], EMB[0][2]);
  sp.setXYZ(NEIGHBORS.length * 2 + 1, EMB[4][0], EMB[4][1], EMB[4][2]);
  sp.needsUpdate = true;
  vp.needsUpdate = true;
  vecGeo.setDrawRange(0, PROMPT.length * 2);
  vecMat.opacity = 0.55 * vis;
  simMat.opacity = 0.35 * nb;
  // centre glow
  flares.push({p: [0, 0, 0], a: vis * 0.5, s: 0.5, c: '#2ee6a6'});

  return (
    <group position={SPACE_C.toArray()} rotation={[0, rot, 0]}>
      <lineSegments geometry={grid} material={gridMat} frustumCulled={false} />
      <points geometry={cloud} material={cloudMat} frustumCulled={false} />
      <lineSegments geometry={axes} material={axesMat} />
      <lineSegments geometry={vecGeo} material={vecMat} frustumCulled={false} />
      <lineSegments geometry={simGeo} material={simMat} frustumCulled={false} />
      <Flares items={flares} />
      {PROMPT.map((tk, i) => (
        <Label
          key={i}
          text={tk.text.trim()}
          pos={[EMB[i][0], EMB[i][1] + 0.56, EMB[i][2]]}
          height={0.66}
          opacity={vis * Math.max(prog(frame, arriveAt(i), arriveAt(i) + 20), rv)}
          opts={{size: 96, weight: 400}}
          parentRotY={rot}
          anchor={i === 0 ? 'right' : i === 4 ? 'left' : 'center'}
        />
      ))}
      {NEIGHBORS.map((n, k) => (
        <Label key={k} text={n.w} pos={[n.p[0], n.p[1] + 0.4, n.p[2]]} height={0.5} opacity={nb * 0.9} color="#9cf7d6" opts={{size: 80, weight: 300}} parentRotY={rot} />
      ))}
    </group>
  );
};

/* "+ position": positional information is added to each token vector */
export const PositionWave: React.FC = () => {
  const frame = useCurrentFrame();
  const geo = useMemo(() => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(200 * 3), 3)), []);
  const mat = useMemo(() => new THREE.LineBasicMaterial({color: '#9cf7d6', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false}), []);
  const vis = win(frame, 700, 752, 18, 14);
  if (vis <= 0.001) return null;
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const sweep = prog(frame, 700, 740, easeInOutCubic);
  const x0 = stripX(0) - 0.8;
  const x1 = stripX(4) + 0.8;
  const flares: Flare[] = [];
  for (let k = 0; k < 200; k++) {
    const u = k / 199;
    const x = lerp(x0, lerp(x0, x1, sweep), u);
    p.setXYZ(k, x, strips.y - 1.62 + Math.sin(u * 14 + frame * 0.08) * 0.09, 0.15);
  }
  p.needsUpdate = true;
  PROMPT.forEach((_, i) => {
    const hit = clamp((lerp(x0, x1, sweep) - stripX(i)) * 3);
    if (hit > 0) flares.push({p: [stripX(i), strips.y - 1.62, 0.16], a: vis * (1 - hit * 0.6), s: 0.3, c: '#c8ffe9'});
  });
  mat.opacity = 0.8 * vis;
  return (
    <group>
      <line>
        <primitive object={geo} attach="geometry" />
        <primitive object={mat} attach="material" />
      </line>
      <Flares items={flares} />
      <Label text="+ position" pos={[x1 + 0.1, strips.y - 1.62, 0.15]} height={0.2} opacity={vis * sweep} color="#9cf7d6" anchor="left" opts={{family: FONT.mono, size: 64, weight: 400}} />
    </group>
  );
};
