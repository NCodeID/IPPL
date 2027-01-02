import type { StatusBadgeVariant } from '@/components/StatusBadge'

export interface OrderStatusMeta {
  label: string
  variant: StatusBadgeVariant
}

export const ORDER_STATUS_META: Record<string, OrderStatusMeta> = {
  pending: { label: 'Menunggu', variant: 'neutral' },
  cooking: { label: 'Dimasak', variant: 'warning' },
  ready: { label: 'Siap antar', variant: 'brand' },
  served: { label: 'Siap bayar', variant: 'success' },
  completed: { label: 'Selesai', variant: 'success' },
  cancelled: { label: 'Dibatalkan', variant: 'error' },
}

export function getOrderStatusMeta(status: string): OrderStatusMeta {
  return ORDER_STATUS_META[status] ?? { label: status, variant: 'neutral' }
}
