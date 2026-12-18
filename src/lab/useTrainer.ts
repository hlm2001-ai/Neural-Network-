import { useCallback, useEffect, useRef, useState } from 'react';
import type { LabConfig } from '../ml/arch';
import type { TrainerReport } from '../ml/trainerCore';
import type { Point } from '../ml/datasets';
import type { WorkerIn } from '../ml/trainer.worker';
import { configKey, useLab } from '../state/store';

export type Report = TrainerReport & { train: Point[]; val: Point[] };

/** Owns the training Web Worker for the current configuration. */
export function useTrainer(config: LabConfig, enabled: boolean) {
  const worker = useRef<Worker | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [playing, setPlaying] = useState(false);
  const setTrained = useLab((s) => s.setTrained);
  const key = configKey(config);

  useEffect(() => {
    if (!enabled) return;
    const w = new Worker(new URL('../ml/trainer.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<{ type: 'report'; playing: boolean; data: Report }>) => {
      setReport(e.data.data);
      setPlaying(e.data.playing);
      setTrained({ snapshot: e.data.data.snapshot, epoch: e.data.data.epoch, configKey: key });
    };
    w.postMessage({ type: 'init', config: JSON.parse(key) } satisfies WorkerIn);
    return () => { w.terminate(); worker.current = null; setPlaying(false); };
  }, [key, enabled, setTrained]);

  const send = useCallback((m: WorkerIn) => worker.current?.postMessage(m), []);
  return {
    report,
    playing,
    play: () => send({ type: 'play' }),
    pause: () => send({ type: 'pause' }),
    step: () => send({ type: 'step' }),
    epoch: () => send({ type: 'epoch' }),
    reset: () => send({ type: 'init', config: JSON.parse(key) }),
    setSpeed: (eps: number) => send({ type: 'setSpeed', epochsPerSecond: eps }),
  };
}
