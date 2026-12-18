import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { ForwardTrace, Snapshot } from '../ml/mlp';

export interface View3D { rotX: number; rotY: number; zoom: number }
export type NeuronRef = { l: number; i: number } | null;
export type Picker = (clientX: number, clientY: number) => NeuronRef;

interface Props {
  snapshot: Snapshot;
  trace: ForwardTrace | null;
  revealed: boolean;
  paused: boolean;
  selected: NeuronRef;
  hovered: NeuronRef;
  stepLayer: number | null; // during step-by-step propagation: layers after this are dimmed
  view: MutableRefObject<View3D>;
  pickRef: MutableRefObject<Picker | null>;
  quality: 'high' | 'medium' | 'low';
  reducedMotion: boolean;
}

const CYAN = new THREE.Color('#5fe1ff');
const SILVER = new THREE.Color('#c9d1d9');
const DARK = new THREE.Color('#26303b');
const WHITE = new THREE.Color('#ffffff');

export function Network3D(p: Props) {
  const dpr: [number, number] | number = p.quality === 'high' ? [1, 2] : p.quality === 'medium' ? [1, 1.5] : 1;
  return (
    <Canvas resize={{ offsetSize: true }} dpr={dpr} gl={{ antialias: p.quality !== 'low', powerPreference: 'high-performance' }} camera={{ position: [0, 0, 9], fov: 45 }} style={{ position: 'absolute', inset: 0 }}>
      <Scene {...p} />
    </Canvas>
  );
}

