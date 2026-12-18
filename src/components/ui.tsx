import type { ReactNode } from 'react';
import { useI18n } from '../i18n/useI18n';

/** Marks whether a value is computed by the model (LIVE) or only an animation (ILLUSTRATIVE). */
export function Truth({ kind }: { kind: 'live' | 'ill' }) {
  const { t } = useI18n();
  return (
    <span className={`badge ${kind}`} title={t(kind === 'live' ? 'badge.liveTip' : 'badge.illTip')}>
      {t(kind === 'live' ? 'badge.live' : 'badge.ill')}
    </span>
  );
}

export function Panel({ title, badge, children, className = '', id }: { title?: ReactNode; badge?: 'live' | 'ill'; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={`panel ${className}`} aria-labelledby={id}>
      {title && (
        <h2 id={id}>
          {title}
          {badge && <Truth kind={badge} />}
        </h2>
      )}
      {children}
    </section>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; label: string; title?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={o.v === value} title={o.title} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stat({ k, v, live = true }: { k: string; v: string; live?: boolean }) {
  return (
    <div className="stat">
      <span className="k">{k}</span>
      <span className="v ltr">{v}</span>
      {!live && <span className="badge ill">—</span>}
    </div>
  );
}

export function Slider({ id, label, value, min, max, step, onChange, display }: { id: string; label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; display?: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>
        <span>{label}</span>
        <output htmlFor={id} className="ltr">{display ?? value}</output>
      </label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

export function Icon({ name, size = 18 }: { name: 'hand' | 'sound' | 'mute' | 'full' | 'play' | 'pause' | 'step' | 'reset' | 'plus' | 'minus' | 'x'; size?: number }) {
  const p: Record<string, ReactNode> = {
    hand: <path d="M7 11V5.5a1.5 1.5 0 0 1 3 0V10m0-5.5V3.5a1.5 1.5 0 0 1 3 0V10m0-5a1.5 1.5 0 0 1 3 0v5m0-3a1.5 1.5 0 0 1 3 0v6.5A7.5 7.5 0 0 1 11.5 21h-.2a7 7 0 0 1-5.6-2.8L3.3 15a1.6 1.6 0 0 1 2.4-2.1L7 14" />,
    sound: <><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" /></>,
    mute: <><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M17 9l5 6M22 9l-5 6" /></>,
    full: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
    play: <path d="M7 4l13 8-13 8V4z" />,
    pause: <path d="M7 4h4v16H7zM14 4h4v16h-4z" />,
    step: <path d="M5 4l10 8-10 8V4zM18 4v16" />,
    reset: <path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4" />,
    plus: <path d="M12 5v14M5 12h14" />,
    minus: <path d="M5 12h14" />,
    x: <path d="M6 6l12 12M18 6L6 18" />,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {p[name]}
    </svg>
  );
}
