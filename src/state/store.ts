import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_CONFIG, type LabConfig } from '../ml/arch';
import type { Snapshot } from '../ml/mlp';
import { DEFAULT_PINCH, type PinchThresholds } from '../input/gesture/classify';

export type Locale = 'en' | 'ar';
export type Quality = 'auto' | 'high' | 'medium' | 'low';
export type Route = 'home' | 'explorer' | 'build' | 'train' | 'airdraw' | 'guide' | 'roadmap';
export const MODULE_ORDER: Route[] = ['home', 'explorer', 'build', 'train', 'airdraw'];

interface LabState {
  locale: Locale;
  sound: boolean;
  quality: Quality;
  effectiveQuality: 'high' | 'medium' | 'low';
  showCamera: boolean;
  pinch: PinchThresholds;
  tutorialDone: boolean;
  config: LabConfig;
  /** Latest weights from the Live Training Lab (shared with the Explorer). */
  trained: { snapshot: Snapshot; epoch: number; configKey: string } | null;
  setLocale: (l: Locale) => void;
  setSound: (s: boolean) => void;
  setQuality: (q: Quality) => void;
  setEffectiveQuality: (q: 'high' | 'medium' | 'low') => void;
  setShowCamera: (s: boolean) => void;
  setPinch: (p: PinchThresholds) => void;
  setTutorialDone: (d: boolean) => void;
  setConfig: (c: LabConfig) => void;
  setTrained: (t: LabState['trained']) => void;
}

export const configKey = (c: LabConfig) => JSON.stringify(c);

function detectQuality(): 'high' | 'medium' | 'low' {
  if (typeof navigator === 'undefined') return 'medium';
  const cores = navigator.hardwareConcurrency ?? 4;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (mobile || cores <= 4) return 'medium';
  return 'high';
}

export const useLab = create<LabState>()(
  persist(
    (set) => ({
      locale: typeof navigator !== 'undefined' && navigator.language?.startsWith('ar') ? 'ar' : 'en',
      sound: false,
      quality: 'auto',
      effectiveQuality: detectQuality(),
      showCamera: true,
      pinch: DEFAULT_PINCH,
      tutorialDone: false,
      config: DEFAULT_CONFIG,
      trained: null,
      setLocale: (locale) => set({ locale }),
      setSound: (sound) => set({ sound }),
      setQuality: (quality) => set(quality === 'auto' ? { quality, effectiveQuality: detectQuality() } : { quality, effectiveQuality: quality }),
      setEffectiveQuality: (effectiveQuality) => set({ effectiveQuality }),
      setShowCamera: (showCamera) => set({ showCamera }),
      setPinch: (pinch) => set({ pinch }),
      setTutorialDone: (tutorialDone) => set({ tutorialDone }),
      setConfig: (config) => set({ config }),
      setTrained: (trained) => set({ trained }),
    }),
    {
      name: 'hlm-neural-lab',
      version: 1,
      // Only preferences and the learner's own configuration are stored (in this browser only).
      partialize: (s) => ({ locale: s.locale, sound: s.sound, quality: s.quality, showCamera: s.showCamera, pinch: s.pinch, tutorialDone: s.tutorialDone, config: s.config }),
    },
  ),
);
