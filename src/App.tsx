import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { GestureProvider, useGestureRuntime } from './input/gesture/GestureProvider';
import { HandHud } from './input/gesture/HandHud';
import { useDocumentLocale, useI18n } from './i18n/useI18n';
import { MODULE_ORDER, useLab, type Quality, type Route } from './state/store';
import { Icon } from './components/ui';
import type { StringKey } from './i18n/strings';

const Home = lazy(() => import('./modules/Home'));
const Explorer = lazy(() => import('./modules/Explorer'));
const Build = lazy(() => import('./modules/Build'));
const Train = lazy(() => import('./modules/Train'));
const AirDraw = lazy(() => import('./modules/AirDraw'));
const Guide = lazy(() => import('./modules/Guide'));
const Roadmap = lazy(() => import('./modules/Roadmap'));

const ROUTES: Route[] = ['home', 'explorer', 'build', 'train', 'airdraw', 'guide', 'roadmap'];
const parse = (): Route => {
  const r = location.hash.replace(/^#\/?/, '') as Route;
  return ROUTES.includes(r) ? r : 'home';
};

function useHashRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(parse);
  useEffect(() => {
    const on = () => { setRoute(parse()); window.scrollTo({ top: 0 }); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((r: Route) => { location.hash = r === 'home' ? '/' : '/' + r; }, []);
  return [route, go];
}

export default function App() {
  useDocumentLocale();
  const [route, go] = useHashRoute();
  const reduce = useReducedMotion();

  // Keyboard alternative to the swipe gesture: [ and ] move between modules.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey) return;
      const i = MODULE_ORDER.indexOf(route);
      if (i < 0) return;
      if (e.key === ']') go(MODULE_ORDER[Math.min(MODULE_ORDER.length - 1, i + 1)]);
      if (e.key === '[') go(MODULE_ORDER[Math.max(0, i - 1)]);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [route, go]);

  const Page = { home: Home, explorer: Explorer, build: Build, train: Train, airdraw: AirDraw, guide: Guide, roadmap: Roadmap }[route];

  return (
    <GestureProvider navigate={go} route={route}>
      <div className="shell">
        <TopBar route={route} />
        <main id="main">
          <AnimatePresence mode="wait">
            <motion.div
              key={route}
              initial={reduce ? false : { opacity: 0, scale: 0.985, filter: 'blur(6px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={reduce ? undefined : { opacity: 0, scale: 1.01, filter: 'blur(6px)' }}
              transition={{ duration: 0.35, ease: [0.2, 0.7, 0.2, 1] }}
            >
              <Suspense fallback={<div className="page muted" aria-busy="true">…</div>}>
                <Page />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
        <Footer />
      </div>
      <HandHud />
    </GestureProvider>
  );
}

function TopBar({ route }: { route: Route }) {
  const { t } = useI18n();
  const nav: Route[] = ['explorer', 'build', 'train', 'airdraw', 'guide'];
  return (
    <header className="topbar">
      <a className="brand" href="#/" aria-label="HLM Neural Lab">
        <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="9.5" fill="none" stroke="var(--cyan)" strokeWidth="1.2" /><circle cx="11" cy="11" r="3" fill="var(--cyan)" /></svg>
        <b>HLM Neural Lab</b>
        <span>{t('app.brand')}</span>
      </a>
      <nav className="nav" aria-label={t('nav.main')}>
        {nav.map((r) => (
          <a key={r} href={`#/${r}`} aria-current={route === r ? 'page' : undefined}>
            {t(`nav.${r}` as StringKey)}
          </a>
        ))}
      </nav>
      <Tools />
    </header>
  );
}

function Tools() {
  const { t } = useI18n();
  const rt = useGestureRuntime();
  const { locale, setLocale, sound, setSound, quality, setQuality } = useLab();
  const handOn = rt.status === 'ready' || rt.status === 'loading' || rt.status === 'synthetic';
  const label = { off: t('hands.off'), loading: t('hands.loading'), ready: t('hands.ready'), synthetic: t('hands.synthetic'), error: t('hands.error') }[rt.status];
  return (
    <div className="tools">
      <button
        className={`btn small ${handOn ? '' : 'primary'}`}
        aria-pressed={handOn}
        onClick={() => (handOn ? rt.disable() : rt.enable())}
        title={handOn ? t('hands.turnOff') : t('hands.turnOn')}
        data-testid="hand-toggle"
      >
        <Icon name="hand" /> {label}
      </button>
      {rt.status === 'error' && rt.error && <ErrorToast msg={t(`err.${rt.error}` as StringKey)} />}
      <button className="btn small ghost" onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')} aria-label={t('tools.langLabel')} lang={locale === 'en' ? 'ar' : 'en'}>
        {t('tools.lang')}
      </button>
      <button className="btn small icon ghost" aria-pressed={sound} onClick={() => setSound(!sound)} aria-label={t('tools.sound')} title={t('tools.sound')}>
        <Icon name={sound ? 'sound' : 'mute'} />
      </button>
      <label className="sr-only" htmlFor="quality">{t('tools.quality')}</label>
      <select id="quality" value={quality} onChange={(e) => setQuality(e.target.value as Quality)} title={t('tools.quality')}>
        {(['auto', 'high', 'medium', 'low'] as const).map((q) => <option key={q} value={q}>{t(`quality.${q}`)}</option>)}
      </select>
      <button className="btn small icon ghost" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())} aria-label={t('tools.fullscreen')} title={t('tools.fullscreen')}>
        <Icon name="full" />
      </button>
    </div>
  );
}

function ErrorToast({ msg }: { msg: string }) {
  return <div className="notice" role="alert" style={{ position: 'fixed', top: 70, insetInlineEnd: 16, maxWidth: 420, zIndex: 120 }}>{msg}</div>;
}

function Footer() {
  const { t } = useI18n();
  return (
    <footer className="footer">
      <span>thehlmverse · HLM Neural Lab · {t('app.tagline')}</span>
      <span>{t('footer.privacy')}</span>
      <span>{t('footer.models')}</span>
    </footer>
  );
}
