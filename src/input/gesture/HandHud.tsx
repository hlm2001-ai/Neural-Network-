import { useEffect, useRef, useState } from 'react';
import { HandLandmarkerConnections } from './connections';
import { useGestureRuntime, type HudState } from './GestureProvider';
import { useLab } from '../../state/store';
import { useI18n } from '../../i18n/useI18n';
import type { StringKey } from '../../i18n/strings';

/**
 * On-screen feedback: the air cursor (shape shows the detected pose) and a small mirrored
 * camera preview with the tracked hand drawn as a constellation of 21 joints.
 */
export function HandHud() {
  const rt = useGestureRuntime();
  const { t } = useI18n();
  const showCamera = useLab((s) => s.showCamera);
  const cursor = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [info, setInfo] = useState({ pose: 'none', fps: 0, hands: 0 });
  const active = rt.status === 'ready' || rt.status === 'synthetic';

  useEffect(() => {
    if (!active) return;
    let last = 0;
    return rt.onHud((s: HudState) => {
      const c = cursor.current;
      if (c) {
        c.style.display = s.cursor.visible ? 'block' : 'none';
        c.style.transform = `translate(${s.cursor.x * window.innerWidth}px, ${s.cursor.y * window.innerHeight}px)`;
        c.className = `hand-cursor ${s.cursor.pose}${s.cursor.pressed ? ' pressed' : ''}`;
      }
      drawPreview(canvas.current, rt.video.current, s);
      const now = performance.now();
      if (now - last > 250) {
        last = now;
        setInfo({ pose: s.cursor.visible ? s.cursor.pose : 'none', fps: s.fps, hands: s.hands.length });
      }
    });
  }, [active, rt]);

  if (!active) return null;
  return (
    <>
      <div ref={cursor} className="hand-cursor" style={{ display: 'none' }} aria-hidden="true" />
      {showCamera && (
        <div className="hand-pip" role="status" aria-live="polite">
          <canvas ref={canvas} width={320} height={240} aria-label={t('hands.preview')} />
          <div className="bar">
            <span>{info.hands ? t(`pose.${info.pose}` as StringKey) : t('hands.noHand')}</span>
            <span className="ltr">{rt.status === 'synthetic' ? t('hands.synthetic') : t('hands.fps', { fps: info.fps })}</span>
          </div>
        </div>
      )}
    </>
  );
}

function drawPreview(cv: HTMLCanvasElement | null, video: HTMLVideoElement | null, s: HudState) {
  if (!cv) return;
  const g = cv.getContext('2d');
  if (!g) return;
  const W = cv.width, H = cv.height;
  g.save();
  g.fillStyle = '#05070a';
  g.fillRect(0, 0, W, H);
  // mirrored so it behaves like a mirror for the user
  g.translate(W, 0);
  g.scale(-1, 1);
  if (video && video.readyState >= 2) {
    g.globalAlpha = 0.45;
    g.drawImage(video, 0, 0, W, H);
    g.globalAlpha = 1;
  }
  for (const h of s.hands) {
    g.strokeStyle = 'rgba(95,225,255,0.7)';
    g.lineWidth = 1.5;
    for (const { start, end } of HandLandmarkerConnections) {
      const a = h.image[start], b = h.image[end];
      g.beginPath();
      g.moveTo(a.x * W, a.y * H);
      g.lineTo(b.x * W, b.y * H);
      g.stroke();
    }
    for (const [i, p] of h.image.entries()) {
      g.fillStyle = i === 4 || i === 8 ? '#ffffff' : '#d4f3ff';
      g.beginPath();
      g.arc(p.x * W, p.y * H, i === 4 || i === 8 ? 4 : 2.6, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}
