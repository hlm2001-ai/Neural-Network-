import * as THREE from 'three';
import {useMemo} from 'react';
import {useCurrentFrame} from 'remotion';
import {NOISE, SOFT_POINT_FRAG} from './glsl';
import {ADDITIVE, col, fibSphere, plexusEdges} from './util';
import {rng} from '../timeline';
import {sampleCamera} from '../camera';
import {FONT} from '../theme';

const PX = /* glsl */ `
float pxScale(){ return projectionMatrix[1][1] * 960.0; }
`;

/* ───────────────── 1. deep particle field, wrapped around the camera ───────────────── */
export const ParticleField: React.FC<{energy: number; count?: number}> = ({energy, count = 9000}) => {
  const frame = useCurrentFrame();
  const {geo, mat} = useMemo(() => {
    const r = rng(11);
    const box = 70;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 3);
    const color = new Float32Array(count * 3);
    const palette = ['#12e0a0', '#17c3b2', '#9cf7d6', '#effff8', '#2ee6a6', '#3fd6d0'].map(col);
    for (let i = 0; i < count; i++) {
      pos.set([r() * box, r() * box, r() * box], i * 3);
      seed.set([r(), r(), r()], i * 3);
      const c = palette[Math.floor(Math.pow(r(), 1.4) * palette.length)];
      color.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    const m = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uTime: {value: 0}, uCam: {value: new THREE.Vector3()}, uBox: {value: box}, uEnergy: {value: 0}},
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uCam; uniform float uBox; uniform float uEnergy;
        attribute vec3 aSeed; attribute vec3 aColor;
        varying vec3 vColor; varying float vAlpha;
        ${PX}
        void main(){
          vec3 p = position;
          p += vec3(sin(uTime*0.13 + aSeed.x*6.283)*1.2, uTime*(0.25 + aSeed.y*0.35), cos(uTime*0.11 + aSeed.z*6.283)*1.2);
          vec3 rel = mod(p - uCam + uBox*0.5, uBox) - uBox*0.5;
          vec3 world = uCam + rel;
          vec4 mv = viewMatrix * vec4(world, 1.0);
          float edge = 1.0 - smoothstep(0.32, 0.5, max(max(abs(rel.x),abs(rel.y)),abs(rel.z))/uBox);
          float size = mix(0.035, 0.16, pow(aSeed.x, 4.0)) * (1.0 + uEnergy*0.6);
          gl_PointSize = clamp(size * pxScale() / -mv.z, 0.0, 48.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.55 + 0.45*sin(uTime*(0.7 + aSeed.y*2.2) + aSeed.z*40.0);
          vAlpha = edge * tw * smoothstep(0.8, 4.0, -mv.z) * (0.55 + uEnergy*0.8) * mix(1.0, 0.35, smoothstep(30.0, 60.0, -mv.z));
          vColor = aColor;
        }`,
      fragmentShader: SOFT_POINT_FRAG,
    });
    return {geo: g, mat: m};
  }, [count]);
  const cam = sampleCamera(frame);
  mat.uniforms.uTime.value = frame / 60;
  mat.uniforms.uCam.value.copy(cam.pos);
  mat.uniforms.uEnergy.value = energy;
  return <points geometry={geo} material={mat} frustumCulled={false} />;
};

/* ───────────────── 2. flowing emerald aurora ribbon (particle silk) far behind ───────────────── */
export const Aurora: React.FC<{opacity: number}> = ({opacity}) => {
  const frame = useCurrentFrame();
  const {geo, mat} = useMemo(() => {
    const nx = 300;
    const ny = 140;
    const pos = new Float32Array(nx * ny * 3);
    let k = 0;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        pos[k++] = i / (nx - 1);
        pos[k++] = j / (ny - 1);
        pos[k++] = 0;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uTime: {value: 0}, uOpacity: {value: 1}, uC1: {value: col('#12e0a0')}, uC2: {value: col('#17c3b2')}, uC3: {value: col('#c9ffe9')}},
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uOpacity; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;
        varying vec3 vColor; varying float vAlpha;
        ${NOISE}
        ${PX}
        void main(){
          float u = position.x; float v = position.y;
          float t = uTime*0.06;
          float x = (u - 0.5) * 150.0;
          float center = sin(u*3.2 + t*2.0)*0.18 + snoise(vec3(u*1.6, t, 0.0))*0.16;
          float width = 0.10 + 0.06*snoise(vec3(u*2.3, t*1.3, 3.0));
          float vv = (v - 0.5);
          float y = (center + vv * width * 3.0) * 70.0;
          float fold = snoise(vec3(u*3.0, vv*4.0, t*1.5));
          y += fold * 6.0;
          float z = snoise(vec3(u*2.0 + 7.0, vv*3.0, t)) * 14.0;
          vec4 mv = modelViewMatrix * vec4(x, y, z, 1.0);
          float q = vv / (width*1.25); float band = exp(-q*q);
          float sheen = 0.5 + 0.5*snoise(vec3(u*6.0, vv*10.0, t*3.0));
          gl_PointSize = clamp(0.30 * pxScale() / -mv.z * (0.6 + sheen), 1.0, 7.0);
          gl_Position = projectionMatrix * mv;
          vAlpha = band * (0.10 + 0.55*sheen*sheen) * uOpacity * smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.92, u);
          vColor = mix(mix(uC2, uC1, smoothstep(-0.3, 0.6, fold)), uC3, pow(sheen, 6.0)*0.8);
        }`,
      fragmentShader: SOFT_POINT_FRAG,
    });
    return {geo: g, mat: m};
  }, []);
  const cam = sampleCamera(frame);
  mat.uniforms.uTime.value = frame / 60;
  mat.uniforms.uOpacity.value = opacity;
  // follows the camera with parallax (feels infinitely far, yet alive)
  return (
    <points
      geometry={geo}
      material={mat}
      frustumCulled={false}
      position={[cam.pos.x * 0.55, cam.pos.y * 0.82 + 6, -78]}
      rotation={[0, 0, -0.32]}
    />
  );
};

