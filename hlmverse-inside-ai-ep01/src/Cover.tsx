import {ThreeCanvas} from '@remotion/three';
import {useEffect, useState} from 'react';
import {AbsoluteFill, useDelayRender, useVideoConfig} from 'remotion';
import {loadAllFonts} from './fonts';
import {World} from './three/World';
import {C, FONT} from './theme';

/**
 * Instagram cover (1080×1920). The important content sits inside the
 * centre 1080×1350 area, so it survives the 4:5 profile-grid crop.
 * Background: the film's own world. Rendered as a frame of a full-length
 * composition (see package.json "cover": --frame=COVER_FRAME) so the camera,
 * particles and bloom are exactly as in the film.
 */
export const COVER_FRAME = 2575;
const SHADOW = '0 0 30px rgba(18, 224, 160, 0.30), 0 2px 18px rgba(0, 0, 0, 0.9)';

export const Cover: React.FC = () => {
  const {width, height} = useVideoConfig();
  const {delayRender, continueRender, cancelRender} = useDelayRender();
  const [handle] = useState(() => delayRender('Loading fonts'));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    loadAllFonts().then(() => setReady(true)).catch((e) => cancelRender(e));
  }, [cancelRender]);
  useEffect(() => {
    if (ready) continueRender(handle);
  }, [ready, handle, continueRender]);

  return (
    <AbsoluteFill style={{backgroundColor: C.black}}>
      {ready ? (
        <ThreeCanvas flat linear width={width} height={height} gl={{antialias: true, alpha: false}} camera={{fov: 36, near: 0.1, far: 600, position: [0, 0, 30]}}>
            <World />
        </ThreeCanvas>
      ) : null}
      {/* soft vignette, no boxes behind text */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(120% 70% at 50% 42%, transparent 40%, rgba(0,4,3,0.75) 100%), linear-gradient(180deg, rgba(0,4,3,0.55) 0%, transparent 18%, transparent 52%, rgba(0,4,3,0.82) 80%)',
        }}
      />
      {ready ? (
        <AbsoluteFill style={{alignItems: 'center', color: C.white, textAlign: 'center'}}>
          <div style={{position: 'absolute', top: 330, fontFamily: FONT.mono, fontSize: 30, letterSpacing: '0.42em', color: C.mint, textShadow: SHADOW, paddingLeft: '0.42em'}}>
            HLM VERSE
          </div>
          <div style={{position: 'absolute', top: 1040, left: 60, right: 60}}>
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22}}>
              <div style={{width: 80, height: 1.5, background: `linear-gradient(90deg, transparent, ${C.mint})`}} />
              <div style={{fontFamily: FONT.mono, fontSize: 30, letterSpacing: '0.3em', color: C.mint, textShadow: SHADOW, paddingLeft: '0.3em'}}>EPISODE 01</div>
              <div style={{width: 80, height: 1.5, background: `linear-gradient(270deg, transparent, ${C.mint})`}} />
            </div>
            <div style={{fontFamily: FONT.en, fontWeight: 200, fontSize: 132, letterSpacing: '0.04em', marginTop: 26, lineHeight: 1, textShadow: SHADOW}}>
              Inside AI
            </div>
            <div style={{fontFamily: FONT.en, fontWeight: 300, fontSize: 52, marginTop: 34, color: 'rgba(236,255,247,0.94)', textShadow: SHADOW}}>
              How Large Language Models Work
            </div>
            <div dir="rtl" style={{fontFamily: FONT.ar, fontWeight: 300, fontSize: 48, marginTop: 16, color: 'rgba(200,255,232,0.9)', textShadow: SHADOW}}>
              كيف تعمل النماذج اللغوية الكبيرة
            </div>
          </div>
          <div style={{position: 'absolute', top: 1500, fontFamily: FONT.en, fontWeight: 300, fontSize: 36, color: 'rgba(236,255,247,0.8)', textShadow: SHADOW}}>
            @thehlmverse
          </div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
