import * as THREE from 'three';
import {useMemo} from 'react';
import {useCurrentFrame} from 'remotion';
import {FONT} from '../theme';
import {PANEL_Z, clamp, prog, easeOutCubic, easeInOutSine} from '../timeline';
import {NOISE} from './glsl';
import {PREMULT} from './kit';

export const PROMPT_TEXT = 'The cat sat on the';
export const PANEL = {w: 4.4, h: 2.5, ppu: 320, cy: 0.3};
export const INPUT = {x: 110, y: 640, size: 64}; // canvas px of typed text (left, middle)
export const T_TYPE0 = 46;
export const T_TYPE1 = 128;
export const T_SEND = 150;
export const T_LIFT = 158;

/** panel canvas px → world */
export const panelPx = (px: number, py: number): [number, number, number] => [
  (px - (PANEL.w * PANEL.ppu) / 2) / PANEL.ppu,
  PANEL.cy + ((PANEL.h * PANEL.ppu) / 2 - py) / PANEL.ppu,
  PANEL_Z + 0.01,
];

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const drawPanel = (ctx: CanvasRenderingContext2D, f: number) => {
  const W = PANEL.w * PANEL.ppu;
  const H = PANEL.h * PANEL.ppu;
  ctx.clearRect(0, 0, W, H);
  // body
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(14, 64, 48, 0.55)');
  g.addColorStop(1, 'rgba(3, 18, 14, 0.78)');
  roundRect(ctx, 6, 6, W - 12, H - 12, 56);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 2.5;
  const b = ctx.createLinearGradient(0, 0, W, H);
  b.addColorStop(0, 'rgba(156, 247, 214, 0.85)');
  b.addColorStop(0.5, 'rgba(18, 224, 160, 0.25)');
  b.addColorStop(1, 'rgba(23, 195, 178, 0.7)');
  ctx.strokeStyle = b;
  ctx.stroke();
  // header
  const t = f / 60;
  ctx.fillStyle = `rgba(46, 230, 166, ${0.75 + 0.25 * Math.sin(t * 3)})`;
  ctx.beginPath();
  ctx.arc(76, 74, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `400 30px "${FONT.mono}"`;
  ctx.fillStyle = 'rgba(200, 255, 233, 0.75)';
  ctx.textBaseline = 'middle';
  ctx.fillText('HLM VERSE  ·  AI', 104, 76);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(200, 255, 233, 0.4)';
  ctx.fillText('● ● ●', W - 64, 76);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(156, 247, 214, 0.12)';
  ctx.fillRect(56, 128, W - 112, 2);
  // assistant line
  ctx.font = `300 46px "${FONT.en}"`;
  ctx.fillStyle = 'rgba(220, 255, 240, 0.55)';
  ctx.fillText('Ask me anything.', 76, 236);
  // faint skeleton lines (premium UI detail)
  ctx.fillStyle = 'rgba(156, 247, 214, 0.07)';
  roundRect(ctx, 76, 300, 520, 22, 11);
  ctx.fill();
  roundRect(ctx, 76, 344, 360, 22, 11);
  ctx.fill();
  // input field
  roundRect(ctx, 56, 556, W - 112, 168, 84);
  ctx.fillStyle = 'rgba(18, 224, 160, 0.06)';
  ctx.fill();
  const focus = clamp((f - 20) / 20);
  ctx.strokeStyle = `rgba(46, 230, 166, ${0.35 + 0.45 * focus})`;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // typed text
  const n = Math.floor(clamp((f - T_TYPE0) / (T_TYPE1 - T_TYPE0)) * PROMPT_TEXT.length);
  const typed = f >= T_LIFT ? '' : PROMPT_TEXT.slice(0, n);
  ctx.font = `300 ${INPUT.size}px "${FONT.en}"`;
  ctx.fillStyle = '#effff8';
  ctx.fillText(typed, INPUT.x, INPUT.y + 2);
  if (f < T_SEND) {
    const tw = ctx.measureText(typed).width;
    const blink = f < T_TYPE1 || Math.floor(f / 24) % 2 === 0;
    if (blink) {
      ctx.fillStyle = 'rgba(156, 247, 214, 0.95)';
      ctx.fillRect(INPUT.x + tw + 6, INPUT.y - 34, 3.5, 68);
    }
  } else if (f < T_LIFT) {
    // nothing
  } else {
    ctx.font = `300 46px "${FONT.en}"`;
    ctx.fillStyle = 'rgba(220, 255, 240, 0.3)';
    ctx.fillText('Thinking in tokens…', INPUT.x, INPUT.y + 2);
  }
  // send button
  const ready = clamp((f - T_TYPE1 + 6) / 14);
  const press = f >= T_SEND ? Math.exp(-(f - T_SEND) / 10) : 0;
  const r = 54 * (1 - press * 0.12);
  const bx = W - 140;
  const by = INPUT.y;
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  const sg = ctx.createRadialGradient(bx, by - 20, 4, bx, by, r);
  sg.addColorStop(0, `rgba(200, 255, 233, ${0.25 + 0.75 * ready})`);
  sg.addColorStop(1, `rgba(18, 224, 160, ${0.18 + 0.7 * ready})`);
  ctx.fillStyle = sg;
  ctx.fill();
  if (press > 0.01) {
    ctx.beginPath();
    ctx.arc(bx, by, r + 30 * (1 - press) + 4, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(156, 247, 214, ${press})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.strokeStyle = ready > 0.5 ? '#02140e' : 'rgba(220,255,240,0.6)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bx, by + 22);
  ctx.lineTo(bx, by - 22);
  ctx.moveTo(bx - 17, by - 6);
  ctx.lineTo(bx, by - 23);
  ctx.lineTo(bx + 17, by - 6);
  ctx.stroke();
};

export const ChatPanel: React.FC = () => {
  const frame = useCurrentFrame();
  const {canvas, ctx, tex, mat, haloMat} = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = PANEL.w * PANEL.ppu;
    canvas.height = PANEL.h * PANEL.ppu;
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = new THREE.ShaderMaterial({
      ...PREMULT,
      side: THREE.DoubleSide,
      uniforms: {uTex: {value: tex}, uDissolve: {value: 0}, uAssemble: {value: 1}, uTime: {value: 0}},
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; uniform float uDissolve; uniform float uAssemble; uniform float uTime; varying vec2 vUv;
        ${NOISE}
        void main(){
          vec4 t = texture2D(uTex, vUv);
          float n = snoise(vec3(vUv*vec2(7.0, 4.0), 1.7)) * 0.5 + 0.5;
          n = mix(n, vUv.x*0.6 + (1.0-vUv.y)*0.4, 0.35);
          // assemble: sweep from left with glowing front
          float aFront = uAssemble * 1.25 - 0.12;
          float vis = smoothstep(aFront, aFront - 0.1, n);
          float aEdge = smoothstep(0.12, 0.0, abs(n - aFront)) * step(uAssemble, 0.999);
          // dissolve: burn away from noise threshold
          float dz = uDissolve * 1.2;
          float keep = smoothstep(dz, dz + 0.06, n);
          float edge = smoothstep(0.07, 0.0, abs(n - dz)) * step(0.001, uDissolve);
          vec3 glow = vec3(0.6, 1.0, 0.85);
          float a = t.a * vis * keep;
          vec3 c = t.rgb * a + glow * (edge + aEdge) * 0.9 * (0.4 + t.a);
          gl_FragColor = vec4(c, max(a, (edge + aEdge) * 0.5 * (0.3 + t.a)));
        }`,
    });
    const haloMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {uOpacity: {value: 1}},
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `uniform float uOpacity; varying vec2 vUv;
        void main(){ vec2 d = (vUv - 0.5) * vec2(1.0, 1.0); float r = length(d * vec2(1.0, 1.6));
        float a = smoothstep(0.62, 0.05, r) * 0.20 * uOpacity; gl_FragColor = vec4(vec3(0.07, 0.88, 0.63), a); }`,
    });
    return {canvas, ctx, tex, mat, haloMat};
  }, []);
  void canvas;
  if (frame > 240) return null;
  drawPanel(ctx, frame);
  tex.needsUpdate = true;
  mat.uniforms.uAssemble.value = prog(frame, 0, 34, easeOutCubic);
  mat.uniforms.uDissolve.value = prog(frame, 176, 226, easeInOutSine);
  mat.uniforms.uTime.value = frame / 60;
  haloMat.uniforms.uOpacity.value = (1 - prog(frame, 170, 220)) * prog(frame, 0, 40);
  const tilt = 1 - prog(frame, 0, 140);
  const float = Math.sin(frame / 60 * 1.1) * 0.03;
  return (
    <group position={[0, float, 0]}>
      <mesh position={[0, PANEL.cy, PANEL_Z - 0.6]} material={haloMat}>
        <planeGeometry args={[PANEL.w * 2.2, PANEL.h * 2.6]} />
      </mesh>
      <group position={[0, PANEL.cy, PANEL_Z]} rotation={[0.06 * tilt, -0.2 * tilt, 0.015 * tilt]}>
        <mesh material={mat}>
          <planeGeometry args={[PANEL.w, PANEL.h]} />
        </mesh>
      </group>
    </group>
  );
};