/* ───────────────── 3. rotating plexus orbs (wireframe neural spheres) ───────────────── */
export const PlexusOrb: React.FC<{
  position: [number, number, number];
  radius: number;
  count?: number;
  seed?: number;
  speed?: number;
  opacity?: number;
  color?: string;
  pointScale?: number;
  breathe?: number;
}> = ({position, radius, count = 240, seed = 3, speed = 0.05, opacity = 1, color = '#2ee6a6', pointScale = 1, breathe = 0}) => {
  const frame = useCurrentFrame();
  const {lineGeo, ptGeo, lineMat, ptMat} = useMemo(() => {
    const pts = fibSphere(count, radius, 0.35, seed);
    const r = rng(seed * 7);
    // a few points pulled inward → organic, not a perfect ball
    pts.forEach((p) => p.multiplyScalar(r() < 0.18 ? 0.55 + r() * 0.35 : 1));
    const edges = plexusEdges(pts, 3, radius * 0.55);
    const lp = new Float32Array(edges.length * 6);
    const la = new Float32Array(edges.length * 2);
    edges.forEach(([a, b], i) => {
      lp.set([pts[a].x, pts[a].y, pts[a].z, pts[b].x, pts[b].y, pts[b].z], i * 6);
      const s = r();
      la.set([s, s], i * 2);
    });
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    lg.setAttribute('aSeed', new THREE.BufferAttribute(la, 1));
    const pp = new Float32Array(pts.length * 3);
    const ps = new Float32Array(pts.length);
    pts.forEach((p, i) => {
      pp.set([p.x, p.y, p.z], i * 3);
      ps[i] = r();
    });
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    pg.setAttribute('aSeed', new THREE.BufferAttribute(ps, 1));
    const c = col(color);
    const lm = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uTime: {value: 0}, uOpacity: {value: 1}, uColor: {value: c}, uBreathe: {value: 0}},
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uBreathe; attribute float aSeed; varying float vA; varying float vDepth;
        void main(){
          vec3 p = position * (1.0 + uBreathe*0.08*sin(uTime*1.3 + aSeed*6.0));
          vec4 mv = modelViewMatrix * vec4(p,1.0);
          gl_Position = projectionMatrix * mv;
          vA = 0.35 + 0.65*pow(0.5+0.5*sin(uTime*1.1 + aSeed*25.0), 3.0);
          vec4 c = modelViewMatrix * vec4(0.0,0.0,0.0,1.0);
          vDepth = clamp((c.z - mv.z) / ${radius.toFixed(2)} * 0.5 + 0.5, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uOpacity; varying float vA; varying float vDepth;
        void main(){ float a = vA * uOpacity * mix(0.35, 0.18, vDepth) ; gl_FragColor = vec4(uColor*a, a); }`,
    });
    const pm = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uTime: {value: 0}, uOpacity: {value: 1}, uColor: {value: c}, uScale: {value: pointScale}, uBreathe: {value: 0}},
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uOpacity; uniform vec3 uColor; uniform float uScale; uniform float uBreathe;
        attribute float aSeed; varying vec3 vColor; varying float vAlpha;
        ${PX}
        void main(){
          vec3 p = position * (1.0 + uBreathe*0.08*sin(uTime*1.3 + aSeed*6.0));
          vec4 mv = modelViewMatrix * vec4(p,1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.4 + 0.6*pow(0.5+0.5*sin(uTime*1.7 + aSeed*31.0), 2.0);
          gl_PointSize = clamp(uScale * mix(0.06, 0.16, aSeed) * pxScale() / -mv.z, 0.0, 40.0);
          vAlpha = tw * uOpacity;
          vColor = mix(uColor, vec3(0.92,1.0,0.97), step(0.86, aSeed)*0.8);
        }`,
      fragmentShader: SOFT_POINT_FRAG,
    });
    return {lineGeo: lg, ptGeo: pg, lineMat: lm, ptMat: pm};
  }, [count, radius, seed, color, pointScale]);
  const t = frame / 60;
  for (const m of [lineMat, ptMat]) {
    m.uniforms.uTime.value = t;
    m.uniforms.uOpacity.value = opacity;
    m.uniforms.uBreathe.value = breathe;
  }
  if (opacity <= 0.001) return null;
  return (
    <group position={position} rotation={[0.35 + t * speed * 0.4, t * speed, 0.2]}>
      <lineSegments geometry={lineGeo} material={lineMat} frustumCulled={false} />
      <points geometry={ptGeo} material={ptMat} frustumCulled={false} />
    </group>
  );
};

