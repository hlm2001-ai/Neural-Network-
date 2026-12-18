export type CameraError = 'unsupported' | 'denied' | 'notFound' | 'inUse' | 'insecure' | 'unknown';

export function cameraSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/** Starts the webcam. Frames stay on this device: they are only read by the local hand tracker. */
export async function startCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (typeof window !== 'undefined' && !window.isSecureContext) throw 'insecure' as CameraError;
  if (!cameraSupported()) throw 'unsupported' as CameraError;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' },
      audio: false,
    });
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    return stream;
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') throw 'denied' as CameraError;
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw 'notFound' as CameraError;
    if (name === 'NotReadableError' || name === 'AbortError') throw 'inUse' as CameraError;
    throw 'unknown' as CameraError;
  }
}

export function stopCamera(video: HTMLVideoElement | null, stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
  if (video) video.srcObject = null;
}
