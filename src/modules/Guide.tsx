import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/useI18n';
import { useGestureRuntime, useGestures } from '../input/gesture/GestureProvider';
import { useLab } from '../state/store';
import { DEFAULT_PINCH, features } from '../input/gesture/classify';
import type { GestureEvent } from '../input/gesture/machine';
import { Panel } from '../components/ui';
import { sfx } from '../audio/sfx';
import type { StringKey } from '../i18n/strings';

type StepId = 'point' | 'pinch' | 'drag' | 'palm' | 'fist' | 'swipe' | 'zoom';
const STEPS: { id: StepId; title: StringKey; does: StringKey }[] = [
  { id: 'point', title: 'g.point', does: 'g.pointDo' },
  { id: 'pinch', title: 'g.pinch', does: 'g.pinchDo' },
  { id: 'drag', title: 'g.drag', does: 'g.dragDo' },
  { id: 'palm', title: 'g.palm', does: 'g.palmDo' },
  { id: 'fist', title: 'g.fist', does: 'g.fistDo' },
  { id: 'swipe', title: 'g.swipe', does: 'g.swipeDo' },
  { id: 'zoom', title: 'g.zoom', does: 'g.zoomDo' },
];

export default function Guide() {
  const { t } = useI18n();
  const rt = useGestureRuntime();
  const setTutorialDone = useLab((s) => s.setTutorialDone);
  const [done, setDone] = useState<Set<StepId>>(new Set());
  const moves = useRef(0);

  // Every gesture is enabled here for practice; swipe is caught so it does not leave the page.
  useGestures({ caps: ['click', 'palm', 'fist', 'zoom', 'swipe'], onSwipe: () => true });

  useEffect(() => rt.onEvent((e: GestureEvent) => {
    const mark = (id: StepId) => setDone((d) => { if (d.has(id)) return d; sfx.success(); const n = new Set(d); n.add(id); return n; });
    if (e.type === 'pose' && e.pose === 'point') mark('point');
    if (e.type === 'pinchStart') { mark('pinch'); moves.current = 0; }
    if (e.type === 'pinchMove' && ++moves.current > 12) mark('drag');
    if (e.type === 'palm') mark('palm');
    if (e.type === 'fist') mark('fist');
    if (e.type === 'swipe') mark('swipe');
    if (e.type === 'zoom') mark('zoom');
  }), [rt]);
  useEffect(() => { if (done.size === STEPS.length) setTutorialDone(true); }, [done, setTutorialDone]);

  const handOn = rt.status === 'ready' || rt.status === 'synthetic';
  const rows: [StringKey, StringKey, StringKey][] = [
    ['g.palm', 'g.palmDo', 'g.palmAlt'], ['g.point', 'g.pointDo', 'g.pointAlt'], ['g.pinch', 'g.pinchDo', 'g.pinchAlt'],
    ['g.drag', 'g.dragDo', 'g.dragAlt'], ['g.fist', 'g.fistDo', 'g.fistAlt'], ['g.swipe', 'g.swipeDo', 'g.swipeAlt'],
    ['g.zoom', 'g.zoomDo', 'g.zoomAlt'], ['g.draw', 'g.drawDo', 'g.drawAlt'],
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow">{t('nav.guide')}</span>
          <h1>{t('nav.guide')}</h1>
          <p>{t('g.lead')}</p>
        </div>
        {!handOn && <button className="btn primary" onClick={rt.enable}>{t('hands.turnOn')}</button>}
      </div>
      <p className="muted" style={{ fontSize: 13 }}>{t('privacy.note')} {t('g.tips')}</p>

      <div className="lab-layout">
        <div className="lab-main">
          <Panel title={t('g.tutorial')}>
            <p className="muted" style={{ fontSize: 13 }}>{t('g.tutorialHint')}</p>
            <ol className="stack" style={{ margin: 0, paddingInlineStart: 20 }}>
              {STEPS.map((s) => (
                <li key={s.id} className="row spread" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }} data-testid={`tut-${s.id}`}>
                  <span><b>{t(s.title)}</b> <span className="muted">{t(s.does)}</span></span>
                  <span className={done.has(s.id) ? 'badge live' : 'badge ill'}>{done.has(s.id) ? t('g.detected') : t('g.waiting')}</span>
                </li>
              ))}
            </ol>
            {done.size === STEPS.length && <div className="hint" role="status">{t('g.complete')}</div>}
            <button className="btn small ghost" onClick={() => setDone(new Set())}>{t('g.restart')}</button>
          </Panel>
          <Panel title={t('nav.guide')}>
            <div className="scroll">
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead>
                  <tr style={{ textAlign: 'start', color: 'var(--muted)', fontSize: 12 }}>
                    <th style={th}>{t('g.gesture')}</th><th style={th}>{t('g.action')}</th><th style={th}>{t('g.alt')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([g, d, a]) => (
                    <tr key={g}><td style={td}><b>{t(g)}</b></td><td style={td}>{t(d)}</td><td style={{ ...td, color: 'var(--text-2)' }}>{t(a)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted" style={{ fontSize: 12 }}>{t('g.safety')}</p>
          </Panel>
        </div>
        <div className="lab-side">
          <Calibration />
        </div>
      </div>
    </div>
  );
}

const th: React.CSSProperties = { textAlign: 'start', padding: '6px 8px', borderBottom: '1px solid var(--line-2)' };
const td: React.CSSProperties = { padding: '8px', borderBottom: '1px solid var(--line)', verticalAlign: 'top' };

function Calibration() {
  const { t } = useI18n();
  const rt = useGestureRuntime();
  const pinch = useLab((s) => s.pinch);
  const setPinch = useLab((s) => s.setPinch);
  const [phase, setPhase] = useState<'idle' | 'open' | 'close' | 'done' | 'needHand'>('idle');
  const [ratio, setRatio] = useState<number | null>(null);
  const samples = useRef<{ open: number[]; close: number[] }>({ open: [], close: [] });
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => rt.onHud((s) => {
    const h = s.hands[0];
    if (!h) { setRatio(null); return; }
    const r = features(h.world ?? h.image).pinchRatio;
    setRatio(r);
    if (phaseRef.current === 'open') samples.current.open.push(r);
    if (phaseRef.current === 'close') samples.current.close.push(r);
  }), [rt]);

  const start = () => {
    if (!(rt.status === 'ready' || rt.status === 'synthetic')) { setPhase('needHand'); return; }
    samples.current = { open: [], close: [] };
    setPhase('open');
    setTimeout(() => {
      setPhase('close');
      setTimeout(() => {
        const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
        const o = sorted(samples.current.open), c = sorted(samples.current.close);
        if (o.length < 5 || c.length < 5) { setPhase('needHand'); return; }
        const open = o[Math.floor(o.length * 0.5)], closed = c[Math.floor(c.length * 0.5)];
        if (open - closed < 0.25) { setPhase('needHand'); return; }
        const enter = Number((closed + (open - closed) * 0.35).toFixed(2));
        const exit = Number((closed + (open - closed) * 0.5).toFixed(2));
        setPinch({ enter, exit });
        setPhase('done');
        sfx.success();
      }, 2200);
    }, 2200);
  };

  return (
    <Panel title={t('g.calibrate')} badge="live">
      <p className="muted" style={{ fontSize: 13 }}>{t('g.calibrateHint')}</p>
      <div className="field">
        <span className="label"><span>thumb ↔ index / palm</span><span className="value">{ratio === null ? '—' : ratio.toFixed(2)}</span></span>
        <div style={{ position: 'relative', height: 12, borderRadius: 6, background: 'var(--bg-2)', direction: 'ltr' }}>
          <i style={{ position: 'absolute', insetBlock: 0, left: 0, width: `${Math.min(100, ((ratio ?? 0) / 1.6) * 100)}%`, background: 'var(--cyan)', borderRadius: 6, opacity: 0.7 }} />
          <i style={{ position: 'absolute', top: -3, bottom: -3, width: 2, left: `${(pinch.enter / 1.6) * 100}%`, background: '#fff' }} title="enter" />
          <i style={{ position: 'absolute', top: -3, bottom: -3, width: 2, left: `${(pinch.exit / 1.6) * 100}%`, background: 'var(--warn)' }} title="exit" />
        </div>
      </div>
      {phase === 'open' && <div className="hint" role="status">{t('g.calOpen')}</div>}
      {phase === 'close' && <div className="hint" role="status">{t('g.calClose')}</div>}
      {phase === 'needHand' && <div className="notice" role="status">{t('g.calNeedHand')}</div>}
      {phase === 'done' && <div className="hint" role="status">{t('g.calDone', { enter: pinch.enter, exit: pinch.exit })}</div>}
      <div className="row">
        <button className="btn" onClick={start} disabled={phase === 'open' || phase === 'close'}>{t('g.calStart')}</button>
        <button className="btn ghost" onClick={() => { setPinch(DEFAULT_PINCH); setPhase('idle'); }}>{t('g.calReset')}</button>
      </div>
    </Panel>
  );
}
