import type { StatusBadgeVariant } from '@/components/StatusBadge'

export type PrStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'funds_released'
  | 'pending_settlement'
  | 'completed'

const PR_STATUS_META: Record<PrStatus, { label: string; variant: StatusBadgeVariant }> = {
  pending: { label: 'Menunggu', variant: 'warning' },
  approved: { label: 'Disetujui', variant: 'success' },
  rejected: { label: 'Ditolak', variant: 'error' },
  funds_released: { label: 'Dana dicairkan', variant: 'brand' },
  pending_settlement: { label: 'Menunggu verifikasi', variant: 'warning' },
  completed: { label: 'Selesai', variant: 'success' },
}

export function getPrStatusMeta(status: string): { label: string; variant: StatusBadgeVariant } {
  return PR_STATUS_META[status as PrStatus] ?? { label: status, variant: 'neutral' }
}
