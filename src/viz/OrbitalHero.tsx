import { useMemo, useRef, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Entry scene (ILLUSTRATIVE): a sphere of light that unfolds into the columns of a layered
 * network. It is decoration that introduces the "fold / unfold" idea used in the Explorer.
 */
export function OrbitalHero({ unfold, quality, reducedMotion, rtl = false }: { unfold: MutableRefObject<boolean>; quality: 'high' | 'medium' | 'low'; reducedMotion: boolean; rtl?: boolean }) {
  return (
    <Canvas resize={{ offsetSize: true }} dpr={quality === 'high' ? [1, 2] : 1} camera={{ position: [0, 0, 9], fov: 45 }} gl={{ antialias: true }} aria-hidden="true" style={{ position: 'absolute', inset: 0 }}>
      <HeroScene unfold={unfold} count={quality === 'high' ? 2600 : quality === 'medium' ? 1400 : 700} reducedMotion={reducedMotion} rtl={rtl} />
    </Canvas>
  );
}

function HeroScene({ unfold, count, reducedMotion, rtl }: { unfold: MutableRefObject<boolean>; count: number; reducedMotion: boolean; rtl: boolean }) {
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  // Wide screens: the scene sits beside the copy (opposite side in RTL). Narrow screens: behind it, centred.
  const offsetX = aspect > 1.15 ? (rtl ? -2.4 : 2.4) : 0;
  const scale = aspect > 1.15 ? 1 : 0.8;
  const pts = useRef<THREE.Points>(null);
  const lines = useRef<THREE.LineSegments>(null);
  const t = useRef(0);
  const data = useMemo(() => {
    const sphere = new Float32Array(count * 3), layers = new Float32Array(count * 3), size = new Float32Array(count);
    const golden = Math.PI * (3 - Math.sqrt(5));
    const cols = [4, 7, 9, 9, 7, 3];
    const nodeCount = cols.reduce((a, b) => a + b, 0);
    const nodes: THREE.Vector3[] = [];
    cols.forEach((n, l) => { for (let i = 0; i < n; i++) nodes.push(new THREE.Vector3((l - 2.5) * 1.5, ((n - 1) / 2 - i) * 0.55, 0)); });
    for (let k = 0; k < count; k++) {
      const y = 1 - (2 * (k + 0.5)) / count, r = Math.sqrt(1 - y * y);
      sphere.set([Math.cos(golden * k) * r * 2.6, y * 2.6, Math.sin(golden * k) * r * 2.6], k * 3);
      const n = nodes[k % nodeCount];
      const j = new THREE.Vector3().randomDirection().multiplyScalar(k < nodeCount ? 0 : 0.05 + Math.random() * 0.12);
      layers.set([n.x + j.x, n.y + j.y, n.z + j.z * 2], k * 3);
      size[k] = k < nodeCount ? 1 : 0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(sphere.slice(), 3));
    // edges between consecutive columns (shown when unfolded)
    const seg: number[] = [];
    let off = 0;
    for (let l = 0; l < cols.length - 1; l++) {
      for (let i = 0; i < cols[l]; i++) for (let j = 0; j < cols[l + 1]; j++) {
        const a = nodes[off + i], b = nodes[off + cols[l] + j];
        seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
      off += cols[l];
    }
    const lgeo = new THREE.BufferGeometry();
    lgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seg), 3));
    return { sphere, layers, geo, lgeo };
  }, [count]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(0.05, dtRaw);
    const target = unfold.current ? 1 : 0;
    t.current = reducedMotion ? target : t.current + (target - t.current) * Math.min(1, dt * 1.8);
    const e = t.current * t.current * (3 - 2 * t.current);
    const p = data.geo.getAttribute('position') as THREE.BufferAttribute;
    const arr = p.array as Float32Array;
    for (let k = 0; k < arr.length; k++) arr[k] = data.sphere[k] + (data.layers[k] - data.sphere[k]) * e;
    p.needsUpdate = true;
    if (pts.current && !reducedMotion) pts.current.rotation.y += dt * 0.08 * (1 - e);
    if (pts.current) pts.current.rotation.y *= 1 - 0.04 * e;
    if (lines.current) {
      (lines.current.material as THREE.LineBasicMaterial).opacity = 0.16 * e;
      lines.current.rotation.y = pts.current?.rotation.y ?? 0;
    }
  });

  return (
    <>
      <color attach="background" args={['#06080b']} />
      <group position={[offsetX, aspect > 1.15 ? 0 : 0.6, 0]} scale={scale}>
        <points ref={pts} geometry={data.geo}>
          <pointsMaterial size={0.045} color="#9feaff" transparent opacity={aspect > 1.15 ? 0.9 : 0.4} blending={THREE.AdditiveBlending} depthWrite={false} sizeAttenuation />
        </points>
        <lineSegments ref={lines} geometry={data.lgeo}>
          <lineBasicMaterial color="#d4f3ff" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} />
        </lineSegments>
      </group>
    </>
  );
}
