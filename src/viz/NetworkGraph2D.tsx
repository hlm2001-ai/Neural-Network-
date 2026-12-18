import { memo } from 'react';
import type { ForwardTrace, Snapshot } from '../ml/mlp';

interface Props {
  sizes: number[];
  snapshot?: Snapshot | null;
  trace?: ForwardTrace | null;
  gradients?: boolean; // colour edges by |∂L/∂w| instead of w
  selected?: { l: number; i: number } | null;
  onSelect?: (l: number, i: number) => void;
  labels?: string[];
  height?: number;
  title: string;
}

/** Flat "instrument" view of a network: every line is a real weight (or a real gradient). */
export const NetworkGraph2D = memo(function NetworkGraph2D({ sizes, snapshot, trace, gradients, selected, onSelect, labels, height = 300, title }: Props) {
  const W = 720, H = height, padX = 50, padY = 26;
  const maxN = Math.max(...sizes);
  const colX = (l: number) => (sizes.length === 1 ? W / 2 : padX + (l * (W - 2 * padX)) / (sizes.length - 1));
  const gap = Math.min(40, (H - 2 * padY - 18) / Math.max(1, maxN - 1));
  const rowY = (l: number, i: number) => (H - 18) / 2 + (i - (sizes[l] - 1) / 2) * gap;
  const src = gradients ? snapshot?.gW : snapshot?.W;
  let maxAbs = 1e-9;
  src?.forEach((w) => w.forEach((v) => { if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v); }));
  const r = Math.max(5, Math.min(11, gap * 0.32));

  const edges: JSX.Element[] = [];
  for (let l = 0; l < sizes.length - 1; l++) {
    for (let j = 0; j < sizes[l + 1]; j++) {
      for (let i = 0; i < sizes[l]; i++) {
        const v = src ? src[l][j * sizes[l] + i] : 0;
        const m = Math.abs(v) / maxAbs;
        const hot = selected && selected.l === l + 1 && selected.i === j;
        const dim = selected && !hot;
        const x1 = colX(l), y1 = rowY(l, i), x2 = colX(l + 1), y2 = rowY(l + 1, j);
        const mx = (x1 + x2) / 2;
        const color = gradients ? '#ffffff' : v >= 0 ? '#5fe1ff' : '#c9d1d9';
        const op = src ? (gradients ? 0.08 + 0.92 * m : 0.12 + 0.75 * m) * (dim ? 0.3 : 1) : 0.15;
        edges.push(
          <path key={`${l}-${j}-${i}`} d={`M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`} fill="none" stroke={color} strokeOpacity={op}
            strokeWidth={src ? 0.6 + 3.2 * m : 0.8} strokeDasharray={!gradients && v < 0 ? '4 3' : undefined} />,
        );
      }
    }
  }
  const nodes: JSX.Element[] = [];
  sizes.forEach((n, l) => {
    for (let i = 0; i < n; i++) {
      const a = trace?.a[l]?.[i];
      const fill = a === undefined ? 0 : Math.min(1, Math.abs(a));
      const sel = selected && selected.l === l && selected.i === i;
      nodes.push(
        <g key={`n${l}-${i}`} onClick={onSelect ? () => onSelect(l, i) : undefined} style={{ cursor: onSelect ? 'pointer' : undefined }}>
          <circle cx={colX(l)} cy={rowY(l, i)} r={r} fill="#0f1216" stroke={sel ? '#5fe1ff' : '#e6edf3'} strokeOpacity={sel ? 1 : 0.55} strokeWidth={sel ? 2.4 : 1.2} />
          {a !== undefined && <circle cx={colX(l)} cy={rowY(l, i)} r={r * (0.3 + 0.6 * fill)} fill={a >= 0 ? '#5fe1ff' : '#c9d1d9'} fillOpacity={0.35 + 0.65 * fill} />}
        </g>,
      );
    }
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title} style={{ display: 'block', direction: 'ltr' }}>
      <title>{title}</title>
      {edges}
      {nodes}
      {labels?.map((s, l) => (
        <text key={l} x={colX(l)} y={H - 4} textAnchor="middle" fontSize="11" fill="#8a96a3" fontFamily="IBM Plex Mono, monospace">{s}</text>
      ))}
    </svg>
  );
});
