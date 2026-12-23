import { useEffect, useState } from 'react'
import X from 'lucide-react/icons/x'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge, type StatusBadgeVariant } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  approvePurchaseRequest,
  fetchPurchaseRequestDetail,
  rejectPurchaseRequest,
  type PurchaseRequestDetail,
} from '@/lib/adminApi'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { formatRupiah, formatShortDateTime } from '@/lib/format'
import { extractApiErrorMessage } from '@/lib/kasirApi'

interface PurchaseRequestReviewModalProps {
  prId: number | null
  onClose: () => void
  onCompleted: (message: string) => void
}

const PR_STATUS_META: Record<
  PurchaseRequestDetail['status'],
  { label: string; variant: StatusBadgeVariant }
> = {
  pending: { label: 'Menunggu', variant: 'warning' },
  approved: { label: 'Disetujui', variant: 'success' },
  rejected: { label: 'Ditolak', variant: 'error' },
}

const closeIcon = <X className="size-4" aria-hidden="true" />

export function PurchaseRequestReviewModal({
  prId,
  onClose,
  onCompleted,
}: PurchaseRequestReviewModalProps) {
  const [detail, setDetail] = useState<PurchaseRequestDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [note, setNote] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState<'approve' | 'reject' | null>(null)

  useEffect(() => {
    if (prId === null) {
      setDetail(null)
      setErrorMessage(null)
      setNote('')
      setActionError(null)
      return
    }

    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)
    setActionError(null)

    fetchPurchaseRequestDetail(prId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setDetail(data)
          setNote('')
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat detail purchase request.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [prId])

  useEffect(() => {
    if (prId === null) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && submitting === null) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [prId, submitting, onClose])

  if (prId === null) return null

  const handleApprove = async () => {
    if (!detail || submitting !== null) return
    setSubmitting('approve')
    setActionError(null)
    try {
      const res = await approvePurchaseRequest(detail.id, note)
      onCompleted(res.message || `Purchase request ${detail.request_number} disetujui.`)
      onClose()
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Gagal menyetujui purchase request.'))
    } finally {
      setSubmitting(null)
    }
  }

  const handleReject = async () => {
    if (!detail || submitting !== null) return
    if (!note.trim()) {
      setActionError('Alasan penolakan wajib diisi pada kolom catatan.')
      return
    }
    setSubmitting('reject')
    setActionError(null)
    try {
      const res = await rejectPurchaseRequest(detail.id, note)
      onCompleted(res.message || `Purchase request ${detail.request_number} ditolak.`)
      onClose()
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Gagal menolak purchase request.'))
    } finally {
      setSubmitting(null)
    }
  }

  const statusMeta = detail ? PR_STATUS_META[detail.status] : null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pr-review-modal-title"
      onClick={() => {
        if (submitting === null) onClose()
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="pr-review-modal-title"
                className="text-base font-semibold tabular-nums text-foreground"
              >
                {detail ? detail.request_number : 'Tinjau Purchase Request'}
              </h2>
              {statusMeta ? (
                <StatusBadge variant={statusMeta.variant} label={statusMeta.label} />
              ) : null}
            </div>
            {detail ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                Pemohon: {detail.requester?.name ?? 'Gudang'} • Dibuat{' '}
                {formatShortDateTime(detail.created_at)}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={onClose}
            aria-label="Tutup tinjauan purchase request"
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            {closeIcon}
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : errorMessage ? (
            <div className="rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-sm text-destructive">
              {errorMessage}
            </div>
          ) : detail ? (
            <>
              {detail.note ? (
                <div className="rounded-lg border border-border bg-secondary/45 px-3.5 py-2.5 text-xs text-foreground">
                  <span className="font-semibold text-muted-foreground">Catatan pengajuan: </span>
                  {detail.note}
                </div>
              ) : null}

              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3.5 py-2">Bahan Baku</th>
                      <th className="px-2 py-2 text-right">Qty</th>
                      <th className="px-3.5 py-2 text-right">Estimasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {detail.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3.5 py-2.5">
                          <p className="font-medium text-foreground">
                            {item.ingredient?.name ?? `Bahan #${item.id}`}
                          </p>
                          <p className="text-xs tabular-nums text-muted-foreground">
                            {formatRupiah(item.estimated_price)} /{' '}
                            {item.ingredient?.unit_code ?? item.ingredient?.unit ?? 'unit'}
                          </p>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-foreground">
                          {item.estimated_quantity}{' '}
                          {item.ingredient?.unit_code ?? item.ingredient?.unit ?? ''}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-medium tabular-nums text-foreground">
                          {formatRupiah(item.estimated_subtotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/25 px-4 py-3 text-sm font-semibold">
                <span className="text-foreground">Total Estimasi ({detail.items_count} item)</span>
                <span className="tabular-nums text-primary">
                  {formatRupiah(detail.estimated_total)}
                </span>
              </div>

              {detail.status === 'pending' ? (
                <div className="space-y-2">
                  <Label htmlFor="admin-pr-review-note" className="text-xs font-medium">
                    Catatan persetujuan / alasan penolakan
                  </Label>
                  <textarea
                    id="admin-pr-review-note"
                    rows={3}
                    value={note}
                    onChange={(event) => {
                      setNote(event.target.value)
                      setActionError(null)
                    }}
                    placeholder="Opsional saat menyetujui, wajib diisi jika menolak pengajuan..."
                    className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-ink-muted focus:border-brand-accent focus:ring-2 focus:ring-ring/30 focus:outline-none"
                  />
                  {actionError ? (
                    <p role="alert" className="text-xs text-destructive">
                      {actionError}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            disabled={submitting !== null}
            onClick={onClose}
            className="h-9 cursor-pointer rounded-md border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-secondary"
          >
            Tutup
          </Button>
          {detail?.status === 'pending' ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={submitting !== null}
                onClick={() => void handleReject()}
                className="h-9 cursor-pointer rounded-md border-destructive/40 bg-card px-4 text-xs font-semibold text-destructive hover:bg-status-error-bg"
              >
                {submitting === 'reject' ? 'Menolak...' : 'Tolak'}
              </Button>
              <Button
                type="button"
                disabled={submitting !== null}
                onClick={() => void handleApprove()}
                className="h-9 cursor-pointer rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
              >
                {submitting === 'approve' ? 'Menyetujui...' : 'Setujui'}
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
