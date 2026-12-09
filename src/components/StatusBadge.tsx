export type StatusBadgeVariant = 'success' | 'warning' | 'error' | 'neutral' | 'brand'

interface StatusBadgeProps {
  variant?: StatusBadgeVariant
  label: string
}

const TEXT_CLASSES: Record<StatusBadgeVariant, string> = {
  success: 'text-status-success',
  warning: 'text-status-warning',
  error: 'text-destructive',
  neutral: 'text-muted-foreground',
  brand: 'text-primary',
}

export function StatusBadge({ variant = 'neutral', label }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center text-xs font-medium leading-4 whitespace-nowrap ${TEXT_CLASSES[variant]}`}
    >
      {label}
    </span>
  )
}
