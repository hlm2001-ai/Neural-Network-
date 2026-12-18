import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/useI18n';
import { useGestureRuntime, useGestures } from '../input/gesture/GestureProvider';
import { Panel } from '../components/ui';
import { preprocessDigit, type Preprocessed } from '../ml/mnist/preprocess';
import type { DigitModel, DigitPrediction, LayerActivation } from '../ml/mnist/model';
import { sfx } from '../audio/sfx';

const CW = 640, CH = 480, PEN = 30;
type Stroke = { x: number; y: number }[];

interface Metrics { testAccuracy: number; parameters: number }

export default function AirDraw() {
  const { t } = useI18n();
  const rt = useGestureRuntime();
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const drawing = useRef(false);
  const [model, setModel] = useState<DigitModel | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [pred, setPred] = useState<DigitPrediction | null>(null);
  const [pre, setPre] = useState<Preprocessed | null>(null);
  const [auto, setAuto] = useState(true);
  const [pen, setPen] = useState(false);
  const [empty, setEmpty] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const mod = await import('../ml/mnist/model');
        const m = await mod.loadDigitModel();
        if (alive) setModel(m);
        const r = await fetch('./models/mnist/metrics.json');
        if (r.ok && alive) setMetrics(await r.json());
      } catch {
        if (alive) setLoadErr(true);
      }
    })();
    return () => { alive = false; };
  }, []);

  const redraw = useCallback(() => {
    const g = canvas.current?.getContext('2d');
    if (!g) return;
    g.fillStyle = '#000';
    g.fillRect(0, 0, CW, CH);
    g.strokeStyle = '#fff';
    g.lineWidth = PEN;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const s of strokes.current) {
      g.beginPath();
      s.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      if (s.length === 1) g.lineTo(s[0].x + 0.1, s[0].y);
      g.stroke();
    }
  }, []);

  const recognise = useCallback(() => {
    const cv = canvas.current;
    if (!cv || !model) return;
    const data = cv.getContext('2d')!.getImageData(0, 0, CW, CH).data;
    const gray = new Float32Array(CW * CH);
    for (let k = 0; k < gray.length; k++) gray[k] = data[k * 4] / 255;
    const p = preprocessDigit(gray, CW, CH);
    setPre(p);
    if (!p) { setPred(null); return; }
    void import('../ml/mnist/model').then((mod) => { setPred(mod.predictDigit(model, p.image)); sfx.success(); });
  }, [model]);

  const clear = useCallback(() => {
    strokes.current = [];
    setPred(null);
    setPre(null);
    setEmpty(true);
    redraw();
  }, [redraw]);

  useEffect(() => { redraw(); }, [redraw]);

  const toCanvas = (clientX: number, clientY: number) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * CW, y: ((clientY - r.top) / r.height) * CH };
  };
  const start = (x: number, y: number) => {
    clearTimeout(timer.current);
    drawing.current = true;
    setPen(true);
    setEmpty(false);
    strokes.current.push([toCanvas(x, y)]);
    redraw();
  };
  const move = (x: number, y: number) => {
    if (!drawing.current) return;
    strokes.current[strokes.current.length - 1].push(toCanvas(x, y));
    redraw();
  };
  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    setPen(false);
    if (auto) timer.current = setTimeout(recognise, 650);
  };

  // Context-aware gestures: pinch draws on the canvas, palm clears, swipe is disabled here so a
  // quick hand movement cannot navigate away from a drawing.
  useGestures({
    caps: ['click', 'surface', 'palm'],
    onPalm: () => { clear(); sfx.pause(); },
    onSurface: (e) => {
      if (e.surface !== 'draw') return;
      if (e.type === 'dragStart') start(e.x, e.y);
      else if (e.type === 'drag') move(e.x, e.y);
      else if (e.type === 'dragEnd') end();
    },
  });

  const handOn = rt.status === 'ready' || rt.status === 'synthetic';
  const acts = (n: string) => pred?.activations.find((a) => a.name === n);

  return (
    <div className="page">
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow">04 · {t('nav.airdraw')}</span>
          <h1>{t('nav.airdraw')}</h1>
          <p>{t('ad.lead')}</p>
        </div>
      </div>
      <div className="lab-layout">
        <div className="lab-main">
          <div
            className="draw-wrap"
            data-gesture-surface="draw"
            onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); start(e.clientX, e.clientY); }}
            onPointerMove={(e) => move(e.clientX, e.clientY)}
            onPointerUp={end}
            onPointerCancel={end}
          >
            <canvas ref={canvas} width={CW} height={CH} aria-label={t('ad.raw')} data-testid="draw-canvas" />
            <div style={{ position: 'absolute', insetInlineStart: 12, top: 10, display: 'flex', gap: 8, pointerEvents: 'none' }}>
              <span className="badge live">{t('ad.pen')}: {pen ? t('ad.penDown') : t('ad.penUp')}</span>
            </div>
            {empty && <p className="muted" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>{t('ad.empty')}</p>}
          </div>
          <div className="row">
            <button className="btn primary" onClick={recognise} disabled={!model}>{t('ad.recognise')}</button>
            <button className="btn" onClick={clear}>{t('ad.clear')}</button>
            <label className="check" style={{ fontFamily: 'var(--font)' }}><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> {t('ad.auto')}</label>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>{handOn ? t('ad.howHand') : t('ad.cameraHint')} {t('ad.howMouse')}</p>

          <Panel title={t('ad.pipeline')} badge="live">
            <div className="pipeline">
              <Step label={t('ad.crop')}>{pre && <Gray data={pre.cropped.data} w={pre.cropped.w} h={pre.cropped.h} />}</Step>
              <Step label={t('ad.centered')}>{pre && <Gray data={pre.image} w={28} h={28} testId="input28" />}</Step>
              <Step label={t('ad.conv1')} wide>{acts('conv1') && <Maps a={acts('conv1')!} />}</Step>
              <Step label={t('ad.conv2')} wide>{acts('conv2') && <Maps a={acts('conv2')!} />}</Step>
              <Step label={t('ad.dense')}>{acts('dense1') && <Dense a={acts('dense1')!} />}</Step>
            </div>
            <p className="muted" style={{ fontSize: 12 }}>{t('ad.mapsNote')}</p>
          </Panel>
        </div>

        <div className="lab-side">
          <Panel title={t('ad.prediction')} badge="live">
            {loadErr && <div className="notice">{t('ad.loadError')}</div>}
            {!model && !loadErr && <p className="muted">{t('ad.loading')}</p>}
            {pred ? (
              <div className="row" style={{ gap: 20 }}>
                <span className="big-digit" data-testid="prediction">{pred.digit}</span>
                <dl className="kv" style={{ flex: 1 }}>
                  <dt>{t('ad.confidence')}</dt><dd>{(pred.confidence * 100).toFixed(1)}%</dd>
                  <dt>&nbsp;</dt><dd className="muted">{t('ad.ms', { ms: pred.ms.toFixed(1) })}</dd>
                </dl>
              </div>
            ) : model && <p className="muted">{t('ad.empty')}</p>}
            {pred && pred.confidence < 0.6 && <div className="hint">{t('ad.lowConf')}</div>}
          </Panel>
          <Panel title={t('ad.probs')} badge="live">
            <div className="probs">
              {Array.from({ length: 10 }, (_, d) => {
                const p = pred?.probabilities[d] ?? 0;
                return (
                  <div key={d} className={`prob ${pred?.digit === d ? 'top' : ''}`}>
                    <span>{d}</span>
                    <span className="bar"><i style={{ width: `${p * 100}%` }} /></span>
                    <span style={{ textAlign: 'end' }}>{(p * 100).toFixed(1)}%</span>
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel>
            {metrics && model && <p style={{ fontSize: 13 }}>{t('ad.model', { params: model.params.toLocaleString('en'), acc: (metrics.testAccuracy * 100).toFixed(2) })}</p>}
            <p className="muted" style={{ fontSize: 13 }}>{t('ad.caveat')}</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Step({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="pipe-step" style={wide ? { maxWidth: 420 } : undefined}>
      <span>{label}</span>
      {children ?? <canvas width={1} height={1} />}
    </div>
  );
}

function Gray({ data, w, h, testId }: { data: Float32Array; w: number; h: number; testId?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    const img = g.createImageData(w, h);
    for (let k = 0; k < w * h; k++) { const v = Math.round(data[k] * 255); img.data.set([v, v, v, 255], k * 4); }
    g.putImageData(img, 0, 0);
  }, [data, w, h]);
  return <canvas ref={ref} width={w} height={h} className="pixel" data-testid={testId} />;
}

/** Renders each channel of a [H, W, C] activation as its own small map, normalised per map. */
function Maps({ a }: { a: LayerActivation }) {
  const [H, W, C] = a.shape;
  return (
    <div className="maps">
      {Array.from({ length: C }, (_, c) => <Map key={c} a={a} c={c} H={H} W={W} C={C} />)}
    </div>
  );
}
function Map({ a, c, H, W, C }: { a: LayerActivation; c: number; H: number; W: number; C: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    let max = 1e-6;
    for (let k = 0; k < H * W; k++) max = Math.max(max, a.data[k * C + c]);
    const img = g.createImageData(W, H);
    for (let k = 0; k < H * W; k++) {
      const v = a.data[k * C + c] / max;
      img.data.set([Math.round(95 * v), Math.round(225 * v), Math.round(255 * v), 255], k * 4);
    }
    g.putImageData(img, 0, 0);
  }, [a, c, H, W, C]);
  return <canvas ref={ref} width={W} height={H} className="pixel" />;
}
function Dense({ a }: { a: LayerActivation }) {
  let max = 1e-6;
  a.data.forEach((v) => { max = Math.max(max, v); });
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 10px)', gap: 2 }} aria-hidden="true">
      {Array.from(a.data).map((v, k) => <i key={k} style={{ width: 10, height: 10, borderRadius: 2, background: `rgba(95,225,255,${0.06 + 0.94 * (v / max)})` }} />)}
    </div>
  );
}
