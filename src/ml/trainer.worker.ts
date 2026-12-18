/// <reference lib="webworker" />
// Runs training off the main thread so rendering and hand tracking stay smooth.
import { TrainerCore } from './trainerCore';
import type { LabConfig } from './arch';

export type WorkerIn =
  | { type: 'init'; config: LabConfig }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'step' }
  | { type: 'epoch' }
  | { type: 'setLr'; lr: number }
  | { type: 'setSpeed'; epochsPerSecond: number };

let core: TrainerCore | null = null;
let playing = false;
let speed = 0; // 0 = as fast as possible
let timer: ReturnType<typeof setTimeout> | null = null;
let lastPost = 0;

const post = (withGradients = false, lastBatch?: { indices: number[]; loss: number }) => {
  if (!core) return;
  const report = core.report(withGradients, lastBatch);
  (self as unknown as Worker).postMessage({ type: 'report', playing, data: { ...report, train: core.train, val: core.val } });
};

function loop() {
  if (!core || !playing) return;
  const start = performance.now();
  if (speed > 0) {
    core.runEpoch();
  } else {
    while (performance.now() - start < 14) core.step();
  }
  if (core.epoch >= 5000) playing = false;
  const now = performance.now();
  if (now - lastPost > 90 || !playing) {
    lastPost = now;
    post();
  }
  timer = setTimeout(loop, speed > 0 ? Math.max(0, 1000 / speed - (performance.now() - start)) : 0);
}

self.onmessage = (e: MessageEvent<WorkerIn>) => {
  const m = e.data;
  switch (m.type) {
    case 'init':
      playing = false;
      if (timer) clearTimeout(timer);
      core = new TrainerCore(m.config);
      post();
      break;
    case 'play':
      if (!core || playing) break;
      playing = true;
      loop();
      break;
    case 'pause':
      playing = false;
      if (timer) clearTimeout(timer);
      post();
      break;
    case 'step':
      if (!core) break;
      playing = false;
      post(true, core.step());
      break;
    case 'epoch':
      if (!core) break;
      playing = false;
      core.runEpoch();
      post();
      break;
    case 'setLr':
      core?.net.setLearningRate(m.lr);
      break;
    case 'setSpeed':
      speed = m.epochsPerSecond;
      break;
  }
};
