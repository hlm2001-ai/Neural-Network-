import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { configKey, useLab } from '../state/store';
import { useI18n, fmt } from '../i18n/useI18n';
import { isValid, layerSizes } from '../ml/arch';
import { ACT_FORMULA, MLP, forwardSnapshot } from '../ml/mlp';
import { FEATURES, featurize, generateDataset } from '../ml/datasets';
import { Network3D, type NeuronRef, type Picker, type View3D } from '../viz/Network3D';
import { NetworkGraph2D } from '../viz/NetworkGraph2D';
import { ErrorBoundary, webglAvailable } from '../components/ErrorBoundary';
import { Panel, Slider, Truth } from '../components/ui';
import { useGestures } from '../input/gesture/GestureProvider';
import { Legend, columnLabels } from './Train';
import { sfx } from '../audio/sfx';
import type { T } from '../i18n/useI18n';

export default function Explorer() {
  const { t } = useI18n();
  const config = useLab((s) => s.config);
  const trained = useLab((s) => s.trained);
  const quality = useLab((s) => s.effectiveQuality);
  const reduce = !!useReducedMotion();
  const valid = isValid(config);
  const key = configKey(config);
  const sizes = layerSizes(config);

  const fromTraining = trained && trained.configKey === key;
  const snapshot = useMemo(() => {
    if (fromTraining) return trained!.snapshot;
    return new MLP({ inputSize: config.features.length, hidden: config.hidden, optimizer: config.optimizer, learningRate: config.learningRate, l2: config.l2, seed: config.seed + 1 }).snapshot();
  }, [fromTraining, trained, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const points = useMemo(() => generateDataset({ id: config.dataset, n: config.samples, noise: config.noise, seed: config.seed }), [config.dataset, config.samples, config.noise, config.seed]);
  const [input, setInput] = useState<{ x: number; y: number; label?: number }>(() => ({ ...points[0] }));
  const trace = useMemo(() => (valid ? forwardSnapshot(snapshot, featurize(input.x, input.y, config.features)) : null), [snapshot, input, config.features, valid]);

  const [revealed, setRevealed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<NeuronRef>(null);
  const [hovered, setHovered] = useState<NeuronRef>(null);
  const [stepLayer, setStepLayer] = useState<number | null>(null);
  const view = useRef<View3D>({ rotX: 0.12, rotY: -0.35, zoom: 9 });
  const pick = useRef<Picker | null>(null);
  const gl = useMemo(webglAvailable, []);

  useEffect(() => { setSelected(null); setStepLayer(null); }, [key]);

  const reveal = (v = !revealed) => { setRevealed(v); if (v) sfx.reveal(); };
  const togglePause = () => { setPaused((p) => !p); sfx.pause(); };
  const zoomBy = (f: number) => { view.current.zoom = Math.min(18, Math.max(4, view.current.zoom / f)); };
  const select = (n: NeuronRef) => { setSelected(n); if (n) { sfx.select(); if (!revealed) setRevealed(true); } };

  useGestures({
    caps: ['click', 'surface', 'palm', 'fist', 'zoom', 'swipe'],
    onPalm: () => reveal(true),
    onFist: togglePause,
    onZoom: zoomBy,
    onSurface: (e) => {
      if (e.surface !== 'network') return;
      if (e.type === 'hover') setHovered(pick.current?.(e.x, e.y) ?? null);
      else if (e.type === 'leave') setHovered(null);
      else if (e.type === 'drag') { view.current.rotY += e.dx * 0.008; view.current.rotX = clampX(view.current.rotX + e.dy * 0.006); }
      else if (e.type === 'tap') select(pick.current?.(e.x, e.y) ?? null);
    },
  });

  // ---- mouse / touch on the stage ----
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const onPointerDown = (e: React.PointerEvent) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved.current = 0; };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = ptrs.current.get(e.pointerId);
    if (!prev) { if (e.pointerType === 'mouse') setHovered(pick.current?.(e.clientX, e.clientY) ?? null); return; }
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [c, d] = [...ptrs.current.values()];
      const after = Math.hypot(c.x - d.x, c.y - d.y);
      if (before > 10) zoomBy(after / before);
      moved.current += 10;
      return;
    }
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    moved.current += Math.abs(dx) + Math.abs(dy);
    view.current.rotY += dx * 0.008;
    view.current.rotX = clampX(view.current.rotX + dy * 0.006);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    if (moved.current < 6) select(pick.current?.(e.clientX, e.clientY) ?? null);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (k === 'ArrowLeft') view.current.rotY -= 0.15;
    else if (k === 'ArrowRight') view.current.rotY += 0.15;
    else if (k === 'ArrowUp') view.current.rotX = clampX(view.current.rotX - 0.12);
    else if (k === 'ArrowDown') view.current.rotX = clampX(view.current.rotX + 0.12);
    else if (k === '+' || k === '=') zoomBy(1.15);
    else if (k === '-') zoomBy(1 / 1.15);
    else if (k === ' ') togglePause();
    else if (k.toLowerCase() === 'r') reveal();
    else return;
    e.preventDefault();
  };
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const randomSample = () => { const p = points[Math.floor(Math.random() * points.length)]; setInput({ ...p }); };
  const out = trace ? trace.a[trace.a.length - 1][0] : NaN;
  const L = sizes.length;
  const layerName = (l: number) => (l === 0 ? t('ex.layerInput') : l === L - 1 ? t('ex.layerOutput') : t('ex.layerHidden', { i: l }));
  const labels = columnLabels(config.features, config.hidden.map((h) => h.activation));

  return (
    <div className="page">
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow">01 · {t('nav.explorer')}</span>
          <h1>{t('nav.explorer')}</h1>
          <p>{t('ex.lead')}</p>
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => reveal()} data-testid="reveal">{revealed ? t('ex.fold') : t('ex.reveal')}</button>
          <button className="btn" onClick={togglePause} aria-pressed={paused}>{paused ? t('ex.resume') : t('ex.pause')}</button>
        </div>
      </div>
      {!valid && <div className="notice" role="alert">{t('t.invalid')}</div>}

      <div className="lab-layout">
        <div className="lab-main">
          <div
            ref={stageRef}
            className="stage"
            data-gesture-surface="network"
            tabIndex={0}
            aria-label={`${t('nav.explorer')}. ${t('ex.controls')}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={(e) => ptrs.current.delete(e.pointerId)}
            onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHovered(null); }}
            onKeyDown={onKey}
            style={{ cursor: hovered ? 'pointer' : 'grab' }}
          >
            {valid && gl ? (
              <ErrorBoundary fallback={<Fallback2D sizes={sizes} snapshot={snapshot} trace={trace} selected={selected} onSelect={(l, i) => select({ l, i })} labels={labels} t={t} />}>
                <Network3D snapshot={snapshot} trace={trace} revealed={revealed} paused={paused} selected={selected} hovered={hovered} stepLayer={stepLayer} view={view} pickRef={pick} quality={quality} reducedMotion={reduce} />
              </ErrorBoundary>
            ) : valid ? (
              <Fallback2D sizes={sizes} snapshot={snapshot} trace={trace} selected={selected} onSelect={(l, i) => select({ l, i })} labels={labels} t={t} />
            ) : null}
            <div className="stage-overlay">
              <div className="row spread" style={{ alignItems: 'flex-start' }}>
                <div className="panel glass" style={{ padding: '8px 12px', fontSize: 13, maxWidth: 420 }}>
                  <span>{fromTraining ? t('ex.src.trained', { epoch: trained!.epoch }) : t('ex.src.init')} {!fromTraining && <a href="#/train">{t('ex.goTrain')}</a>}</span>
                </div>
                {paused && <span className="badge ill" role="status">{t('ex.paused')}</span>}
              </div>
              <div className="row spread" style={{ alignItems: 'flex-end' }}>
                <div className="panel glass" style={{ padding: '8px 12px', gap: 4 }}>
                  <Legend t={t} />
                  <span className="row" style={{ fontSize: 12, gap: 6 }}><Truth kind="ill" /> {t('legend.flow')}</span>
                </div>
                {!revealed && <p className="hint glass" style={{ maxWidth: 300 }}>{t('ex.folded')}</p>}
              </div>
            </div>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>{t('ex.controls')}</p>
        </div>

        <div className="lab-side">
          <Panel title={t('ex.input')} badge="live">
            <Slider id="x1" label="x₁" value={input.x} min={-1} max={1} step={0.01} onChange={(x) => setInput({ x, y: input.y })} display={fmt(input.x, 2)} />
            <Slider id="x2" label="x₂" value={input.y} min={-1} max={1} step={0.01} onChange={(y) => setInput({ x: input.x, y })} display={fmt(input.y, 2)} />
            <button className="btn small" onClick={randomSample}>{t('ex.random')}</button>
            <dl className="kv">
              <dt>{t('ex.output')}</dt><dd data-testid="output">{fmt(out, 4)}</dd>
              <dt>{t('ex.prediction')}</dt><dd>{Number.isFinite(out) ? t('ex.class', { c: out >= 0.5 ? 1 : 0 }) : '—'}</dd>
              {input.label !== undefined && (<><dt>{t('ex.trueLabel')}</dt><dd>{t('ex.class', { c: input.label })}</dd></>)}
            </dl>
          </Panel>

          <Panel title={t('ex.inspector')} badge="live">
            {selected && trace ? <Inspector sel={selected} snapshot={snapshot} trace={trace} layerName={layerName} features={config.features} t={t} /> : <p className="muted" style={{ fontSize: 13 }}>{t('ex.selectHint')}</p>}
            <details>
              <summary style={{ cursor: 'pointer', fontSize: 13 }}>{t('ex.neuronList')}</summary>
              <div className="stack" style={{ marginTop: 8 }}>
                {sizes.map((n, l) => (
                  <div key={l} className="row" style={{ gap: 4 }}>
                    <span className="muted" style={{ fontSize: 12, minWidth: 80 }}>{layerName(l)}</span>
                    {Array.from({ length: n }, (_, i) => (
                      <button key={i} className="btn small" style={{ minWidth: 36 }} aria-pressed={selected?.l === l && selected.i === i} onClick={() => select({ l, i })} aria-label={`${layerName(l)} · ${i + 1}`}>{i + 1}</button>
                    ))}
                  </div>
                ))}
              </div>
            </details>
          </Panel>

          <Panel title={t('ex.stepper')} badge="live">
            <p style={{ fontSize: 13, color: 'var(--text-2)' }}>{t('ex.stepExplain')}</p>
            <div className="row">
              <button className="btn small" onClick={() => { setRevealed(true); setStepLayer((s) => Math.max(0, (s ?? L) - 1)); }}>{t('ex.stepPrev')}</button>
              <button className="btn small" onClick={() => { setRevealed(true); setStepLayer((s) => (s === null ? 0 : Math.min(L - 1, s + 1))); }} data-testid="step-next">{t('ex.stepNext')}</button>
              <button className="btn small ghost" onClick={() => setStepLayer(null)}>{t('ex.stepAll')}</button>
            </div>
            {stepLayer !== null && trace && (
              <div className="stack">
                <span className="mono" style={{ fontSize: 12, color: 'var(--cyan)' }}>{t('ex.step', { i: stepLayer + 1, n: L })} · {layerName(stepLayer)}</span>
                <div className="formula">
                  {Array.from(trace.a[stepLayer]).map((a, i) => (
                    stepLayer === 0
                      ? `${FEATURES.find((f) => f.id === config.features[i])?.label} = ${fmt(a, 3)}\n`
                      : `n${i + 1}: z = ${fmt(trace.z[stepLayer - 1][i], 3)} → a = ${snapshot.activations[stepLayer - 1]}(z) = ${fmt(a, 3)}\n`
                  )).join('')}
                </div>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

const clampX = (v: number) => Math.max(-1.2, Math.min(1.2, v));

function Inspector({ sel, snapshot, trace, layerName, features, t }: { sel: { l: number; i: number }; snapshot: ReturnType<MLP['snapshot']>; trace: ReturnType<typeof forwardSnapshot>; layerName: (l: number) => string; features: string[]; t: T }) {
  const { l, i } = sel;
  const a = trace.a[l][i];
  if (l === 0) {
    return (
      <div className="stack">
        <span className="mono" style={{ color: 'var(--cyan)' }}>{layerName(0)} · {FEATURES.find((f) => f.id === features[i])?.label}</span>
        <dl className="kv"><dt>{t('ex.a')}</dt><dd>{fmt(a, 4)}</dd></dl>
        <p className="muted" style={{ fontSize: 13 }}>{t('ex.inputNeuron')}</p>
      </div>
    );
  }
  const nin = snapshot.sizes[l - 1];
  const w = snapshot.W[l - 1].slice(i * nin, i * nin + nin);
  const b = snapshot.b[l - 1][i];
  const z = trace.z[l - 1][i];
  const act = snapshot.activations[l - 1];
  const prev = trace.a[l - 1];
  const order = w.map((_, k) => k).sort((p, q) => Math.abs(w[q] * prev[q]) - Math.abs(w[p] * prev[p]));
  const shown = order.slice(0, 8);
  const terms = shown.map((k) => `(${fmt(w[k], 3)}·${fmt(prev[k], 3)})`).join(' + ');
  const rest = order.length - shown.length;
  return (
    <div className="stack" data-testid="inspector">
      <span className="mono" style={{ color: 'var(--cyan)' }}>{layerName(l)} · n{i + 1}</span>
      <dl className="kv">
        <dt>{t('ex.activation')}</dt><dd>{act} = {ACT_FORMULA[act]}</dd>
        <dt>{t('ex.bias')}</dt><dd>{fmt(b, 4)}</dd>
        <dt>{t('ex.z')}</dt><dd>{fmt(z, 4)}</dd>
        <dt>{t('ex.a')}</dt><dd style={{ color: 'var(--cyan)' }}>{fmt(a, 4)}</dd>
      </dl>
      <h3>{t('ex.formula')}</h3>
      <div className="formula">
        {`z = Σ wᵢ·aᵢ + b\n  = ${terms}${rest > 0 ? ` + … (${rest})` : ''} + ${fmt(b, 3)}\n  = ${fmt(z, 4)}\na = ${act}(${fmt(z, 4)}) = ${fmt(a, 4)}`}
      </div>
      <h3>{t('ex.incoming')}</h3>
      <div className="formula" style={{ maxHeight: 160, overflow: 'auto' }}>
        {w.map((v, k) => `w${k + 1} = ${v >= 0 ? ' ' : ''}${fmt(v, 4)}   a${k + 1} = ${fmt(prev[k], 3)}`).join('\n')}
      </div>
    </div>
  );
}

function Fallback2D(p: { sizes: number[]; snapshot: ReturnType<MLP['snapshot']>; trace: ReturnType<typeof forwardSnapshot> | null; selected: NeuronRef; onSelect: (l: number, i: number) => void; labels: string[]; t: T }) {
  return (
    <div style={{ position: 'absolute', inset: '70px 12px 90px' }}>
      <NetworkGraph2D sizes={p.sizes} snapshot={p.snapshot} trace={p.trace} selected={p.selected} onSelect={p.onSelect} labels={p.labels} height={360} title={p.t('nav.explorer')} />
    </div>
  );
}