function Scene({ snapshot, trace, revealed, paused, selected, hovered, stepLayer, view, pickRef, quality, reducedMotion }: Props) {
  const { camera, gl } = useThree();
  const sizes = snapshot.sizes;
  const L = sizes.length;

  // ---- static layout: layered positions (unfolded) and sphere positions (folded) ----
  const layout = useMemo(() => {
    const nodes: { l: number; i: number; layer: THREE.Vector3; sphere: THREE.Vector3 }[] = [];
    const total = sizes.reduce((a, b) => a + b, 0);
    const golden = Math.PI * (3 - Math.sqrt(5));
    let k = 0;
    const spanX = Math.min(2.2, 10 / Math.max(1, L - 1));
    sizes.forEach((n, l) => {
      for (let i = 0; i < n; i++, k++) {
        const y = 1 - (2 * (k + 0.5)) / total;
        const r = Math.sqrt(1 - y * y);
        nodes.push({
          l, i,
          layer: new THREE.Vector3((l - (L - 1) / 2) * spanX, ((n - 1) / 2 - i) * 0.62, 0),
          sphere: new THREE.Vector3(Math.cos(golden * k) * r, y, Math.sin(golden * k) * r).multiplyScalar(2.4),
        });
      }
    });
    const index = new Map(nodes.map((n, idx) => [`${n.l}:${n.i}`, idx]));
    const edges: { a: number; b: number; l: number; i: number; j: number }[] = [];
    for (let l = 0; l < L - 1; l++)
      for (let j = 0; j < sizes[l + 1]; j++)
        for (let i = 0; i < sizes[l]; i++) edges.push({ a: index.get(`${l}:${i}`)!, b: index.get(`${l + 1}:${j}`)!, l, i, j });
    return { nodes, edges, index };
  }, [sizes, L]);

  const group = useRef<THREE.Group>(null);
  const cores = useRef<THREE.InstancedMesh>(null);
  const halos = useRef<THREE.InstancedMesh>(null);
  const lines = useRef<THREE.LineSegments>(null);
  const flow = useRef<THREE.Points>(null);
  const ring = useRef<THREE.Mesh>(null);
  const hoverRing = useRef<THREE.Mesh>(null);
  const morph = useRef(revealed ? 1 : 0);
  const pos = useRef(layout.nodes.map(() => new THREE.Vector3()));
  const rot = useRef({ x: 0, y: 0, zoom: 9 });
  useEffect(() => { pos.current = layout.nodes.map(() => new THREE.Vector3()); }, [layout]);

  const edgeGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(layout.edges.length * 6), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(layout.edges.length * 6), 3));
    return g;
  }, [layout]);

  // ---- edge colours: real weights (sign → hue, |w| → brightness) ----
  useEffect(() => {
    let maxAbs = 1e-9;
    snapshot.W.forEach((w) => w.forEach((v) => { maxAbs = Math.max(maxAbs, Math.abs(v)); }));
    const col = edgeGeo.getAttribute('color') as THREE.BufferAttribute;
    const c = new THREE.Color();
    layout.edges.forEach((e, k) => {
      const w = snapshot.W[e.l][e.j * sizes[e.l] + e.i];
      const m = Math.abs(w) / maxAbs;
      let s = 0.05 + 0.65 * m;
      if (selected) s = selected.l === e.l + 1 && selected.i === e.j ? 0.25 + 0.75 * m : s * 0.22;
      if (stepLayer !== null && e.l + 1 > stepLayer) s *= 0.12;
      c.copy(w >= 0 ? CYAN : SILVER).multiplyScalar(s);
      col.setXYZ(k * 2, c.r, c.g, c.b);
      col.setXYZ(k * 2 + 1, c.r, c.g, c.b);
    });
    col.needsUpdate = true;
  }, [snapshot, selected, stepLayer, edgeGeo, layout, sizes]);

  // ---- node colours: real activations of the chosen input ----
  useEffect(() => {
    const mesh = cores.current, halo = halos.current;
    if (!mesh) return;
    const c = new THREE.Color();
    layout.nodes.forEach((n, k) => {
      const a = trace?.a[n.l]?.[n.i];
      const v = a === undefined ? 0.15 : Math.min(1, Math.abs(a));
      const dim = stepLayer !== null && n.l > stepLayer;
      const isSel = selected && selected.l === n.l && selected.i === n.i;
      c.copy(DARK).lerp(a !== undefined && a < 0 ? SILVER : CYAN, dim ? 0.05 : 0.25 + 0.75 * v);
      if (isSel) c.copy(WHITE);
      mesh.setColorAt(k, c);
      if (halo) {
        const neg = a !== undefined && a < 0;
        c.copy(neg ? SILVER : CYAN).multiplyScalar(dim ? 0 : (0.04 + 0.34 * v) * (neg ? 0.55 : 1));
        halo.setColorAt(k, c);
      }
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (halo?.instanceColor) halo.instanceColor.needsUpdate = true;
  }, [trace, selected, stepLayer, layout]);

  // ---- flow particles (ILLUSTRATIVE motion; density follows |w·a|, the real contribution) ----
  const particles = quality === 'high' ? 700 : quality === 'medium' ? 280 : 0;
  const flowData = useMemo(() => {
    if (!particles) return null;
    const weights = layout.edges.map((e) => {
      const w = Math.abs(snapshot.W[e.l][e.j * sizes[e.l] + e.i]);
      const a = trace ? Math.abs(trace.a[e.l][e.i]) : 0.5;
      return w * a + 1e-4;
    });
    const total = weights.reduce((s, v) => s + v, 0);
    const cdf: number[] = [];
    weights.reduce((acc, v, k) => (cdf[k] = acc + v / total), 0);
    const pick = (r: number) => { let lo = 0, hi = cdf.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < r) lo = mid + 1; else hi = mid; } return lo; };
    const edge = new Int32Array(particles), phase = new Float32Array(particles);
    for (let k = 0; k < particles; k++) { edge[k] = pick(Math.random()); phase[k] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(particles * 3), 3));
    return { edge, phase, geo: g, pick };
  }, [particles, layout, snapshot, trace, sizes]);

  const stars = useMemo(() => {
    const n = quality === 'low' ? 0 : 500;
    const arr = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(18 + Math.random() * 20);
      arr.set([v.x, v.y, v.z], k * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return g;
  }, [quality]);

  // ---- picking (shared by mouse, touch and hand gestures) ----
  useEffect(() => {
    pickRef.current = (cx, cy) => {
      const rect = gl.domElement.getBoundingClientRect();
      const g = group.current;
      if (!g) return null;
      let best: NeuronRef = null, bestD = 34;
      const v = new THREE.Vector3();
      pos.current.forEach((p, k) => {
        v.copy(p).applyMatrix4(g.matrixWorld).project(camera);
        const sx = rect.left + ((v.x + 1) / 2) * rect.width, sy = rect.top + ((1 - v.y) / 2) * rect.height;
        const d = Math.hypot(sx - cx, sy - cy);
        if (d < bestD && v.z < 1) { bestD = d; best = { l: layout.nodes[k].l, i: layout.nodes[k].i }; }
      });
      return best;
    };
    return () => { pickRef.current = null; };
  }, [camera, gl, layout, pickRef]);

  const tmpM = useMemo(() => new THREE.Matrix4(), []);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  useFrame((_, dtRaw) => {
    const dt = Math.min(0.05, dtRaw);
    const target = revealed ? 1 : 0;
    morph.current = reducedMotion ? target : morph.current + (target - morph.current) * Math.min(1, dt * 2.4);
    const m = morph.current;
    const ease = m * m * (3 - 2 * m);

    // camera + rotation (damped towards targets set by mouse / keys / gestures)
    const vw = view.current;
    if (!revealed && !paused && !reducedMotion) vw.rotY += dt * 0.12;
    rot.current.x += (vw.rotX - rot.current.x) * Math.min(1, dt * 8);
    rot.current.y += (vw.rotY - rot.current.y) * Math.min(1, dt * 8);
    rot.current.zoom += (vw.zoom - rot.current.zoom) * Math.min(1, dt * 8);
    if (group.current) group.current.rotation.set(rot.current.x, rot.current.y, 0);
    camera.position.set(0, 0, rot.current.zoom);
    camera.lookAt(0, 0, 0);

    layout.nodes.forEach((n, k) => pos.current[k].lerpVectors(n.sphere, n.layer, ease));
    const scale = 1;
    if (cores.current) {
      layout.nodes.forEach((n, k) => {
        const big = n.l === 0 || n.l === L - 1 ? 1.15 : 1;
        tmpM.compose(pos.current[k], tmpQ, new THREE.Vector3(big * scale, big * scale, big * scale));
        cores.current!.setMatrixAt(k, tmpM);
        if (halos.current) {
          const a = trace?.a[n.l]?.[n.i];
          const s = 0.7 + 1.1 * Math.min(1, Math.abs(a ?? 0.2));
          tmpM.compose(pos.current[k], tmpQ, new THREE.Vector3(s, s, s));
          halos.current.setMatrixAt(k, tmpM);
        }
      });
      cores.current.instanceMatrix.needsUpdate = true;
      if (halos.current) halos.current.instanceMatrix.needsUpdate = true;
    }
    const pa = edgeGeo.getAttribute('position') as THREE.BufferAttribute;
    layout.edges.forEach((e, k) => {
      const A = pos.current[e.a], B = pos.current[e.b];
      pa.setXYZ(k * 2, A.x, A.y, A.z);
      pa.setXYZ(k * 2 + 1, B.x, B.y, B.z);
    });
    pa.needsUpdate = true;

    if (flowData && flow.current) {
      const fp = flowData.geo.getAttribute('position') as THREE.BufferAttribute;
      const speed = paused ? 0 : 0.5;
      for (let k = 0; k < flowData.edge.length; k++) {
        flowData.phase[k] += dt * speed * (0.6 + (k % 7) * 0.08);
        if (flowData.phase[k] > 1) { flowData.phase[k] -= 1; flowData.edge[k] = flowData.pick(Math.random()); }
        const e = layout.edges[flowData.edge[k]];
        const A = pos.current[e.a], B = pos.current[e.b], t = flowData.phase[k];
        fp.setXYZ(k, A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t, A.z + (B.z - A.z) * t);
      }
      fp.needsUpdate = true;
      (flow.current.material as THREE.PointsMaterial).opacity = 0.15 + 0.75 * ease;
    }

    const place = (mesh: THREE.Mesh | null, r: NeuronRef) => {
      if (!mesh) return;
      const idx = r ? layout.index.get(`${r.l}:${r.i}`) : undefined;
      mesh.visible = idx !== undefined;
      if (idx !== undefined) {
        mesh.position.copy(pos.current[idx]);
        mesh.quaternion.copy(camera.quaternion).premultiply(group.current!.quaternion.clone().invert());
      }
    };
    place(ring.current, selected);
    place(hoverRing.current, hovered && (!selected || hovered.l !== selected.l || hovered.i !== selected.i) ? hovered : null);
  });

  return (
    <>
      <color attach="background" args={['#0b0d10']} />
      <fog attach="fog" args={['#0b0d10', 14, 40]} />
      {stars.attributes.position.count > 0 && (
        <points geometry={stars}>
          <pointsMaterial size={0.06} color="#9fb4c4" transparent opacity={0.5} sizeAttenuation depthWrite={false} />
        </points>
      )}
      <group ref={group}>
        <lineSegments ref={lines} geometry={edgeGeo}>
          <lineBasicMaterial vertexColors transparent blending={THREE.AdditiveBlending} depthWrite={false} />
        </lineSegments>
        {quality !== 'low' && (
          <instancedMesh ref={halos} args={[undefined, undefined, layout.nodes.length]} key={`h${layout.nodes.length}`}>
            <sphereGeometry args={[0.26, 16, 12]} />
            <meshBasicMaterial transparent opacity={0.38} blending={THREE.AdditiveBlending} depthWrite={false} />
          </instancedMesh>
        )}
        <instancedMesh ref={cores} args={[undefined, undefined, layout.nodes.length]} key={`c${layout.nodes.length}`}>
          <sphereGeometry args={[0.13, 20, 16]} />
          <meshBasicMaterial />
        </instancedMesh>
        {flowData && (
          <points ref={flow} geometry={flowData.geo}>
            <pointsMaterial size={0.07} color="#bff3ff" transparent opacity={0.8} blending={THREE.AdditiveBlending} depthWrite={false} sizeAttenuation />
          </points>
        )}
        <mesh ref={ring} visible={false}>
          <torusGeometry args={[0.27, 0.014, 8, 48]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <mesh ref={hoverRing} visible={false}>
          <torusGeometry args={[0.24, 0.01, 8, 40]} />
          <meshBasicMaterial color="#5fe1ff" transparent opacity={0.8} />
        </mesh>
      </group>
    </>
  );
}
