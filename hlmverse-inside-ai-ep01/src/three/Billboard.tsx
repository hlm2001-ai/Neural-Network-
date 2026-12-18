import {useMemo} from 'react';
import * as THREE from 'three';
import {useCurrentFrame} from 'remotion';
import {camQuat} from '../camera';
import {labelTexture, makeTextMat, type LabelOpts} from './kit';

/** world-space text label that always faces the camera */
export const Label: React.FC<{
  text: string;
  pos: [number, number, number];
  height: number;
  opacity: number;
  color?: string;
  opts?: LabelOpts;
  anchor?: 'center' | 'left' | 'right';
  /** Y rotation of the parent group, so the label still faces the camera */
  parentRotY?: number;
}> = ({text, pos, height, opacity, color = '#effff8', opts, anchor = 'center', parentRotY = 0}) => {
  const frame = useCurrentFrame();
  const {mat, aspect} = useMemo(() => {
    const l = labelTexture(text, opts);
    return {mat: makeTextMat(l.tex, color), aspect: l.aspect};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, color, JSON.stringify(opts ?? {})]);
  mat.uniforms.uOpacity.value = opacity;
  if (opacity <= 0.002) return null;
  let q = camQuat(frame);
  if (parentRotY !== 0) {
    q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -parentRotY).multiply(q);
  }
  const w = height * aspect;
  const off = anchor === 'left' ? w / 2 : anchor === 'right' ? -w / 2 : 0;
  return (
    <group position={pos} quaternion={q}>
      <mesh material={mat} position={[off, 0, 0]} renderOrder={5}>
        <planeGeometry args={[w, height]} />
      </mesh>
    </group>
  );
};

export const useQuat = () => {
  const frame = useCurrentFrame();
  return useMemo(() => camQuat(frame), [frame]) as THREE.Quaternion;
};
