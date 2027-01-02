import { useEffect, useState, type ReactNode } from 'react'

export interface DonutSegment {
  label: string
  value: number
  color: string
}

interface DonutChartProps {
  segments: readonly DonutSegment[]
  size?: number
  stroke?: number
  ariaLabel: string
  children?: ReactNode
}

const SEGMENT_GAP = 2.5

export function DonutChart({
  segments,
  size = 135,
  stroke = 14,
  ariaLabel,
  children,
}: DonutChartProps) {
  const [drawn, setDrawn] = useState(false)

  useEffect(() => {
    const frame = requestAnimationFrame(() => setDrawn(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  const total = segments.reduce((sum, segment) => sum + Math.max(segment.value, 0), 0)
  const center = size / 2
  const radius = (size - stroke) / 2

  let cursor = 0
  const arcs = segments.map((segment) => {
    const value = Math.max(segment.value, 0)
    const pct = total > 0 ? (value / total) * 100 : 0
    const visible = Math.max(pct - SEGMENT_GAP, 0)
    const arc = {
      key: segment.label,
      color: segment.color,
      label: segment.label,
      value,
      pct,
      dash: drawn ? `${visible} ${100 - visible}` : '0 100',
      offset: -cursor,
    }
    cursor += pct
    return arc
  })

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={ariaLabel}
        className="-rotate-90"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="var(--secondary)"
          strokeWidth={stroke}
        />
        {total > 0
          ? arcs.map((arc) =>
              arc.value > 0 ? (
                <circle
                  key={arc.key}
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  pathLength={100}
                  strokeDasharray={arc.dash}
                  strokeDashoffset={arc.offset}
                  style={{
                    transition: 'stroke-dasharray 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className="motion-reduce:transition-none"
                >
                  <title>{`${arc.label}: ${arc.value} (${Math.round(arc.pct)}%)`}</title>
                </circle>
              ) : null,
            )
          : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children}
      </div>
    </div>
  )
}
