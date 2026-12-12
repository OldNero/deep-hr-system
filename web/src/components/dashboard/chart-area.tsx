import * as React from 'react';
import { cn } from '@/lib/utils';

export type AreaSeries = {
  key: string;
  color: string;
  fill?: boolean;
};

export type AreaPoint = { label: string; fullLabel?: string } & Record<string, string | number>;

type AreaChartProps = {
  points: AreaPoint[];
  series: AreaSeries[];
  height?: number;
  format?: (value: number) => string;
  labels?: { a: string; b: string };
  className?: string;
};

const PAD = { top: 16, right: 12, bottom: 28, left: 34 };

// A small dependency-free area chart in the reference composition: two series,
// soft gradient fill, faint grid, hover readout. Kept local because the project
// ships no chart library and the reference look is a composition, not a product
// of Recharts defaults.
export function AreaChart({ points, series, height = 260, format, labels, className }: AreaChartProps) {
  const wrap = React.useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = React.useState(720);
  const [hover, setHover] = React.useState<number | null>(null);

  React.useEffect(() => {
    const node = wrap.current;
    if (!node) return;
    const observer = new ResizeObserver(entries => {
      const next = entries[0]?.contentRect.width;
      if (next) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const innerW = Math.max(320, width - PAD.left - PAD.right);
  const innerH = Math.max(120, height - PAD.top - PAD.bottom);
  const max = Math.max(1, ...points.flatMap(point => series.map(item => Number(point[item.key] || 0))));
  const peak = Math.ceil(max / 5) * 5 || 5;
  const stepX = points.length > 1 ? innerW / (points.length - 1) : innerW;
  const x = (index: number) => PAD.left + index * stepX;
  const y = (value: number) => PAD.top + innerH - (value / peak) * innerH;

  const line = (key: string) => points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(Number(point[key] || 0)).toFixed(1)}`)
    .join(' ');
  const area = (key: string) => `${line(key)} L${x(points.length - 1).toFixed(1)},${PAD.top + innerH} L${PAD.left},${PAD.top + innerH} Z`;

  const gridValues = [0, 0.25, 0.5, 0.75, 1].map(ratio => Math.round(peak * ratio));
  const tickEvery = Math.max(1, Math.ceil(points.length / 6));
  const hovered = hover !== null ? points[hover] : null;
  const fmt = format || ((value: number) => String(value));

  const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const relative = (event.clientX - rect.left) * (width / rect.width) - PAD.left;
    const index = Math.round(relative / stepX);
    setHover(Math.min(points.length - 1, Math.max(0, index)));
  };

  return (
    <div ref={wrap} className={cn('relative w-full', className)}>
      <svg
        role="img"
        aria-label={labels ? `${labels.a} / ${labels.b}` : 'chart'}
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          {series.map(item => (
            <linearGradient id={`fill-${item.key}`} key={item.key} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={item.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={item.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>

        {gridValues.map(value => (
          <g key={value}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} stroke="currentColor" strokeOpacity="0.08" strokeDasharray="4 6" />
            <text x={PAD.left - 8} y={y(value) + 3} textAnchor="end" fontSize="10" fill="currentColor" fillOpacity="0.45">{fmt(value)}</text>
          </g>
        ))}

        {series.map(item => (
          <g key={item.key}>
            {item.fill !== false && <path d={area(item.key)} fill={`url(#fill-${item.key})`} />}
            <path d={line(item.key)} fill="none" stroke={item.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          </g>
        ))}

        {points.map((point, index) => (index % tickEvery === 0 || index === points.length - 1) && (
          <text key={`${point.label}-${index}`} x={x(index)} y={height - 8} textAnchor="middle" fontSize="10" fill="currentColor" fillOpacity="0.45">
            {point.label}
          </text>
        ))}

        {hover !== null && hovered && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="currentColor" strokeOpacity="0.2" />
            {series.map(item => (
              <circle key={item.key} cx={x(hover)} cy={y(Number(hovered[item.key] || 0))} r="3.5" fill={item.color} stroke="white" strokeWidth="2" />
            ))}
          </g>
        )}
      </svg>

      {hovered && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
          style={{
            insetInlineStart: `${Math.min(Math.max(x(hover ?? 0) - 70, 4), width - 150)}px`,
          }}
        >
          <p className="mb-1 font-medium">{hovered.fullLabel || hovered.label}</p>
          {series.map(item => (
            <div key={item.key} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="size-2 rounded-full" style={{ background: item.color }} />
                {labels ? (item.key === series[0].key ? labels.a : labels.b) : item.key}
              </span>
              <span className="font-medium tabular-nums">{fmt(Number(hovered[item.key] || 0))}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
