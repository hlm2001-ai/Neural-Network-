import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {FONT} from '../theme';
import {Y, clamp, easeInOutCubic, easeOutCubic, interpolateSafe, prog, win} from './helpers';
import {project} from '../camera';
import {BAR_BASE, DIST1, DIST2, T_BARS, T_SWAP, barHeight, barX} from '../three/Prediction';
import {INPUT_Y, LOOP} from '../three/Reveal';
import {layerY, colX} from '../three/Attention';

const EN_SOFT = 'rgba(236, 255, 247, 0.96)';
const MINT = '#9cf7d6';
const SHADOW = '0 0 28px rgba(18, 224, 160, 0.28), 0 2px 18px rgba(0, 0, 0, 0.85)';

/* word-staggered reveal (Latin). Arabic is animated per word with dir=rtl so letters stay joined. */
const Words: React.FC<{text: string; f: number; a: number; b: number; stagger?: number; rtl?: boolean; style?: React.CSSProperties}> = ({
  text,
  f,
  a,
  b,
  stagger = 4,
  rtl = false,
  style,
}) => {
  const words = text.split(' ');
  const out = clamp((b - f) / 18);
  return (
    <div dir={rtl ? 'rtl' : 'ltr'} lang={rtl ? 'ar' : 'en'} style={{...style}}>
      {words.map((w, i) => {
        const p = easeOutCubic(clamp((f - a - i * stagger) / 22));
        const o = p * out;
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              opacity: o,
              transform: `translateY(${(1 - p) * 22}px)`,
              filter: `blur(${(1 - p) * 10 + (1 - out) * 8}px)`,
              whiteSpace: 'pre',
            }}
          >
            {w}
            {i < words.length - 1 ? ' ' : ''}
          </span>
        );
      })}
    </div>
  );
};

const Title: React.FC<{f: number; a: number; b: number; num: string; en: string; ar: string}> = ({f, a, b, num, en, ar}) => {
  const line = easeInOutCubic(clamp((f - a) / 30)) * clamp((b - f) / 18);
  return (
    <div style={{position: 'absolute', top: 236, left: 90, right: 90, textAlign: 'center'}}>
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, opacity: line}}>
        <div style={{width: 70 * line, height: 1.5, background: `linear-gradient(90deg, transparent, ${MINT})`}} />
        <div style={{fontFamily: FONT.mono, fontSize: 30, letterSpacing: '0.3em', color: MINT, fontWeight: 400, textShadow: SHADOW}}>{num}</div>
        <div style={{width: 70 * line, height: 1.5, background: `linear-gradient(270deg, transparent, ${MINT})`}} />
      </div>
      <Words text={en} f={f} a={a + 6} b={b} style={{fontFamily: FONT.en, fontWeight: 300, fontSize: 74, color: EN_SOFT, marginTop: 14, letterSpacing: '-0.01em', textShadow: SHADOW, lineHeight: 1.08}} />
      <Words text={ar} f={f} a={a + 18} b={b} rtl stagger={5} style={{fontFamily: FONT.ar, fontWeight: 300, fontSize: 48, color: 'rgba(200, 255, 232, 0.86)', marginTop: 12, textShadow: SHADOW, lineHeight: 1.3}} />
    </div>
  );
};

const Caption: React.FC<{f: number; a: number; b: number; en: string; ar: string; top?: number}> = ({f, a, b, en, ar, top = 1345}) => {
  if (f < a - 2 || f > b + 2) return null;
  return (
    <div style={{position: 'absolute', top, left: 96, right: 96, textAlign: 'center'}}>
      <Words text={en} f={f} a={a} b={b} stagger={3} style={{fontFamily: FONT.en, fontWeight: 300, fontSize: 44, color: EN_SOFT, textShadow: SHADOW, lineHeight: 1.22}} />
      <Words text={ar} f={f} a={a + 10} b={b} rtl stagger={4} style={{fontFamily: FONT.ar, fontWeight: 300, fontSize: 40, color: 'rgba(200, 255, 232, 0.82)', marginTop: 10, textShadow: SHADOW, lineHeight: 1.35}} />
    </div>
  );
};