/* ───────────────── 4. falling data streams (information flows down the model) ───────────────── */
export const DataStreams: React.FC<{opacity: number; count?: number}> = ({opacity, count = 150}) => {
  const frame = useCurrentFrame();
  const {mesh, mat} = useMemo(() => {
    const r = rng(77);
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    const off = new Float32Array(count * 3);
    const prm = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      off.set([r(), r(), r()], i * 3);
      prm.set([0.6 + r() * 1.8, 1.5 + r() * 6, r()], i * 3);
    }
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
    g.setAttribute('aPrm', new THREE.InstancedBufferAttribute(prm, 3));
    g.instanceCount = count;
    const m = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uTime: {value: 0}, uCam: {value: new THREE.Vector3()}, uOpacity: {value: 1}},
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uCam; attribute vec3 aOff; attribute vec3 aPrm;
        varying vec2 vUv; varying float vA; varying float vSeed;
        void main(){
          vec3 box = vec3(56.0, 60.0, 50.0);
          vec3 p = aOff * box;
          p.y -= uTime * aPrm.x * 4.0;
          p.z -= 24.0;
          vec3 rel = mod(p - uCam + box*0.5, box) - box*0.5;
          rel.z = p.z - box.z*0.0; // keep them behind the action
          vec3 center = vec3(uCam.x + rel.x, uCam.y + rel.y, -12.0 - aOff.z*40.0);
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 world = center + right * position.x * 0.035 + vec3(0.0,1.0,0.0) * position.y * aPrm.y;
          vec4 mv = viewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * mv;
          vUv = uv; vSeed = aPrm.z;
          vA = (1.0 - smoothstep(0.3, 0.5, abs(rel.y)/box.y)) * (1.0 - smoothstep(0.3, 0.5, abs(rel.x)/box.x));
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; uniform float uTime; varying vec2 vUv; varying float vA; varying float vSeed;
        void main(){
          float head = pow(vUv.y, 0.0 + 1.0) ;
          float tail = smoothstep(1.0, 0.0, vUv.y);
          float g = pow(1.0 - vUv.y, 5.0) * 1.6 + (1.0-vUv.y)*0.25; // bright head at the bottom (falling)
          float x = 1.0 - abs(vUv.x - 0.5)*2.0;
          float a = g * x * vA * uOpacity * (0.5 + 0.5*vSeed) * 0.55;
          vec3 c = mix(vec3(0.07,0.88,0.63), vec3(0.85,1.0,0.95), pow(1.0-vUv.y, 10.0));
          gl_FragColor = vec4(c*a, a);
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return {mesh, mat: m};
  }, [count]);
  mat.uniforms.uTime.value = frame / 60;
  mat.uniforms.uCam.value.copy(sampleCamera(frame).pos);
  mat.uniforms.uOpacity.value = opacity;
  return <primitive object={mesh} />;
};

