import {useCurrentFrame} from 'remotion';
import {CameraRig} from './CameraRig';
import {Aurora, DataStreams, LightShafts, MathGlyphs, ParticleField, PlexusOrb, WaveField} from './Background';
import {pulses, Y} from '../timeline';
import {EVENTS} from '../data/events';
import {ChatPanel} from './Hook';
import {Subword, TokenParticles, TokenRow} from './Tokens';
import {Embeddings, PositionWave} from './Embeddings';
import {AttentionRow, LayerStack} from './Attention';
import {Prediction} from './Prediction';
import {Architecture, BrandOrb, brandFade} from './Reveal';
import {PostFX} from './PostFX';
import {win as w2} from '../timeline';

export const World: React.FC = () => {
  const frame = useCurrentFrame();
  const energy = Math.min(1.2, pulses(frame, EVENTS.majorPulses, 40) * 0.7) + w2(frame, 2060, 2440, 90, 60) * 0.6;
  const brand = brandFade(frame);
  const bgDim = 1 - brand * 0.55;
  return (
    <>
      <color attach="background" args={['#010605']} />
      <CameraRig />
      {/* living background */}
      <Aurora opacity={0.9 * bgDim} />
      <LightShafts opacity={1} />
      <ParticleField energy={energy} />
      <DataStreams opacity={0.85 * bgDim} />
      <MathGlyphs opacity={0.8 * bgDim} />
      <PlexusOrb position={[-17, 6, -34]} radius={6} seed={5} speed={0.05} opacity={0.75 * bgDim} />
      <PlexusOrb position={[19, -20, -42]} radius={8} seed={9} speed={-0.04} opacity={0.6 * bgDim} color="#17c3b2" />
      <PlexusOrb position={[-21, -48, -38]} radius={7} seed={13} speed={0.045} opacity={0.6 * bgDim} />
      <PlexusOrb position={[18, -72, -36]} radius={6.5} seed={17} speed={-0.05} opacity={0.65 * bgDim} color="#3fd6d0" />
      <WaveField position={[0, Y.pred - 24, -20]} opacity={0.36 * bgDim} size={170} />
      <WaveField position={[0, 24, -40]} opacity={0.2 * bgDim} size={170} />
      {/* the journey */}
      <ChatPanel />
      <TokenParticles />
      <TokenRow />
      <Subword />
      <PositionWave />
      <Embeddings brand={brand} />
      <AttentionRow brand={brand} />
      <LayerStack brand={brand} />
      <Prediction brand={brand} />
      <Architecture brand={brand} />
      <BrandOrb />
      <PostFX strength={0.42 + 0.22 * w2(frame, 2060, 2700, 80, 1) + energy * 0.12} radius={0.45} threshold={0.42} />
    </>
  );
};