const Note: React.FC<{f: number; a: number; b: number; text: string; top: number}> = ({f, a, b, text, top}) => {
  const o = win(f, a, b, 20, 16);
  if (o <= 0) return null;
  return (
    <div style={{position: 'absolute', top, left: 0, right: 0, textAlign: 'center', opacity: o * 0.9}}>
      <span style={{fontFamily: FONT.mono, fontSize: 28, color: MINT, letterSpacing: '0.04em', textShadow: SHADOW}}>{text}</span>
    </div>
  );
};

/* label pinned to a 3D point */
const Pin: React.FC<{f: number; p: [number, number, number]; o: number; children: React.ReactNode; dx?: number; dy?: number; align?: 'left' | 'right' | 'center'; style?: React.CSSProperties}> = ({
  f,
  p,
  o,
  children,
  dx = 0,
  dy = 0,
  align = 'center',
  style,
}) => {
  if (o <= 0.002) return null;
  const s = project(f, p);
  if (!s.visible) return null;
  const tx = align === 'center' ? '-50%' : align === 'right' ? '-100%' : '0%';
  return (
    <div style={{position: 'absolute', left: s.x + dx, top: s.y + dy, transform: `translate(${tx}, -50%)`, opacity: o, whiteSpace: 'nowrap', textShadow: SHADOW, ...style}}>
      {children}
    </div>
  );
};

const stageLabel: React.CSSProperties = {fontFamily: FONT.mono, fontSize: 27, letterSpacing: '0.16em', color: MINT, textTransform: 'uppercase'};

