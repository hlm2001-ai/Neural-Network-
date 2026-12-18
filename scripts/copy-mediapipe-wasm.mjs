// Copies the MediaPipe Tasks Vision WebAssembly runtime from node_modules into public/,
// so hand tracking runs from this site with no third-party CDN.
import fs from 'node:fs';
import path from 'node:path';
const src = path.resolve('node_modules/@mediapipe/tasks-vision/wasm');
const dst = path.resolve('public/mediapipe/wasm');
fs.mkdirSync(dst, { recursive: true });
for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
console.log('[hlm] MediaPipe wasm copied to public/mediapipe/wasm');
