import * as THREE from 'three';
import tokens from '../data/tokens.json';
import {FONT, TOKEN_COLORS} from '../theme';
import {ADDITIVE} from './util';

export const PREMULT = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendEquation: THREE.AddEquation,
} as const;

/** Glass: dark tinted body, fresnel rim light, slow internal scan — premultiplied */
export const makeGlass = (hex: string, opts: {body?: number; rim?: number} = {}) =>
  new THREE.ShaderMaterial({
    ...PREMULT,
    side: THREE.FrontSide,
    uniforms: {
      uColor: {value: new THREE.Color(hex)},
      uOpacity: {value: 1},
      uTime: {value: 0},
      uGlow: {value: 0},
      uBody: {value: opts.body ?? 0.16},
      uRim: {value: opts.rim ?? 1.0},
    },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vP = (modelMatrix * vec4(position,1.0)).xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uTime; uniform float uGlow; uniform float uBody; uniform float uRim;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        float ndv = abs(dot(normalize(vN), normalize(vV)));
        float fr = pow(1.0 - ndv, 2.4);
        float scan = pow(0.5 + 0.5*sin(vP.y*3.0 - uTime*1.6 + vP.x*0.7), 12.0) * 0.25;
        vec3 c = uColor * (0.05 + uBody*0.6 + fr*1.25*uRim + scan + uGlow*0.6) + vec3(1.0) * pow(fr, 7.0) * 0.45 * uRim;
        float a = clamp(uBody + fr*0.85*uRim + scan*0.3 + uGlow*0.25, 0.0, 1.0) * uOpacity;
        gl_FragColor = vec4(c * uOpacity, a);
      }`,
  });

/** additive textured plane material (text/labels drawn white, tinted here) */
export const makeTextMat = (tex: THREE.Texture, hex = '#effff8') =>
  new THREE.ShaderMaterial({
    ...ADDITIVE,
    side: THREE.DoubleSide,
    uniforms: {uTex: {value: tex}, uColor: {value: new THREE.Color(hex)}, uOpacity: {value: 1}, uReveal: {value: 1}},
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex; uniform vec3 uColor; uniform float uOpacity; uniform float uReveal; varying vec2 vUv;
      void main(){
        vec4 t = texture2D(uTex, vUv);
        float edge = smoothstep(uReveal, uReveal - 0.08, vUv.x);
        float a = t.a * uOpacity * (uReveal >= 1.0 ? 1.0 : edge);
        vec3 c = mix(uColor, vec3(1.0), 0.0) * t.rgb;
        gl_FragColor = vec4(c * a, a);
      }`,
  });

export type LabelOpts = {
  font?: string;
  size?: number;
  color?: string;
  padX?: number;
  padY?: number;
  weight?: number;
  family?: string;
  draw?: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
};

/** text → CanvasTexture. Returns texture + world aspect (w/h). */
export const labelTexture = (text: string, o: LabelOpts = {}) => {
  const size = o.size ?? 96;
  const family = o.family ?? FONT.en;
  const font = `${o.weight ?? 300} ${size}px "${family}"`;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  ctx.font = font;
  const padX = o.padX ?? size * 0.3;
  const padY = o.padY ?? size * 0.35;
  const w = Math.ceil(ctx.measureText(text).width + padX * 2);
  const h = Math.ceil(size * 1.25 + padY * 2);
  c.width = w;
  c.height = h;
  ctx.font = font;
  ctx.fillStyle = o.color ?? '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, w / 2, h / 2 + size * 0.04);
  o.draw?.(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return {tex, aspect: w / h, w, h};
};

/* ───────── token layout shared by every stage (single source of truth) ───────── */
export const PROMPT = tokens.prompt as {id: number; text: string}[];
export const CONT = tokens.continuation as {id: number; text: string}[];
export const TOKEN_FONT_PX = 120;
export const FACE_SCALE = 0.0024; // world units per canvas px on token faces
export const BLOCK_H = 0.56;
export const BLOCK_D = 0.3;

const measureCtx = () => {
  const c = document.createElement('canvas').getContext('2d')!;
  c.font = `300 ${TOKEN_FONT_PX}px "${FONT.en}"`;
  return c;
};

/** width of the visible glyph part (leading space shown as a small marker) */
export const SPACE_MARK_PX = 46;
export const tokenFaceWidthPx = (t: string) => {
  const ctx = measureCtx();
  const lead = t.startsWith(' ');
  return ctx.measureText(t.trimStart()).width + (lead ? SPACE_MARK_PX : 0);
};

export const rowLayout = (texts: string[], gap = 0.12, pad = 0.12) => {
  const widths = texts.map((t) => tokenFaceWidthPx(t) * FACE_SCALE + pad * 2);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (texts.length - 1);
  let x = -total / 2;
  return widths.map((w) => {
    const cx = x + w / 2;
    x += w + gap;
    return {cx, w};
  });
};

export const tokenColor = (i: number) => TOKEN_COLORS[i % TOKEN_COLORS.length];

/** draws a token face: subtle "space" marker + the word */
export const tokenFaceTexture = (t: string, hex: string) => {
  const lead = t.startsWith(' ');
  const word = t.trimStart();
  const ctx0 = measureCtx();
  const ww = ctx0.measureText(word).width;
  const padX = 40;
  const w = Math.ceil(ww + (lead ? SPACE_MARK_PX : 0) + padX * 2);
  const h = 200;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.font = `300 ${TOKEN_FONT_PX}px "${FONT.en}"`;
  ctx.textBaseline = 'middle';
  let x = padX;
  if (lead) {
    // "␣" drawn as a delicate bracket so viewers see the space is part of the token
    ctx.strokeStyle = hex;
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + 4, h / 2 + 22);
    ctx.lineTo(x + 4, h / 2 + 38);
    ctx.lineTo(x + SPACE_MARK_PX - 14, h / 2 + 38);
    ctx.lineTo(x + SPACE_MARK_PX - 14, h / 2 + 22);
    ctx.stroke();
    ctx.globalAlpha = 1;
    x += SPACE_MARK_PX;
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillText(word, x, h / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return {tex, aspect: w / h, wPx: w, hPx: h, textStartPx: padX + (lead ? SPACE_MARK_PX : 0)};
};
