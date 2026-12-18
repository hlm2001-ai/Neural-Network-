import * as THREE from 'three';
import {useMemo} from 'react';
import {SOFT_POINT_FRAG} from './glsl';
import {ADDITIVE} from './util';

export type Flare = {p: [number, number, number]; a: number; s: number; c?: string};

const MAX = 512;
/** cheap glowing point lights (sparks, energy heads, markers) — world-sized */
export const Flares: React.FC<{items: Flare[]}> = ({items}) => {
  const {geo, mat} = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(MAX), 1));
    g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(MAX), 1));
    const m = new THREE.ShaderMaterial({
      ...ADDITIVE,
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aA; attribute float aS; varying vec3 vColor; varying float vAlpha;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp(aS * projectionMatrix[1][1] * 960.0 / -mv.z, 0.0, 512.0); vColor = aColor; vAlpha = aA; }`,
      fragmentShader: SOFT_POINT_FRAG,
    });
    return {geo: g, mat: m};
  }, []);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colA = geo.getAttribute('aColor') as THREE.BufferAttribute;
  const aA = geo.getAttribute('aA') as THREE.BufferAttribute;
  const aS = geo.getAttribute('aS') as THREE.BufferAttribute;
  const c = new THREE.Color();
  const n = Math.min(MAX, items.length);
  for (let i = 0; i < n; i++) {
    const it = items[i];
    pos.setXYZ(i, ...it.p);
    c.set(it.c ?? '#9cf7d6');
    colA.setXYZ(i, c.r, c.g, c.b);
    aA.setX(i, Math.max(0, it.a));
    aS.setX(i, it.s);
  }
  geo.setDrawRange(0, n);
  pos.needsUpdate = colA.needsUpdate = aA.needsUpdate = aS.needsUpdate = true;
  if (n === 0) return null;
  return <points geometry={geo} material={mat} frustumCulled={false} />;
};
