// A category's share of its budget as a ring. Over budget fills it in the danger colour.
export default function BudgetRing({ used, color, size = 44, stroke = 5, label }: { used: number; color: string; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const over = used > 1
  const shown = Math.max(0, Math.min(1, used))
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
      {shown > 0 && (
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke={over ? 'var(--danger)' : color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${shown * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
      {label && (
        <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size / 4.3} fontWeight={800} fill={over ? 'var(--danger-text)' : 'var(--ink)'}>{label}</text>
      )}
    </svg>
  )
}