export const Overlay: React.FC = () => {
  const f = useCurrentFrame();

  // hook headline
  const hookOut = 176;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {/* cinematic grade: vignette + soft top/bottom falloff (no boxes behind text) */}
      <AbsoluteFill style={{background: 'radial-gradient(ellipse 85% 70% at 50% 48%, transparent 55%, rgba(0, 6, 4, 0.72) 100%)'}} />
      <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(0,5,4,0.55) 0%, transparent 22%, transparent 78%, rgba(0,5,4,0.45) 100%)'}} />

      {f < hookOut + 4 ? (
        <div style={{position: 'absolute', top: 250, left: 80, right: 80, textAlign: 'center'}}>
          <Words text="What happens inside AI" f={f} a={8} b={hookOut} style={{fontFamily: FONT.en, fontWeight: 300, fontSize: 76, color: EN_SOFT, textShadow: SHADOW, lineHeight: 1.1, letterSpacing: '-0.01em'}} />
          <Words text="when you send a prompt?" f={f} a={22} b={hookOut} style={{fontFamily: FONT.en, fontWeight: 300, fontSize: 76, color: EN_SOFT, textShadow: SHADOW, lineHeight: 1.1, letterSpacing: '-0.01em'}} />
          <Words text="ماذا يحدث داخل الذكاء الاصطناعي عندما ترسل سؤالًا؟" f={f} a={40} b={hookOut} rtl stagger={4} style={{fontFamily: FONT.ar, fontWeight: 300, fontSize: 46, color: 'rgba(200, 255, 232, 0.86)', marginTop: 22, textShadow: SHADOW, lineHeight: 1.4}} />
        </div>
      ) : null}

      {/* 01 — tokenization */}
      <Title f={f} a={256} b={586} num="01" en="Tokenization" ar="تقسيم النص إلى رموز" />
      <Caption f={f} a={384} b={474} en="The text is split into tokens, each with an ID." ar="يُقسَّم النص إلى رموز، ولكلّ رمز رقم تعريفي." />
      <Caption f={f} a={486} b={586} en="A token can be a whole word, or part of one." ar="قد يكون الرمز كلمة كاملة، أو جزءًا من كلمة." />
      <Note f={f} a={300} b={586} top={1600} text="Real tokenizer output · cl100k_base · ␣ = space" />

      {/* 02 — embeddings */}
      <Title f={f} a={640} b={934} num="02" en="Embeddings" ar="تحويل الرموز إلى تمثيلات رقمية" />
      <Caption f={f} a={690} b={800} en="Each token becomes a vector: a list of numbers." ar="يتحوّل كل رمز إلى متّجه: قائمة من الأرقام." />
      <Caption f={f} a={830} b={934} en="Related meanings end up close together." ar="المعاني المترابطة تقع قريبة من بعضها." />
      <Note f={f} a={700} b={934} top={1600} text="Illustrative · 3D view of a 1000s-dimensional space" />

      {/* 03 — attention */}
      <Title f={f} a={986} b={1216} num="03" en="Attention" ar="الانتباه وفهم العلاقات السياقية" />
      <Caption f={f} a={1030} b={1196} en="Each token looks back at earlier tokens, never ahead." ar="ينظر كل رمز إلى الرموز السابقة فقط، لا إلى اللاحقة." />
      <Caption f={f} a={1232} b={1424} top={262} en="Many stacked layers refine every token in context." ar="طبقات متتالية كثيرة تُحسّن تمثيل كل رمز في سياقه." />
      <Note f={f} a={1040} b={1196} top={1600} text="Illustrative weights · 3 of many attention heads" />
      <Pin f={f} p={[-0.75, Y.att - 1.72, 0.3]} o={win(f, 1070, 1196, 24, 16)} align="right">
        <span style={{...stageLabel, fontSize: 24}}>causal mask —</span>
      </Pin>
      <Pin f={f} p={[colX(0) - 3.2, layerY(0) + 0.2, 0]} o={win(f, 1262, 1420, 24, 18)} align="right">
        <span style={{...stageLabel, fontSize: 24}}>Self-attention ·</span>
      </Pin>
      <Pin f={f} p={[colX(0) - 3.2, layerY(0) - 0.25, 0]} o={win(f, 1276, 1420, 24, 18)} align="right">
        <span style={{...stageLabel, fontSize: 24}}>Feed-forward ·</span>
      </Pin>
      <Pin f={f} p={[colX(4) + 3.3, layerY(2), 0]} o={win(f, 1300, 1420, 24, 18)} align="left">
        <span style={{...stageLabel, fontSize: 24}}>· × N layers</span>
      </Pin>

      {/* 04 — next token prediction */}
      <Title f={f} a={1474} b={2030} num="04" en="Next Token Prediction" ar="التنبّؤ بالرمز التالي" />
      <Caption f={f} a={1516} b={1640} en="It assigns a probability to every possible next token." ar="يُعطي النموذج احتمالًا لكل رمز تالٍ ممكن." />
      <Caption f={f} a={1652} b={1800} en="One token is sampled: usually a likely one, not always the top." ar="يُختار رمز واحد بالعيّنة: غالبًا من الأرجح، وليس دائمًا الأعلى." />
      <Caption f={f} a={1846} b={2030} en="It joins the context, and the process repeats." ar="ينضمّ إلى السياق، ثم تتكرّر العملية." />
      <Note f={f} a={1510} b={2010} top={1600} text="Illustrative probabilities" />
      {DIST1.map((d, b) => {
        const h = barHeight(f, b);
        const swap = clamp((f - T_SWAP) / 36);
        const o = win(f, T_BARS + 20 + b * 16, 2036, 20, 16);
        const p1 = Math.round(d.p * 100 * clamp((f - T_BARS - b * 16) / 46));
        const word = swap < 0.5 ? d.w : DIST2[b].w;
        const wordO = swap < 0.5 ? 1 - swap * 2 : (swap - 0.5) * 2;
        return (
          <React.Fragment key={b}>
            <Pin f={f} p={[barX(b), BAR_BASE + h + 0.32, 0]} o={o * (1 - swap)}>
              <span style={{fontFamily: FONT.mono, fontSize: 34, color: b === 0 ? '#effff8' : MINT}}>{p1}%</span>
            </Pin>
            <Pin f={f} p={[barX(b), BAR_BASE - 0.36, 0.2]} o={o * wordO}>
              <span style={{fontFamily: FONT.en, fontWeight: b === 0 ? 400 : 300, fontSize: 36, color: b === 0 ? '#effff8' : 'rgba(210,255,236,0.8)'}}>{word}</span>
            </Pin>
          </React.Fragment>
        );
      })}

      {/* 05 — the reveal */}
      {f > 2120 && f < 2420 ? (
        <>
          <div style={{position: 'absolute', top: 236, left: 80, right: 80, textAlign: 'center'}}>
            <Words text="One token at a time." f={f} a={2236} b={2400} stagger={6} style={{fontFamily: FONT.en, fontWeight: 300, fontSize: 80, color: EN_SOFT, textShadow: SHADOW, letterSpacing: '-0.01em'}} />
            <Words text="رمزًا تلو الآخر." f={f} a={2254} b={2400} rtl stagger={6} style={{fontFamily: FONT.ar, fontWeight: 300, fontSize: 54, color: 'rgba(200, 255, 232, 0.88)', marginTop: 14, textShadow: SHADOW}} />
          </div>
          {[
            {t: 'Input', p: [-2.5, INPUT_Y, 0], d: 0},
            {t: 'Tokenization', p: [-2.6, Y.tok, 0], d: 1},
            {t: 'Embeddings', p: [-3.6, Y.emb - 1.1, -1], d: 2},
            {t: 'Attention', p: [-2.8, Y.att, 0], d: 3},
            {t: 'Transformer layers', p: [-3.2, layerY(3), 0], d: 4},
            {t: 'Prediction', p: [-2.3, Y.pred, 0], d: 5},
          ].map((l) => (
            <Pin key={l.t} f={f} p={l.p as [number, number, number]} o={win(f, 2150 + l.d * 10, 2400, 26, 22)} align="right" dx={-10}>
              <span style={{...stageLabel, fontSize: 25}}>{l.t} —</span>
            </Pin>
          ))}
          <Pin f={f} p={LOOP.getPointAt(0.5).toArray() as [number, number, number]} o={win(f, 2220, 2400, 26, 22)} align="right" dx={-18}>
            <span style={{...stageLabel, fontSize: 25}}>↻ Repeat</span>
          </Pin>
        </>
      ) : null}

      {/* brand */}
      {f > 2440 ? <Brand f={f} /> : null}
      <AbsoluteFill style={{background: '#000', opacity: prog(f, 2648, 2700, easeInOutCubic)}} />
      <AbsoluteFill style={{background: '#000', opacity: 1 - clamp(f / 10)}} />
    </AbsoluteFill>
  );
};

