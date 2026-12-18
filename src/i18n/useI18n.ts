import { useCallback, useEffect } from 'react';
import { ar, en, type StringKey } from './strings';
import { useLab } from '../state/store';

export type T = (key: StringKey, vars?: Record<string, string | number>) => string;

export function format(s: string, vars?: Record<string, string | number>) {
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`)) : s;
}

export function useI18n() {
  const locale = useLab((s) => s.locale);
  const t = useCallback<T>((key, vars) => format((locale === 'ar' ? ar : en)[key] ?? en[key], vars), [locale]);
  return { t, locale, dir: locale === 'ar' ? 'rtl' : 'ltr' } as const;
}

/** Keeps <html lang dir> in sync with the chosen language (full RTL layout for Arabic). */
export function useDocumentLocale() {
  const locale = useLab((s) => s.locale);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  }, [locale]);
}

/** Numbers stay in Western digits and LTR so formulas and values read the same in both languages. */
export const fmt = (v: number, d = 3) => (Number.isFinite(v) ? v.toFixed(d) : '—');
export const pct = (v: number, d = 1) => (Number.isFinite(v) ? (v * 100).toFixed(d) + '%' : '—');
