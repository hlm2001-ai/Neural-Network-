import * as THREE from 'three';
import {useMemo} from 'react';
import {useCurrentFrame} from 'remotion';
import {FONT} from '../theme';
import {Y, clamp, easeInOutCubic, easeOutCubic, prog, rng, win} from '../timeline';
import {SOFT_POINT_FRAG} from './glsl';
import {ADDITIVE, col} from './util';
import {makeGlass} from './kit';
import {Flares, type Flare} from './Flares';
import {PlexusOrb} from './Background';
import {T_LAND} from './Prediction';

export const INPUT_Y = 4.4;
export const LOOP = new THREE.CatmullRomCurve3([
  new THREE.Vector3(2.4, Y.pred + 2.55, 0),
  new THREE.Vector3(5.2, Y.pred + 3.2, -0.8),
  new THREE.Vector3(11.5, Y.pred + 10, -2),
  new THREE.Vector3(14.5, -34, -2.6),
  new THREE.Vector3(12.5, -9, -2.2),
  new THREE.Vector3(7, INPUT_Y + 1.2, -1.2),
  new THREE.Vector3(2.2, INPUT_Y, 0),
]);
export const SPINE_TOP = INPUT_Y - 0.4;
export const SPINE_BOTTOM = Y.pred - 2.2;

