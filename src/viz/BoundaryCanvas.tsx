import { useEffect, useRef } from 'react';
import type { Point } from '../ml/datasets';

interface Props {
  grid?: Float32Array | null; // G×G model outputs P(class 1); rows from y=+1 (top) to y=−1
  gridSize: number;
  train: Point[];
  val: Point[];
  ghost?: Float32Array | null;
  highlight?: number[]; // indices into `train` (last mini-batch)
  label: string;
  size?: number;
}

const C0 = [42, 52, 64], C1 = [95, 225, 255], BG = [11, 13, 16];

/** Decision boundary: background colour = real model output at each point of a grid. */
export function BoundaryCanvas({ grid, gridSize: G, train, val, ghost, highlight, label, size = 480 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const g = cv.getContext('2d')!;
    const S = cv.width;
    g.fillStyle = `rgb(${BG})`;
    g.fillRect(0, 0, S, S);
    if (grid) {
      const img = g.createImageData(G, G);
      for (let k = 0; k < G * G; k++) {
        const p = grid[k];
        const c = p >= 0.5 ? C1 : C0;
        const s = Math.min(1, Math.abs(p - 0.5) * 2) * 0.55 + 0.08;
        img.data[k * 4] = BG[0] + (c[0] - BG[0]) * s;
        img.data[k * 4 + 1] = BG[1] + (c[1] - BG[1]) * s;
        img.data[k * 4 + 2] = BG[2] + (c[2] - BG[2]) * s;
        img.data[k * 4 + 3] = 255;
      }
      const tmp = document.createElement('canvas');
      tmp.width = tmp.height = G;
      tmp.getContext('2d')!.putImageData(img, 0, 0);
      g.imageSmoothingEnabled = true;
      g.drawImage(tmp, 0, 0, S, S);
      contour(g, grid, G, S, 'rgba(230,237,243,0.9)', []);
    }
    if (ghost) contour(g, ghost, G, S, 'rgba(255,197,107,0.95)', [6, 5]);
    // axes
    g.strokeStyle = 'rgba(230,237,243,0.12)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.moveTo(0, S / 2); g.lineTo(S, S / 2); g.stroke();
    const toPx = (p: Point) => [((p.x + 1) / 2) * S, ((1 - p.y) / 2) * S];
    const hl = new Set(highlight ?? []);
    const dot = (p: Point, alpha: number, r: number, hot: boolean) => {
      const [x, y] = toPx(p);
      g.globalAlpha = alpha;
      g.beginPath();
      g.arc(x, y, hot ? r + 2 : r, 0, Math.PI * 2);
      if (p.label === 1) { g.fillStyle = '#5fe1ff'; g.fill(); g.strokeStyle = '#04121a'; g.lineWidth = 1; g.stroke(); }
      else { g.strokeStyle = '#e6edf3'; g.lineWidth = 1.6; g.stroke(); }
      if (hot) { g.strokeStyle = '#ffc56b'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 5, 0, Math.PI * 2); g.stroke(); }
    };
    const r = Math.max(2.5, S / 150);
    val.forEach((p) => dot(p, 0.45, r * 0.85, false));
    train.forEach((p, i) => dot(p, 1, r, hl.has(i)));
    g.globalAlpha = 1;
  }, [grid, G, train, val, ghost, highlight]);
  return <canvas ref={ref} width={size} height={size} role="img" aria-label={label} style={{ width: '100%', maxWidth: size, aspectRatio: '1', borderRadius: 10, border: '1px solid var(--line)' }} />;
}

/** Marching squares on the 0.5 level of a G×G grid. */
function contour(g: CanvasRenderingContext2D, f: Float32Array, G: number, S: number, color: string, dash: number[]) {
  const cell = S / G;
  const at = (r: number, c: number) => f[r * G + c] - 0.5;
  const lerp = (a: number, b: number) => a / (a - b);
  g.save();
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.setLineDash(dash);
  g.beginPath();
  for (let r = 0; r < G - 1; r++) {
    for (let c = 0; c < G - 1; c++) {
      const tl = at(r, c), tr = at(r, c + 1), br = at(r + 1, c + 1), bl = at(r + 1, c);
      const pts: [number, number][] = [];
      const cx = (c + 0.5) * cell, cy = (r + 0.5) * cell;
      if ((tl > 0) !== (tr > 0)) pts.push([cx + lerp(tl, tr) * cell, cy]);
      if ((tr > 0) !== (br > 0)) pts.push([cx + cell, cy + lerp(tr, br) * cell]);
      if ((bl > 0) !== (br > 0)) pts.push([cx + lerp(bl, br) * cell, cy + cell]);
      if ((tl > 0) !== (bl > 0)) pts.push([cx, cy + lerp(tl, bl) * cell]);
      if (pts.length >= 2) { g.moveTo(...pts[0]); g.lineTo(...pts[1]); }
      if (pts.length === 4) { g.moveTo(...pts[2]); g.lineTo(...pts[3]); }
    }
  }
  g.stroke();
  g.restore();
}
