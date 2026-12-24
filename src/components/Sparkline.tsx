export function Sparkline({
  values,
  max,
  color = '#3b82f6',
  label,
}: {
  values: number[];
  max: number;
  color?: string;
  label: string;
}) {
  const width = 260;
  const height = 56;
  const safeMax = Math.max(1, max);
  const points = values.length > 0 ? values : [0, 0];

  const coords = points.map((v, i) => {
    const x = points.length === 1 ? width : (i / (points.length - 1)) * width;
    const clamped = Math.max(0, Math.min(safeMax, v));
    const y = height - 4 - (clamped / safeMax) * (height - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const linePath = `M ${coords.join(' L ')}`;
  const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-14 overflow-visible"
      role="img"
      aria-label={label}
      preserveAspectRatio="none"
    >
      <path d={areaPath} fill={color} fillOpacity="0.12" />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