const Brand: React.FC<{f: number}> = ({f}) => {
  const a = 2486;
  const p = easeOutCubic(clamp((f - a) / 60));
  const spacing = interpolateSafe(p, 0.7, 0.34);
  const line = easeInOutCubic(clamp((f - a - 20) / 50));
  return (
    <div style={{position: 'absolute', top: 1120, left: 60, right: 60, textAlign: 'center'}}>
      <div
        style={{
          fontFamily: FONT.en,
          fontWeight: 200,
          fontSize: 100,
          letterSpacing: `${spacing}em`,
          marginRight: `-${spacing}em`,
          color: '#effff8',
          opacity: p,
          filter: `blur(${(1 - p) * 12}px)`,
          textShadow: '0 0 40px rgba(46, 230, 166, 0.55), 0 0 90px rgba(18, 224, 160, 0.25)',
        }}
      >
        HLM VERSE
      </div>
      <div style={{margin: '26px auto 0', width: 520 * line, height: 1.5, background: 'linear-gradient(90deg, transparent, #2ee6a6, transparent)'}} />
      <Words text="INSIDE AI  ·  EPISODE 01" f={f} a={a + 40} b={2700} stagger={4} style={{fontFamily: FONT.mono, fontSize: 30, letterSpacing: '0.28em', color: MINT, marginTop: 26, textShadow: SHADOW}} />
      <Words text="@thehlmverse" f={f} a={a + 58} b={2700} style={{fontFamily: FONT.en, fontWeight: 300, fontSize: 38, color: 'rgba(236,255,247,0.85)', marginTop: 18, textShadow: SHADOW}} />
      <Words text="Explore what happens behind the prompt." f={f} a={a + 84} b={2700} stagger={3} style={{fontFamily: FONT.en, fontWeight: 300, fontSize: 42, color: EN_SOFT, marginTop: 44, textShadow: SHADOW}} />
      <Words text="اكتشف ما يحدث خلف السؤال." f={f} a={a + 96} b={2700} rtl stagger={4} style={{fontFamily: FONT.ar, fontWeight: 300, fontSize: 40, color: 'rgba(200, 255, 232, 0.85)', marginTop: 12, textShadow: SHADOW}} />
    </div>
  );
};
