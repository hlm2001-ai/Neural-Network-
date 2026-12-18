import * as THREE from 'three';
import {rng} from '../timeline';

export const ADDITIVE = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendEquation: THREE.AddEquation,
} as const;

export const col = (hex: string) => new THREE.Color(hex);

export const fibSphere = (n: number, r: number, jitter = 0, seed = 1) => {
  const rand = rng(seed);
  const pts: THREE.Vector3[] = [];
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const rad = Math.sqrt(1 - y * y);
    const th = g * i;
    const rr = r * (1 + (rand() - 0.5) * jitter);
    pts.push(new THREE.Vector3(Math.cos(th) * rad * rr, y * rr, Math.sin(th) * rad * rr));
  }
  return pts;
};

/** connect each point to its k nearest neighbours (deterministic plexus) */
export const plexusEdges = (pts: THREE.Vector3[], k: number, maxDist: number) => {
  const edges: [number, number][] = [];
  const seen = new Set<string>();
  for (let i = 0; i < pts.length; i++) {
    const d = pts
      .map((p, j) => ({j, d: p.distanceTo(pts[i])}))
      .filter((o) => o.j !== i && o.d < maxDist)
      .sort((a, b) => a.d - b.d)
      .slice(0, k);
    for (const {j} of d) {
      const key = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([i, j]);
      }
    }
  }
  return edges;
};

/** sample pixel positions of text drawn on a canvas (for text → particle effects) */
export const sampleText = (
  text: string,
  font: string,
  opts: {step?: number; height?: number; padding?: number} = {},
) => {
  const step = opts.step ?? 3;
  const h = opts.height ?? 160;
  const pad = opts.padding ?? 10;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  c.width = w;
  c.height = h;
  ctx.font = font;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, pad, h / 2);
  const data = ctx.getImageData(0, 0, w, h).data;
  const pts: {x: number; y: number}[] = [];
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      if (data[(y * w + x) * 4 + 3] > 120) pts.push({x: x - pad, y: y - h / 2});
    }
  }
  return {pts, width: w - pad * 2, measure: (s: string) => ctx.measureText(s).width};
};
