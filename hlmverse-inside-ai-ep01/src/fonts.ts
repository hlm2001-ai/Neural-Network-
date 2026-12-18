import {loadFont} from '@remotion/fonts';
import {staticFile} from 'remotion';
import {FONT} from './theme';

let promise: Promise<unknown> | null = null;

export const loadAllFonts = () => {
  if (!promise) {
    const f = (family: string, file: string, weight: string) =>
      loadFont({family, url: staticFile(`fonts/${file}`), weight, display: 'block'});
    promise = Promise.all([
      f(FONT.en, 'Inter-Thin.otf', '100'),
      f(FONT.en, 'Inter-ExtraLight.otf', '200'),
      f(FONT.en, 'Inter-Light.otf', '300'),
      f(FONT.en, 'Inter-Regular.otf', '400'),
      f(FONT.en, 'Inter-Medium.otf', '500'),
      f(FONT.ar, 'IBMPlexSansArabic-ExtraLight.ttf', '200'),
      f(FONT.ar, 'IBMPlexSansArabic-Light.ttf', '300'),
      f(FONT.ar, 'IBMPlexSansArabic-Regular.ttf', '400'),
      f(FONT.mono, 'IBMPlexMono-Light.ttf', '300'),
      f(FONT.mono, 'IBMPlexMono-Regular.ttf', '400'),
    ]).then(() => document.fonts.ready);
  }
  return promise;
};
