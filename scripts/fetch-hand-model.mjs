// Downloads the MediaPipe Hand Landmarker model (Apache-2.0, Google) for fully local hosting.
// If this file is missing, the app falls back to Google's public model URL at runtime.
import fs from 'node:fs';
import path from 'node:path';
const URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const out = path.resolve('public/models/hand_landmarker.task');
fs.mkdirSync(path.dirname(out), { recursive: true });
const res = await fetch(URL);
if (!res.ok) throw new Error('download failed: ' + res.status);
fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
console.log('[hlm] saved', out, fs.statSync(out).size, 'bytes');
