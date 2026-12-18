import { describe, expect, it } from 'vitest';
import { ar, en } from '../../src/i18n/strings';

describe('translations', () => {
  it('Arabic has every English key and no extra keys', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  });
  it('placeholders match between languages', () => {
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
      expect(ph(ar[k]), k).toEqual(ph(en[k]));
    }
  });
  it('no empty strings', () => {
    for (const v of [...Object.values(en), ...Object.values(ar)]) expect(v.trim().length).toBeGreaterThan(0);
  });
});