/* ───────────────── 5. drifting mathematical glyphs & code fragments ───────────────── */
const GLYPHS = [
  'softmax(QKᵀ/√d)', 'Σ wᵢ·vᵢ', 'P(xₜ | x<ₜ)', 'W·x + b', '∂L/∂θ', 'LayerNorm(h)', 'h ∈ ℝᵈ', '0.0731',
  '−0.4418', 'GELU(x)', 'token_id: 8415', 'attn[i, j≤i]', 'logits', 'e^{zᵢ} / Σ e^{zⱼ}', '[0.21, −0.53, 0.88 …]', 'x + Attn(x)',
  'FFN(x)', 'Q = xW_Q', 'K = xW_K', 'V = xW_V', 'd_model', '0.6502', 'next_token()', '∇θ',
];
export const MathGlyphs: React.FC<{opacity: number; count?: number}> = ({opacity, count = 46}) => {
  const frame = useCurrentFrame();
  const {mesh, mat} = useMemo(() => {
    const cols = 4;
    const rows = 6;
    const cw = 512;
    const ch = 112;
    const canvas = document.createElement('canvas');
    canvas.width = cols * cw;
    canvas.height = rows * ch;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = `300 46px "${FONT.mono}", "DejaVu Sans Mono", monospace`;
    GLYPHS.forEach((gl, i) => {
      const cx = (i % cols) * cw + cw / 2;
      const cy = Math.floor(i / cols) * ch + ch / 2;
      ctx.fillText(gl, cx, cy, cw - 20);
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const r = rng(91);
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    const off = new Float32Array(count * 3);
    const prm = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      off.set([r(), r(), r()], i * 3);
      prm.set([i % GLYPHS.length, 0.6 + r() * 0.9, r()], i * 3);
    }
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
    g.setAttribute('aPrm', new THREE.InstancedBufferAttribute(prm, 3));
    g.instanceCount = count;
    const m = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: {uTime: {value: 0}, uCam: {value: new THREE.Vector3()}, uOpacity: {value: 1}, uTex: {value: tex}},
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uCam; attribute vec3 aOff; attribute vec3 aPrm;
        varying vec2 vUv; varying float vA;
        void main(){
          vec3 box = vec3(44.0, 46.0, 1.0);
          vec3 p = aOff * box;
          p.y += uTime * (0.25 + aPrm.z*0.35);
          p.x += sin(uTime*0.1 + aPrm.z*9.0) * 1.5;
          vec3 rel = mod(p - uCam + box*0.5, box) - box*0.5;
          float z = -9.0 - aOff.z * 26.0;
          vec3 center = vec3(uCam.x + rel.x, uCam.y + rel.y, z);
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float s = aPrm.y * 0.8;
          vec3 world = center + right * position.x * s * 4.57 + up * position.y * s;
          vec4 mv = viewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * mv;
          float idx = aPrm.x;
          vec2 cell = vec2(mod(idx, 4.0), 5.0 - floor(idx / 4.0));
          vUv = (cell + uv) / vec2(4.0, 6.0);
          float tw = 0.5 + 0.5*sin(uTime*0.6 + aPrm.z*20.0);
          vA = tw * (1.0 - smoothstep(0.3, 0.5, abs(rel.y)/box.y)) * (1.0 - smoothstep(0.32, 0.5, abs(rel.x)/box.x)) * mix(0.5, 0.18, aOff.z);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; uniform float uOpacity; varying vec2 vUv; varying float vA;
        void main(){
          float t = texture2D(uTex, vUv).a;
          float a = t * vA * uOpacity;
          gl_FragColor = vec4(vec3(0.55,1.0,0.82)*a, a);
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return {mesh, mat: m};
  }, [count]);
  mat.uniforms.uTime.value = frame / 60;
  mat.uniforms.uCam.value.copy(sampleCamera(frame).pos);
  mat.uniforms.uOpacity.value = opacity;
  return <primitive object={mesh} />;
};

/* ───────────────── 6. soft volumetric light shafts from above ───────────────── */
export const LightShafts: React.FC<{opacity: number}> = ({opacity}) => {
  const frame = useCurrentFrame();
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        ...ADDITIVE,
        side: THREE.DoubleSide,
        uniforms: {uTime: {value: 0}, uOpacity: {value: 1}, uSeed: {value: 0}},
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uOpacity; varying vec2 vUv;
          ${NOISE}
          void main(){
            float x = abs(vUv.x - 0.5) * 2.0;
            float beam = pow(1.0 - x, 3.0);
            float fall = smoothstep(0.0, 1.0, vUv.y);
            float n = 0.6 + 0.4 * snoise(vec3(vUv.x*3.0, vUv.y*1.5 + uTime*0.05, uTime*0.08));
            float a = beam * fall * n * uOpacity * 0.06;
            gl_FragColor = vec4(vec3(0.35, 1.0, 0.8) * a, a);
          }`,
      }),
    [],
  );
  const cam = sampleCamera(frame);
  mat.uniforms.uTime.value = frame / 60;
  mat.uniforms.uOpacity.value = opacity;
  const t = frame / 60;
  const shafts = [
    {x: -7, w: 5, rz: 0.22, z: -14},
    {x: 5, w: 7, rz: -0.18, z: -20},
    {x: 13, w: 4, rz: -0.3, z: -26},
    {x: -15, w: 6, rz: 0.3, z: -30},
  ];
  return (
    <group position={[cam.pos.x * 0.7, cam.pos.y * 0.92, 0]}>
      {shafts.map((s, i) => (
        <mesh key={i} material={mat} position={[s.x + Math.sin(t * 0.2 + i) * 0.8, 4, s.z]} rotation={[0, 0, s.rz + Math.sin(t * 0.15 + i * 2) * 0.03]} frustumCulled={false}>
          <planeGeometry args={[s.w, 46]} />
        </mesh>
      ))}
    </group>
  );
};

/* ───────────────── 7. organic wireframe wave terrain ───────────────── */
export const WaveField: React.FC<{position: [number, number, number]; opacity: number; size?: number}> = ({position, opacity, size = 140}) => {
  const frame = useCurrentFrame();
  const {geo, mat, ptMat} = useMemo(() => {
    const g = new THREE.PlaneGeometry(size, size, 110, 110);
    g.rotateX(-Math.PI / 2);
    const vs = /* glsl */ `
      uniform float uTime; uniform float uOpacity; varying float vA; varying float vH;
      ${NOISE}
      ${PX}
      void main(){
        vec3 p = position;
        float t = uTime * 0.12;
        float h = snoise(vec3(p.x*0.035, p.z*0.035, t)) * 4.5 + snoise(vec3(p.x*0.09, p.z*0.09, t*1.7)) * 1.2;
        p.y += h;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        float r = length(p.xz) / ${(size / 2).toFixed(1)};
        vA = (1.0 - smoothstep(0.45, 1.0, r)) * uOpacity;
        vH = h;
        #ifdef POINTS
        gl_PointSize = clamp(0.12 * pxScale() / -mv.z, 0.0, 10.0);
        #endif
      }`;
    const m = new THREE.ShaderMaterial({
      ...ADDITIVE,
      wireframe: true,
      uniforms: {uTime: {value: 0}, uOpacity: {value: 1}},
      vertexShader: vs,
      fragmentShader: /* glsl */ `
        varying float vA; varying float vH;
        void main(){ float a = vA * (0.10 + 0.14*smoothstep(-3.0, 4.0, vH)); gl_FragColor = vec4(vec3(0.1,0.9,0.66)*a, a); }`,
    });
    const pm = new THREE.ShaderMaterial({
      ...ADDITIVE,
      defines: {POINTS: 1},
      uniforms: {uTime: {value: 0}, uOpacity: {value: 1}},
      vertexShader: vs,
      fragmentShader: /* glsl */ `
        varying float vA; varying float vH;
        void main(){ float d = length(gl_PointCoord-0.5)*2.0; if(d>1.0) discard; float a = vA * (1.0-d) * (0.25 + 0.5*smoothstep(0.0, 5.0, vH)); gl_FragColor = vec4(vec3(0.6,1.0,0.86)*a, a); }`,
    });
    return {geo: g, mat: m, ptMat: pm};
  }, [size]);
  for (const m of [mat, ptMat]) {
    m.uniforms.uTime.value = frame / 60;
    m.uniforms.uOpacity.value = opacity;
  }
  if (opacity <= 0.001) return null;
  return (
    <group position={position}>
      <mesh geometry={geo} material={mat} frustumCulled={false} />
      <points geometry={geo} material={ptMat} frustumCulled={false} />
    </group>
  );
};
