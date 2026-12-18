import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../state/store';
import { useI18n, fmt, pct } from '../i18n/useI18n';
import { isValid, layerSizes } from '../ml/arch';
import { GRID, type EpochRecord } from '../ml/trainerCore';
import { useTrainer } from '../lab/useTrainer';
import { BoundaryCanvas } from '../viz/BoundaryCanvas';
import { LineChart } from '../viz/LineChart';
import { NetworkGraph2D } from '../viz/NetworkGraph2D';
import { Icon, Panel, Seg, Stat } from '../components/ui';
import { useGestures } from '../input/gesture/GestureProvider';
import { FEATURES } from '../ml/datasets';
import { sfx } from '../audio/sfx';
import type { T } from '../i18n/useI18n';

/** Adaptive hints derived from the real training history. */
function diagnose(h: EpochRecord[]): 'overfit' | 'underfit' | 'diverge' | null {
  const last = h[h.length - 1];
  if (!last) return null;
  if (!Number.isFinite(last.trainLoss)) return 'diverge';
  if (h.length > 40) {
    const minVal = Math.min(...h.map((r) => r.valLoss));
    const recent = h.slice(-10);
    const trainFalling = recent[recent.length - 1].trainLoss < recent[0].trainLoss;
    if (last.valLoss > minVal * 1.15 && last.valLoss - minVal > 0.03 && trainFalling) return 'overfit';
  }
  if (h.length >= 150 && last.trainLoss > 0.45 && last.trainAcc < 0.8) return 'underfit';
  return null;
}

