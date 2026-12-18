import * as THREE from 'three';
import {H, W, Y, PANEL_Z} from './timeline';

type V3 = [number, number, number];
type Key = {f: number; pos: V3; tgt: V3; fov: number; k?: number}; // k = tangent scale (0 = settle on the key)

// One continuous camera journey through the model (frames @60fps).
// Cubic Hermite interpolation through keys → continuous velocity, no stop-start.
export const KEYS: Key[] = [
  {f: 0, pos: [2.4, 1.9, PANEL_Z + 18], tgt: [0, 0.75, PANEL_Z], fov: 36},
  {f: 140, pos: [0.5, 1.0, PANEL_Z + 13.2], tgt: [0, 0.75, PANEL_Z], fov: 36},
  {f: 200, pos: [0.2, 0.5, PANEL_Z + 5.5], tgt: [0, 0.2, PANEL_Z - 4], fov: 38},
  {f: 250, pos: [0, 0.0, 13.0], tgt: [0, -0.45, 0], fov: 38, k: 0.5},
  {f: 420, pos: [-0.7, -0.3, 12.8], tgt: [0, -0.95, 0], fov: 38},
  {f: 560, pos: [0.6, -1.1, 13.2], tgt: [0, -1.55, 0], fov: 38},
  {f: 604, pos: [0.5, -1.4, 13.3], tgt: [0, -1.8, 0], fov: 38},
  {f: 700, pos: [0.3, Y.emb + 5.6, 14.0], tgt: [0, Y.emb + 3.9, 0], fov: 40},
  {f: 755, pos: [1.0, Y.emb + 5.2, 14.2], tgt: [0, Y.emb + 3.5, 0], fov: 40},
  {f: 830, pos: [4.8, Y.emb + 1.4, 14.6], tgt: [0, Y.emb - 0.9, -1], fov: 40},
  {f: 920, pos: [-7.5, Y.emb + 1.0, 12.5], tgt: [0, Y.emb - 1.0, -1], fov: 40},
  {f: 1000, pos: [-0.6, Y.att + 2.2, 14.0], tgt: [0, Y.att - 0.67, 0], fov: 38},
  {f: 1140, pos: [0.8, Y.att + 1.7, 13.8], tgt: [0, Y.att - 0.67, 0], fov: 38},
  {f: 1205, pos: [1.4, Y.att + 0.9, 13.8], tgt: [0, Y.att - 1.6, 0], fov: 38},
  {f: 1290, pos: [5.0, Y.att - 2.4, 16.5], tgt: [0, Y.att - 7.0, 0], fov: 40},
  {f: 1380, pos: [-4.2, Y.att - 12.5, 17.5], tgt: [0, Y.att - 16.0, 0], fov: 40},
  {f: 1460, pos: [0.4, Y.pred + 3.2, 19.0], tgt: [0, Y.pred - 0.13, 0], fov: 38, k: 0.15},
  {f: 1700, pos: [-0.7, Y.pred + 3.0, 18.7], tgt: [0, Y.pred - 0.13, 0], fov: 38, k: 0.5},
  {f: 1880, pos: [0.8, Y.pred + 3.1, 18.9], tgt: [0, Y.pred - 0.13, 0], fov: 38, k: 0.5},
  {f: 2040, pos: [0, Y.pred + 4.0, 20.5], tgt: [0, Y.pred + 0.2, 0], fov: 38, k: 0.4},
  {f: 2200, pos: [26, 30, 62], tgt: [0, -20, 0], fov: 40},
  {f: 2400, pos: [30, 80, 43], tgt: [0, -12, 0], fov: 40},
  {f: 2560, pos: [8, -32.5, 30], tgt: [0, -35.9, 0], fov: 38},
  {f: 2700, pos: [0, -34.4, 18.5], tgt: [0, -36.2, 0], fov: 38},
];

const hermite = (p0: number, p1: number, m0: number, m1: number, t: number, dt: number) => {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * dt * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * dt * m1
  );
};

const tangent = (i: number, get: (k: Key) => number) => {
  if (i === 0 || i === KEYS.length - 1) return 0;
  const a = KEYS[i - 1];
  const b = KEYS[i + 1];
  return ((get(b) - get(a)) / (b.f - a.f)) * (KEYS[i].k ?? 0.85);
};

const interp = (f: number, get: (k: Key) => number) => {
  if (f <= KEYS[0].f) return get(KEYS[0]);
  const last = KEYS[KEYS.length - 1];
  if (f >= last.f) return get(last);
  let i = 0;
  while (i < KEYS.length - 2 && f > KEYS[i + 1].f) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const dt = b.f - a.f;
  const t = (f - a.f) / dt;
  return hermite(get(a), get(b), tangent(i, get), tangent(i + 1, get), t, dt);
};

export type CamState = {pos: THREE.Vector3; tgt: THREE.Vector3; fov: number; roll: number};

export const sampleCamera = (f: number): CamState => {
  const pos = new THREE.Vector3(
    interp(f, (k) => k.pos[0]),
    interp(f, (k) => k.pos[1]),
    interp(f, (k) => k.pos[2]),
  );
  const tgt = new THREE.Vector3(
    interp(f, (k) => k.tgt[0]),
    interp(f, (k) => k.tgt[1]),
    interp(f, (k) => k.tgt[2]),
  );
  // gentle organic "breathing" drift — the camera is never perfectly still
  const t = f / 60;
  const amp = 0.06;
  pos.x += Math.sin(t * 0.53) * amp + Math.sin(t * 1.31 + 1.3) * amp * 0.35;
  pos.y += Math.sin(t * 0.41 + 0.7) * amp * 0.8;
  const roll = Math.sin(t * 0.27 + 0.4) * 0.008;
  return {pos, tgt, fov: interp(f, (k) => k.fov), roll};
};

export const applyCamera = (cam: THREE.PerspectiveCamera, f: number) => {
  const s = sampleCamera(f);
  cam.fov = s.fov;
  cam.aspect = W / H;
  cam.near = 0.1;
  cam.far = 600;
  cam.position.copy(s.pos);
  cam.up.set(Math.sin(s.roll), Math.cos(s.roll), 0);
  cam.lookAt(s.tgt);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
};

const projCam = new THREE.PerspectiveCamera();
/** project a world point to composition pixels (same camera as the 3D render) */
export const project = (f: number, p: [number, number, number]) => {
  applyCamera(projCam, f);
  const v = new THREE.Vector3(...p).project(projCam);
  return {x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, z: v.z, visible: v.z < 1};
};

const qCam = new THREE.PerspectiveCamera();
/** camera orientation at frame f (for billboards) */
export const camQuat = (f: number) => {
  applyCamera(qCam, f);
  return qCam.quaternion.clone();
};
