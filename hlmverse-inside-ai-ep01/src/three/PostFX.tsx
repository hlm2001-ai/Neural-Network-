import {useFrame, useThree} from '@react-three/fiber';
import {useMemo} from 'react';
import * as THREE from 'three';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {W, H} from '../timeline';

/**
 * Controlled bloom. NOTE: useFrame is used ONLY to take over the final render call
 * (priority 1). It never animates anything: every value is set from useCurrentFrame()
 * by the parent, and Remotion's ThreeCanvas calls advance() exactly once per frame,
 * so output stays deterministic.
 */
export const PostFX: React.FC<{strength: number; radius?: number; threshold?: number}> = ({strength, radius = 0.55, threshold = 0.18}) => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const fx = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(W, H, {type: THREE.HalfFloatType, samples: 4});
    const composer = new EffectComposer(gl, target);
    composer.setPixelRatio(1);
    composer.setSize(W, H);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), strength, radius, threshold);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    return {composer, bloom};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);
  fx.bloom.strength = strength;
  fx.bloom.radius = radius;
  fx.bloom.threshold = threshold;
  useFrame(() => fx.composer.render(), 1);
  return null;
};