export default function Train() {
  const { t } = useI18n();
  const config = useLab((s) => s.config);
  const valid = isValid(config);
  const tr = useTrainer(config, valid);
  const r = tr.report;
  const [speed, setSpeed] = useState<'max' | 'slow'>('max');
  const [ghost, setGhost] = useState<number | null>(null);
  const sizes = layerSizes(config);

  useEffect(() => { tr.setSpeed(speed === 'max' ? 0 : 4); }, [speed, r === null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setGhost(null), [config]);

  const toggle = () => { if (tr.playing) { tr.pause(); sfx.pause(); } else { tr.play(); sfx.select(); } };
  useGestures({
    caps: ['click', 'swipe', 'palm', 'fist'],
    onPalm: () => { if (!tr.playing) { tr.play(); sfx.select(); } },
    onFist: () => { if (tr.playing) { tr.pause(); sfx.pause(); } },
  });

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey) return;
      const k = e.key.toLowerCase();
      if (k === ' ') { e.preventDefault(); toggle(); }
      else if (k === 's') tr.step();
      else if (k === 'e') tr.epoch();
      else if (k === 'r') tr.reset();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  const hist = r?.history ?? [];
  const m = r?.metrics;
  const hint = diagnose(hist);
  const ghostGrid = ghost !== null ? r?.ghosts.find((g) => g.epoch === ghost)?.grid ?? null : null;
  const labels = useMemo(() => columnLabels(config.features, config.hidden.map((h) => h.activation)), [config]);
  const showGrads = !!r?.lastBatch && !!r.snapshot.gW;

  return (
    <div className="page">
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow">03 · {t('nav.train')}</span>
          <h1>{t('nav.train')}</h1>
          <p>{t('t.lead')}</p>
        </div>
        <div className="row">
          <a className="btn" href="#/build">{t('t.editBuild')}</a>
          <a className="btn" href="#/explorer">{t('t.explore')}</a>
        </div>
      </div>
      {!valid && <div className="notice" role="alert">{t('t.invalid')}</div>}

      <div className="lab-layout">
        <div className="lab-main">
          <Panel title={t('t.boundary')} badge="live">
            <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
              <div style={{ flex: '1 1 340px', minWidth: 0, maxWidth: 520 }}>
                <BoundaryCanvas grid={r?.grid} gridSize={GRID} train={r?.train ?? []} val={r?.val ?? []} ghost={ghostGrid} highlight={r?.lastBatch?.indices} label={t('t.boundary')} size={520} />
              </div>
              <div className="stack" style={{ flex: '1 1 220px', minWidth: 0 }}>
                <p className="muted" style={{ fontSize: 13 }}>{t('t.boundaryHint')}</p>
                <div className="field">
                  <span className="label">{t('t.ghost')}</span>
                  <Seg label={t('t.ghost')} value={String(ghost ?? 'off')} onChange={(v) => setGhost(v === 'off' ? null : Number(v))}
                    options={[{ v: 'off', label: t('t.ghostOff') }, ...(r?.ghosts ?? []).map((g) => ({ v: String(g.epoch), label: `#${g.epoch}` }))]} />
                  <span className="muted" style={{ fontSize: 12 }}>{t('t.ghostHint')}</span>
                </div>
                {r?.lastBatch && <p className="mono" style={{ fontSize: 12, color: 'var(--warn)' }}>{t('t.lastBatch', { n: r.lastBatch.indices.length, loss: fmt(r.lastBatch.loss, 4) })}</p>}
              </div>
            </div>
          </Panel>
          <div className="grid cols-2">
            <Panel title={t('t.lossChart')} badge="live">
              <LineChart title={t('t.lossChart')} yMin={0} series={[
                { name: t('t.trainLoss'), values: hist.map((h) => h.trainLoss), color: '#5fe1ff' },
                { name: t('t.valLoss'), values: hist.map((h) => h.valLoss), color: '#e6edf3', dash: '5 4' },
              ]} format={(v) => v.toFixed(2)} />
            </Panel>
            <Panel title={t('t.accChart')} badge="live">
              <LineChart title={t('t.accChart')} yMin={0} yMax={1} series={[
                { name: t('t.trainAcc'), values: hist.map((h) => h.trainAcc), color: '#5fe1ff' },
                { name: t('t.valAcc'), values: hist.map((h) => h.valAcc), color: '#e6edf3', dash: '5 4' },
              ]} format={(v) => (v * 100).toFixed(0) + '%'} />
            </Panel>
          </div>
        </div>

        <div className="lab-side">
          <Panel>
            <div className="row">
              <button className="btn primary" onClick={toggle} disabled={!valid || !r} data-testid="train-toggle">
                <Icon name={tr.playing ? 'pause' : 'play'} /> {tr.playing ? t('t.pause') : t('t.play')}
              </button>
              <button className="btn" onClick={tr.step} disabled={!valid || !r} data-testid="train-step"><Icon name="step" /> {t('t.step')}</button>
              <button className="btn" onClick={tr.epoch} disabled={!valid || !r}>{t('t.epoch')}</button>
              <button className="btn ghost" onClick={tr.reset} disabled={!valid}><Icon name="reset" /> {t('t.reset')}</button>
            </div>
            <div className="row spread">
              <span className="muted" style={{ fontSize: 12 }}>{t('t.speed')}</span>
              <Seg label={t('t.speed')} value={speed} onChange={setSpeed} options={[{ v: 'max', label: t('t.speedMax') }, { v: 'slow', label: t('t.speedSlow') }]} />
            </div>
            <p className="muted" style={{ fontSize: 12 }}>{t('t.keys')}</p>
          </Panel>
          <Panel title={<>{t('t.epochN')} <span className="mono ltr" data-testid="epoch">{r?.epoch ?? 0}</span></>} badge="live">
            <div className="stats" data-testid="metrics">
              <Stat k={t('t.trainLoss')} v={fmt(m?.trainLoss ?? NaN, 4)} />
              <Stat k={t('t.valLoss')} v={fmt(m?.valLoss ?? NaN, 4)} />
              <Stat k={t('t.trainAcc')} v={pct(m?.trainAcc ?? NaN)} />
              <Stat k={t('t.valAcc')} v={pct(m?.valAcc ?? NaN)} />
              <Stat k={t('t.steps')} v={String(r?.step ?? 0)} />
              <Stat k={t('t.time')} v={`${((m?.ms ?? 0) / 1000).toFixed(2)} s`} />
            </div>
            {hint && <div className="hint" role="status">{t(`t.${hint}` as const)}</div>}
            {r && r.epoch === 0 && !r.lastBatch && <p className="muted" style={{ fontSize: 13 }}>{t('t.notStarted')}</p>}
          </Panel>
          <Panel title={showGrads ? t('t.grads') : t('t.network')} badge="live">
            {r ? (
              <NetworkGraph2D sizes={sizes} snapshot={r.snapshot} gradients={showGrads} labels={labels} height={260} title={showGrads ? t('t.grads') : t('t.network')} />
            ) : <div style={{ height: 120 }} />}
            {showGrads ? <p className="muted" style={{ fontSize: 12 }}>{t('t.gradHint')}</p> : <Legend t={t} />}
          </Panel>
          <Panel title={t('t.math')}>
            <div className="formula">{t('t.mathBody')}</div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

/** Column captions: input features, then each layer's activation function. */
export function columnLabels(features: string[], acts: string[]) {
  return [features.map((f) => FEATURES.find((d) => d.id === f)?.label).join(' '), ...acts, 'sigmoid'];
}

export function Legend({ t }: { t: T }) {
  return (
    <div className="row" style={{ fontSize: 12, gap: 14 }}>
      <span className="row" style={{ gap: 6 }}><svg width="22" height="6" aria-hidden="true"><line x1="0" y1="3" x2="22" y2="3" stroke="#5fe1ff" strokeWidth="2" /></svg>{t('legend.pos')}</span>
      <span className="row" style={{ gap: 6 }}><svg width="22" height="6" aria-hidden="true"><line x1="0" y1="3" x2="22" y2="3" stroke="#c9d1d9" strokeWidth="2" strokeDasharray="4 3" /></svg>{t('legend.neg')}</span>
      <span className="muted">{t('legend.size')}</span>
    </div>
  );
}

