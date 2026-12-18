import { useI18n } from '../i18n/useI18n';
import { useGestures } from '../input/gesture/GestureProvider';
import { Panel } from '../components/ui';
import type { StringKey } from '../i18n/strings';

/** Honest status of every module: nothing unfinished is presented as available. */
export default function Roadmap() {
  const { t } = useI18n();
  useGestures({ caps: ['click', 'swipe'] });
  const done: [StringKey, string][] = [['nav.explorer', '#/explorer'], ['nav.build', '#/build'], ['nav.train', '#/train'], ['nav.airdraw', '#/airdraw'], ['nav.guide', '#/guide']];
  const next: StringKey[] = ['r.mind', 'r.battle', 'r.missions', 'r.analytics', 'r.research', 'r.showcase'];
  return (
    <div className="page">
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow">{t('nav.roadmap')}</span>
          <h1>{t('nav.roadmap')}</h1>
          <p>{t('r.lead')}</p>
        </div>
      </div>
      <div className="grid cols-2">
        <Panel title={<><span className="badge live">{t('r.done')}</span></>}>
          <ul className="stack" style={{ margin: 0, paddingInlineStart: 18 }}>
            {done.map(([k, href]) => <li key={k}><a href={href}>{t(k)}</a></li>)}
          </ul>
        </Panel>
        <Panel title={<><span className="badge ill">{t('r.next')}</span></>}>
          <ul className="stack" style={{ margin: 0, paddingInlineStart: 18 }}>
            {next.map((k) => <li key={k} style={{ color: 'var(--text-2)' }}>{t(k)}</li>)}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