const flowMat = (dir: number) =>
  new THREE.ShaderMaterial({
    ...ADDITIVE,
    uniforms: {uGrow: {value: 0}, uOpacity: {value: 0}, uTime: {value: 0}},
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      uniform float uGrow; uniform float uOpacity; uniform float uTime; varying vec2 vUv;
      void main(){
        float u = vUv.x;
        float body = smoothstep(uGrow, uGrow - 0.03, u);
        float hd = smoothstep(0.04, 0.0, abs(u - uGrow)) * step(uGrow, 0.999);
        float pulse = pow(fract(u * 6.0 ${dir > 0 ? '-' : '+'} uTime * 0.9), 12.0);
        float a = (body * (0.3 + pulse * 1.5) + hd * 2.0) * uOpacity;
        vec3 c = mix(vec3(0.07,0.88,0.63), vec3(0.9,1.0,0.96), clamp(hd + pulse * 0.6, 0.0, 1.0));
        gl_FragColor = vec4(c * a, a);
      }`,
  });

/** the "repeat" loop + central spine + input prompt — the architecture as one system */
export const Architecture: React.FC<{brand: number}> = ({brand}) => {
  const frame = useCurrentFrame();
  const t = frame / 60;
  const loop = useMemo(() => ({geo: new THREE.TubeGeometry(LOOP, 300, 0.06, 8, false), mat: flowMat(1)}), []);
  const spine = useMemo(() => {
    const c = new THREE.LineCurve3(new THREE.Vector3(0, SPINE_TOP, -1.4), new THREE.Vector3(0, SPINE_BOTTOM, -1.4));
    return {geo: new THREE.TubeGeometry(c, 200, 0.045, 8, false), mat: flowMat(1)};
  }, []);
  const input = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 220;
    const ctx = c.getContext('2d')!;
    ctx.font = `300 84px "${FONT.en}"`;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('The cat sat on the mat.', 600, 112);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const textMat = new THREE.MeshBasicMaterial({map: tex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending});
    return {glass: makeGlass('#2ee6a6', {body: 0.12}), textMat};
  }, []);
  const rings = useMemo(
    () =>
      [
        {y: -6, r: 8.5, tilt: 0.22, sp: 0.07},
        {y: -34, r: 11, tilt: -0.16, sp: -0.05},
        {y: -60, r: 8, tilt: 0.18, sp: 0.06},
      ].map((o) => {
        const pts: number[] = [];
        for (let k = 0; k <= 360; k++) {
          const a = (k / 360) * Math.PI * 2;
          pts.push(Math.cos(a) * o.r, 0, Math.sin(a) * o.r);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
        const m = new THREE.LineBasicMaterial({color: '#2ee6a6', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false});
        return {...o, g, m};
      }),
    [],
  );

  // loop grows when the new token is fed back (prediction scene), fully alive in the reveal
  const loopGrow = Math.max(prog(frame, T_LAND + 8, T_LAND + 110, easeInOutCubic), prog(frame, 2050, 2160, easeInOutCubic));
  const rv = win(frame, 2040, 2480, 70, 70) * (1 - brand);
  const loopVis = Math.max(win(frame, T_LAND, 2080, 10, 1), rv) * (1 - brand);
  loop.mat.uniforms.uGrow.value = loopGrow;
  loop.mat.uniforms.uOpacity.value = loopVis * (frame < 2040 ? 0.5 : 0.9);
  loop.mat.uniforms.uTime.value = t;
  spine.mat.uniforms.uGrow.value = prog(frame, 2050, 2190, easeInOutCubic);
  spine.mat.uniforms.uOpacity.value = rv * 0.7;
  spine.mat.uniforms.uTime.value = t;
  input.glass.uniforms.uOpacity.value = rv;
  input.glass.uniforms.uTime.value = t;
  input.textMat.opacity = rv;
  if (loopVis <= 0.001 && rv <= 0.001) return null;

  const flares: Flare[] = [];
  // energy packets travelling: input → down the spine → prediction → up the loop → input
  if (rv > 0.01) {
    for (let k = 0; k < 14; k++) {
      const u = (t * 0.16 + k / 14) % 1;
      const y = SPINE_TOP + (SPINE_BOTTOM - SPINE_TOP) * u;
      flares.push({p: [0, y, -1.4], a: rv * 1.2, s: 1.3, c: '#9cf7d6'});
    }
    for (let k = 0; k < 16; k++) {
      const u = (t * 0.11 + k / 16) % 1;
      if (u < loopGrow) flares.push({p: LOOP.getPointAt(u).toArray() as [number, number, number], a: rv * 1.3, s: 1.6, c: '#c8ffe9'});
    }
  }
  if (loopVis > 0.01 && loopGrow < 1) flares.push({p: LOOP.getPointAt(Math.max(0.001, loopGrow)).toArray() as [number, number, number], a: loopVis * (frame < 2040 ? 0.6 : 1.5), s: frame < 2040 ? 0.45 : 0.8, c: frame < 2040 ? '#9cf7d6' : '#effff8'});
  rings.forEach((r) => (r.m.opacity = rv * 0.45));
  // soft volumetric halo behind the whole system
  if (rv > 0.01) [4, -16, -34, -52, -68].forEach((y, k) => flares.push({p: [0, y, -3], a: rv * 0.22, s: 16 + k * 0.5, c: '#12e0a0'}));

  return (
    <group>
      <mesh geometry={loop.geo} material={loop.mat} frustumCulled={false} />
      {rv > 0.001 ? (
        <>
          <mesh geometry={spine.geo} material={spine.mat} frustumCulled={false} />
          <group position={[0, INPUT_Y, 0]}>
            <mesh material={input.glass} scale={[4.4, 0.8, 0.2]}>
              <boxGeometry args={[1, 1, 1]} />
            </mesh>
            <mesh material={input.textMat} position={[0, 0, 0.11]}>
              <planeGeometry args={[4.0, 0.733]} />
            </mesh>
          </group>
          {rings.map((r, k) => (
            <group key={k} position={[0, r.y, 0]} rotation={[r.tilt, t * r.sp, 0]}>
              <lineLoop geometry={r.g} material={r.m} />
            </group>
          ))}
          {rings.map((r, k) => {
            const a = t * (0.4 + k * 0.1) + k;
            const p = new THREE.Vector3(Math.cos(a) * r.r, 0, Math.sin(a) * r.r).applyEuler(new THREE.Euler(r.tilt, t * r.sp, 0));
            return <Flares key={`rf${k}`} items={[{p: [p.x, r.y + p.y, p.z], a: rv * 1.3, s: 1.4, c: '#9cf7d6'}]} />;
          })}
        </>
      ) : null}
      <Flares items={flares} />
    </group>
  );
};

/* ───────────── Brand: the whole system condenses into the HLM VERSE orb ───────────── */
export const BRAND_C: [number, number, number] = [0, -34, 0];
export const BrandOrb: React.FC = () => {
  const frame = useCurrentFrame();
  const {geo, mat} = useMemo(() => {
    const r = rng(1234);
    const N = 3200;
    const start = new Float32Array(N * 3);
    const end = new Float32Array(N * 3);
    const rnd = new Float32Array(N * 3);
    const color = new Float32Array(N * 3);
    const pal = ['#2ee6a6', '#17c3b2', '#9cf7d6', '#effff8'].map(col);
    for (let i = 0; i < N; i++) {
      const a = r() * Math.PI * 2;
      const rad = 2 + r() * 9;
      start.set([Math.cos(a) * rad, 6 - r() * 80 - BRAND_C[1], Math.sin(a) * rad - 1], i * 3);
      // target: a shell around the orb
      const u = r() * 2 - 1;
      const ph = r() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const R = 2.5 + (r() - 0.5) * 0.35;
      end.set([Math.cos(ph) * s * R, u * R, Math.sin(ph) * s * R], i * 3);
      rnd.set([r(), r(), r()], i * 3);
      const c = pal[Math.floor(r() * pal.length)];
      color.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(start, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 3));
    g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    const m = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uF: {value: 0}, uOpacity: {value: 1}},
      vertexShader: /* glsl */ `
        uniform float uF; uniform float uOpacity; attribute vec3 aEnd; attribute vec3 aRnd; attribute vec3 aColor;
        varying vec3 vColor; varying float vAlpha;
        mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.0,-s, 0.0,1.0,0.0, s,0.0,c); }
        void main(){
          float t0 = 2400.0 + aRnd.x * 50.0;
          float p = clamp((uF - t0) / (90.0 + aRnd.y * 40.0), 0.0, 1.0);
          float e = 1.0 - pow(1.0 - p, 3.0);
          float swirl = (1.0 - e) * (2.5 + aRnd.z * 2.0);
          vec3 pos = rotY(swirl) * mix(position, aEnd, e);
          pos = rotY(uF * 0.004) * pos;
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(mix(0.03, 0.08, aRnd.z) * projectionMatrix[1][1] * 960.0 / -mv.z, 0.0, 30.0);
          vAlpha = uOpacity * smoothstep(0.0, 0.1, p) * (0.4 + 0.6 * sin(uF * 0.05 + aRnd.x * 30.0) * 0.5 + 0.3);
          vColor = aColor;
        }`,
      fragmentShader: SOFT_POINT_FRAG,
    });
    return {geo: g, mat: m};
  }, []);
  if (frame < 2390) return null;
  const grow = prog(frame, 2440, 2560, easeOutCubic);
  const fade = 1 - prog(frame, 2655, 2700);
  mat.uniforms.uF.value = frame;
  mat.uniforms.uOpacity.value = fade;
  const core = clamp((frame - 2470) / 60);
  return (
    <group position={BRAND_C}>
      <points geometry={geo} material={mat} frustumCulled={false} />
      <group scale={0.2 + grow * 0.8}>
        <PlexusOrb position={[0, 0, 0]} radius={2.2} count={300} seed={21} speed={0.12} opacity={grow * fade} pointScale={0.8} breathe={1} />
        <PlexusOrb position={[0, 0, 0]} radius={1.3} count={120} seed={8} speed={-0.2} opacity={grow * fade * 0.8} color="#9cf7d6" pointScale={0.7} />
      </group>
      <Flares
        items={[
          {p: [0, 0, 0], a: core * fade * 0.55, s: 3.2, c: '#12e0a0'},
          {p: [0, 0, 0], a: core * fade * 0.9, s: 0.6, c: '#effff8'},
        ]}
      />
    </group>
  );
};
export const brandFade = (f: number) => prog(f, 2396, 2480, easeInOutCubic);
void easeOutCubic;
