// Render preview stills for QA: node scripts/stills.mjs 0 120 300 ...  (frames)
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition, openBrowser} from '@remotion/renderer';
import path from 'node:path';
import fs from 'node:fs';

const frames = process.argv.slice(2).map(Number);
const outDir = path.resolve('out/stills');
fs.mkdirSync(outDir, {recursive: true});
const serveUrl = await bundle({entryPoint: path.resolve('src/index.ts')});
const chromiumOptions = {gl: 'swangle'};
const browser = await openBrowser('chrome', {chromiumOptions});
const composition = await selectComposition({serveUrl, id: process.env.COMP ?? 'InsideAI01', puppeteerInstance: browser, chromiumOptions});
for (const frame of frames) {
  const t0 = Date.now();
  const output = path.join(outDir, `f${String(frame).padStart(4, '0')}.jpg`);
  await renderStill({composition, serveUrl, frame, output, imageFormat: 'jpeg', jpegQuality: 85, puppeteerInstance: browser, chromiumOptions, scale: Number(process.env.SCALE ?? 0.5)});
  console.log(`frame ${frame} → ${output} (${Date.now() - t0} ms)`);
}
await browser.close({silent: true});
