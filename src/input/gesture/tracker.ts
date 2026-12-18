import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { HandInput } from './machine';

const LOCAL_MODEL = './models/hand_landmarker.task';
const REMOTE_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

async function modelPath(): Promise<string> {
  try {
    const r = await fetch(LOCAL_MODEL, { method: 'HEAD' });
    if (r.ok) return LOCAL_MODEL;
  } catch { /* fall through */ }
  return REMOTE_MODEL; // only used if the self-hosted copy was not fetched (npm run fetch:models)
}

export interface Tracker {
  detect(video: HTMLVideoElement, t: number): HandInput[];
  close(): void;
  delegate: 'GPU' | 'CPU';
}

/** Loads MediaPipe Hand Landmarker (runs locally in the browser via WebAssembly/WebGL). */
export async function createTracker(): Promise<Tracker> {
  const fileset = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
  const path = await modelPath();
  const make = (delegate: 'GPU' | 'CPU') =>
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: path, delegate },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });
  let delegate: 'GPU' | 'CPU' = 'GPU';
  let lm: HandLandmarker;
  try {
    lm = await make('GPU');
  } catch {
    delegate = 'CPU';
    lm = await make('CPU');
  }
  return {
    delegate,
    detect(video, t) {
      const r = lm.detectForVideo(video, t);
      return r.landmarks.map((image, i) => ({
        image,
        world: r.worldLandmarks?.[i],
        score: r.handedness?.[i]?.[0]?.score ?? 0,
        label: r.handedness?.[i]?.[0]?.categoryName ?? '',
      }));
    },
    close: () => lm.close(),
  };
}
