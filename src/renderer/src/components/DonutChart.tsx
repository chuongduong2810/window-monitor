import { motion } from 'framer-motion'
import { formatPct } from '../lib/format'

interface DonutChartProps {
  /** Fraction used, 0..1. */
  fraction: number
  /** Diameter in px. */
  size?: number
  /** Stroke thickness in px. */
  thickness?: number
  /** Center label (top line). */
  label?: string
  /** Center sublabel (bottom line). */
  sublabel?: string
}

/**
 * Animated SVG donut gauge for disk usage. The arc grows from 0 to `fraction`
 * on mount, and its color shifts green→amber→red as usage climbs.
 */
export function DonutChart({
  fraction,
  size = 160,
  thickness = 14,
  label,
  sublabel
}: DonutChartProps): JSX.Element {
  const clamped = Math.max(0, Math.min(1, fraction))
  const radius = (size - thickness) / 2
  const circumference = 2 * Math.PI * radius
  const color = clamped >= 0.9 ? '#ff6b81' : clamped >= 0.75 ? '#ffb454' : '#3ddc97'

  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={thickness}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - clamped) }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
          style={{ filter: `drop-shadow(0 0 6px ${color}66)` }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-2xl font-bold text-ink">{label ?? formatPct(clamped)}</span>
        {sublabel && <span className="mt-0.5 text-xs text-ink-muted">{sublabel}</span>}
      </div>
    </div>
  )
}
