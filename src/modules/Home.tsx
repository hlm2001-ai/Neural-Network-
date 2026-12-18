import { useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { OrbitalHero } from '../viz/OrbitalHero';
import { useI18n } from '../i18n/useI18n';
import { useLab } from '../state/store';
import { useGestures } from '../input/gesture/GestureProvider';
import { ErrorBoundary, webglAvailable } from '../components/ErrorBoundary';
import { sfx } from '../audio/sfx';

export default function Home() {
  const { t, locale } = useI18n();
  const quality = useLab((s) => s.effectiveQuality);
  const reduce = !!useReducedMotion();
  const unfold = useRef(false);
  const gl = webglAvailable();

  useGestures({
    caps: ['click', 'swipe', 'palm', 'fist'],
    onPalm: () => { unfold.current = true; sfx.reveal(); },
    onFist: () => { unfold.current = false; sfx.pause(); },
  });

  const cards = [
    { r: 'explorer', n: '01', title: t('nav.explorer'), d: t('mod.explorer') },
    { r: 'build', n: '02', title: t('nav.build'), d: t('mod.build') },
    { r: 'train', n: '03', title: t('nav.train'), d: t('mod.train') },
    { r: 'airdraw', n: '04', title: t('nav.airdraw'), d: t('mod.airdraw') },
  ];

  return (
    <>
      <section
        className="hero"
        onPointerEnter={() => (unfold.current = true)}
        onPointerLeave={() => (unfold.current = false)}
        onFocus={() => (unfold.current = true)}
      >
        {gl && (
          <ErrorBoundary fallback={null}>
            <OrbitalHero unfold={unfold} quality={quality} reducedMotion={reduce} rtl={locale === 'ar'} />
          </ErrorBoundary>
        )}
        <div className="hero-copy">
          <span className="eyebrow">thehlmverse</span>
          <h1>HLM Neural Lab</h1>
          <span className="tag">{t('app.tagline')}</span>
          <p>{t('home.lead')}</p>
          <div className="row">
            <a className="btn primary" href="#/explorer">{t('home.start')}</a>
            <a className="btn" href="#/guide">{t('home.tutorial')}</a>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>{t('home.heroHint')}</p>
        </div>
      </section>
      <div className="page">
        <div className="page-head">
          <h2 style={{ font: '600 22px/1.2 var(--display)' }}>{t('home.modules')}</h2>
          <p className="muted" style={{ fontSize: 13 }}><span className="badge live">{t('badge.live')}</span> <span className="badge ill">{t('badge.ill')}</span> {t('home.truth')}</p>
        </div>
        <div className="cards">
          {cards.map((c) => (
            <a key={c.r} className="card" href={`#/${c.r}`}>
              <span className="num">{c.n}</span>
              <h3>{c.title}</h3>
              <p>{c.d}</p>
            </a>
          ))}
          <a className="card soon" href="#/roadmap">
            <span className="num">05–08</span>
            <h3>{t('mod.next')}</h3>
            <p>{t('mod.nextDesc')}</p>
          </a>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>{t('privacy.note')}</p>
      </div>
    </>
  );
}
