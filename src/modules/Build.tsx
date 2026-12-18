import { useMemo } from 'react';
import { useLab } from '../state/store';
import { useI18n } from '../i18n/useI18n';
import { DEFAULT_CONFIG, LIMITS, layerSizes, validateConfig, type LabConfig } from '../ml/arch';
import { ACTIVATIONS, OPTIMIZERS, countParams, type Activation } from '../ml/mlp';
import { DATASETS, FEATURES, generateDataset, splitDataset, type FeatureId } from '../ml/datasets';
import { BoundaryCanvas } from '../viz/BoundaryCanvas';
import { NetworkGraph2D } from '../viz/NetworkGraph2D';
import { Icon, Panel, Seg, Slider, Stat } from '../components/ui';
import { useGestures } from '../input/gesture/GestureProvider';
import { columnLabels } from './Train';
import type { StringKey } from '../i18n/strings';

const LR_MIN = -4, LR_MAX = Math.log10(3);

export default function Build() {
  const { t } = useI18n();
  const config = useLab((s) => s.config);
  const setConfig = useLab((s) => s.setConfig);
  const set = (patch: Partial<LabConfig>) => setConfig({ ...config, ...patch });
  useGestures({ caps: ['click', 'swipe'] });

  const issues = validateConfig(config);
  const sizes = layerSizes(config);
  const preview = useMemo(() => {
    const pts = generateDataset({ id: config.dataset, n: config.samples, noise: config.noise, seed: config.seed });
    return splitDataset(pts, config.trainRatio, config.seed);
  }, [config.dataset, config.samples, config.noise, config.seed, config.trainRatio]);

  const setLayer = (k: number, patch: Partial<{ units: number; activation: Activation }>) =>
    set({ hidden: config.hidden.map((h, i) => (i === k ? { ...h, ...patch } : h)) });
  const toggleFeature = (f: FeatureId) =>
    set({ features: config.features.includes(f) ? config.features.filter((x) => x !== f) : FEATURES.map((d) => d.id).filter((id) => id === f || config.features.includes(id)) });

  return (
    <div className="page">
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow">02 · {t('nav.build')}</span>
          <h1>{t('nav.build')}</h1>
          <p>{t('b.lead')}</p>
        </div>
        <div className="row">
          <a className="btn primary" href="#/train" aria-disabled={issues.some((i) => i.level === 'error')}>{t('b.train')}</a>
          <a className="btn" href="#/explorer">{t('b.explore')}</a>
          <button className="btn ghost" onClick={() => setConfig(DEFAULT_CONFIG)}><Icon name="reset" /> {t('b.reset')}</button>
        </div>
      </div>

      <div className="lab-layout">
        <div className="lab-main">
          <Panel title={t('b.arch')}>
            <NetworkGraph2D sizes={sizes} labels={columnLabels(config.features, config.hidden.map((h) => h.activation))} height={300} title={t('b.arch')} />
            <div className="stats">
              <Stat k={t('b.params')} v={String(countParams(sizes))} />
              <Stat k={t('b.hidden')} v={String(config.hidden.length)} />
            </div>
          </Panel>

          <Panel title={t('b.hidden')}>
            <div className="field">
              <span className="label">{t('b.features')}</span>
              <div className="row">
                {FEATURES.map((f) => (
                  <label key={f.id} className="check ltr">
                    <input type="checkbox" checked={config.features.includes(f.id)} onChange={() => toggleFeature(f.id)} />
                    {f.label}
                  </label>
                ))}
              </div>
            </div>
            {config.hidden.map((h, k) => (
              <div key={k} className="panel" style={{ background: 'var(--bg-2)', gap: 10 }}>
                <div className="row spread">
                  <h3>{t('b.layer', { i: k + 1 })}</h3>
                  <button className="btn small ghost" onClick={() => set({ hidden: config.hidden.filter((_, i) => i !== k) })} aria-label={t('b.removeLayer', { i: k + 1 })}>
                    <Icon name="x" size={16} /> {t('b.removeLayer', { i: k + 1 })}
                  </button>
                </div>
                <div className="row">
                  <button className="btn icon" onClick={() => setLayer(k, { units: Math.max(LIMITS.minUnits, h.units - 1) })} aria-label={t('b.fewer', { i: k + 1 })} disabled={h.units <= LIMITS.minUnits}><Icon name="minus" /></button>
                  <span className="mono ltr" style={{ minWidth: 72, textAlign: 'center' }} aria-live="polite">{h.units} {t('b.units')}</span>
                  <button className="btn icon" onClick={() => setLayer(k, { units: Math.min(LIMITS.maxUnits, h.units + 1) })} aria-label={t('b.more', { i: k + 1 })} disabled={h.units >= LIMITS.maxUnits}><Icon name="plus" /></button>
                </div>
                <div className="field">
                  <span className="label">{t('b.activation')}</span>
                  <Seg label={t('b.activation')} value={h.activation} onChange={(a) => setLayer(k, { activation: a })}
                    options={ACTIVATIONS.map((a) => ({ v: a, label: t(`act.${a}` as StringKey) }))} />
                </div>
              </div>
            ))}
            <div className="row">
              <button className="btn" onClick={() => set({ hidden: [...config.hidden, { units: 4, activation: 'tanh' }] })} disabled={config.hidden.length >= LIMITS.maxHidden}>
                <Icon name="plus" /> {t('b.addLayer')}
              </button>
              <span className="muted" style={{ fontSize: 13 }}>{t('b.output')}</span>
            </div>
          </Panel>
        </div>

        <div className="lab-side">
          <Panel title={t('b.checks')}>
            {issues.length === 0 && <div className="issue info">{t('b.valid')}</div>}
            {issues.map((i) => (
              <div key={i.key} className={`issue ${i.level}`} role={i.level === 'error' ? 'alert' : undefined}>
                <span className="tag">{t(`level.${i.level}`)}</span>
                <span>{t(`validate.${i.key}` as StringKey, i.vars)}</span>
              </div>
            ))}
          </Panel>
          <Panel title={t('b.dataset')}>
            <Seg label={t('b.dataset')} value={config.dataset} onChange={(d) => set({ dataset: d })} options={DATASETS.map((d) => ({ v: d, label: t(`ds.${d}`) }))} />
            <BoundaryCanvas gridSize={1} train={preview.train} val={preview.val} label={t('b.dataPreview')} size={320} />
            <Slider id="noise" label={t('b.noise')} value={config.noise} min={0} max={0.4} step={0.01} onChange={(v) => set({ noise: v })} />
            <div className="field">
              <span className="label">{t('b.samples')}</span>
              <Seg label={t('b.samples')} value={String(config.samples)} onChange={(v) => set({ samples: Number(v) })} options={[200, 400, 800].map((n) => ({ v: String(n), label: String(n) }))} />
            </div>
            <Slider id="split" label={t('b.split')} value={config.trainRatio} min={0.5} max={0.9} step={0.05} onChange={(v) => set({ trainRatio: v })} display={`${Math.round(config.trainRatio * 100)}%`} />
          </Panel>
          <Panel title={t('b.training')}>
            <div className="field">
              <span className="label">{t('b.optimizer')}</span>
              <Seg label={t('b.optimizer')} value={config.optimizer} onChange={(o) => set({ optimizer: o })} options={OPTIMIZERS.map((o) => ({ v: o, label: t(`opt.${o}`) }))} />
              <span className="formula" style={{ fontSize: 12 }}>{t(`opt.${config.optimizer}.d` as StringKey)}</span>
            </div>
            <Slider id="lr" label={t('b.lr')} value={Math.log10(config.learningRate)} min={LR_MIN} max={LR_MAX} step={0.05}
              onChange={(v) => set({ learningRate: Number(Math.pow(10, v).toPrecision(2)) })} display={String(config.learningRate)} />
            <div className="field">
              <span className="label">{t('b.batch')}</span>
              <Seg label={t('b.batch')} value={String(config.batchSize)} onChange={(v) => set({ batchSize: Number(v) })} options={[1, 8, 16, 32, 64].map((n) => ({ v: String(n), label: String(n) }))} />
            </div>
            <div className="field">
              <span className="label">{t('b.l2')}</span>
              <Seg label={t('b.l2')} value={String(config.l2)} onChange={(v) => set({ l2: Number(v) })} options={[0, 0.0001, 0.001, 0.01].map((n) => ({ v: String(n), label: String(n) }))} />
            </div>
            <div className="field">
              <label htmlFor="seed"><span>{t('b.seed')}</span></label>
              <div className="row">
                <input id="seed" type="number" value={config.seed} min={0} max={99999} onChange={(e) => set({ seed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} style={{ width: 110 }} />
                <button className="btn small" onClick={() => set({ seed: Math.floor(Math.random() * 99999) })}>{t('b.newSeed')}</button>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
