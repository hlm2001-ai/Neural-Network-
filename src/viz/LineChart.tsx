interface Series { name: string; values: number[]; color: string; dash?: string }

/** Minimal SVG line chart (x = epoch). Values are drawn exactly as given. */
export function LineChart({ series, title, yMin, yMax, format = (v: number) => v.toFixed(2), height = 170 }: { series: Series[]; title: string; yMin?: number; yMax?: number; format?: (v: number) => string; height?: number }) {
  const W = 520, H = height, l = 44, r = 10, t = 10, b = 22;
  const n = Math.max(1, ...series.map((s) => s.values.length));
  const all = series.flatMap((s) => s.values.filter(Number.isFinite));
  const lo = yMin ?? (all.length ? Math.min(...all) : 0);
  const hi = yMax ?? (all.length ? Math.max(...all) : 1);
  const span = hi - lo || 1;
  const x = (i: number) => l + (n <= 1 ? 0 : (i / (n - 1)) * (W - l - r));
  const y = (v: number) => t + (1 - (v - lo) / span) * (H - t - b);
  const path = (vals: number[]) => {
    const step = Math.max(1, Math.floor(vals.length / 400));
    let d = '';
    for (let i = 0; i < vals.length; i += step) {
      if (!Number.isFinite(vals[i])) continue;
      d += `${d ? 'L' : 'M'}${x(i).toFixed(1)} ${y(vals[i]).toFixed(1)}`;
    }
    const last = vals.length - 1;
    if (last > 0 && last % step !== 0 && Number.isFinite(vals[last])) d += `L${x(last).toFixed(1)} ${y(vals[last]).toFixed(1)}`;
    return d;
  };
  const ticks = [lo, lo + span / 2, hi];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title} style={{ display: 'block', direction: 'ltr' }}>
      <title>{title}</title>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={l} x2={W - r} y1={y(v)} y2={y(v)} stroke="#e6edf3" strokeOpacity={0.08} />
          <text x={l - 6} y={y(v) + 4} textAnchor="end" fontSize="10" fill="#8a96a3" fontFamily="IBM Plex Mono, monospace">{format(v)}</text>
        </g>
      ))}
      <text x={W - r} y={H - 6} textAnchor="end" fontSize="10" fill="#8a96a3" fontFamily="IBM Plex Mono, monospace">epoch {n}</text>
      <text x={l} y={H - 6} fontSize="10" fill="#8a96a3" fontFamily="IBM Plex Mono, monospace">1</text>
      {series.map((s) => <path key={s.name} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={1.8} strokeDasharray={s.dash} />)}
      {series.map((s, i) => (
        <g key={s.name + 'k'} transform={`translate(${l + 8 + i * 150}, ${t + 4})`}>
          <line x1={0} x2={18} y1={5} y2={5} stroke={s.color} strokeWidth={2} strokeDasharray={s.dash} />
          <text x={24} y={9} fontSize="11" fill="#c7d0d9" fontFamily="IBM Plex Sans, IBM Plex Sans Arabic, sans-serif">{s.name}</text>
        </g>
      ))}
    </svg>
  );
}
