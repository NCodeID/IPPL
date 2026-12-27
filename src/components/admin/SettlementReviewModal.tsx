import { useEffect, useState } from 'react'
import X from 'lucide-react/icons/x'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'
import {
  completeSettlement,
  fetchSettlementDetail,
  requestSettlementRevision,
  type SettlementDetail,
} from '@/lib/adminApi'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { formatRupiah, formatShortDateTime } from '@/lib/format'
import { getUserRole } from '@/lib/rbac'
import { extractApiErrorMessage } from '@/lib/kasirApi'

interface SettlementReviewModalProps {
  prId: number | null
  onClose: () => void
  onCompleted: (message: string) => void
}

const closeIcon = <X className="size-4" aria-hidden="true" />

export function SettlementReviewModal({
  prId,
  onClose,
  onCompleted,
}: SettlementReviewModalProps) {
  const { user } = useAuth()
  const [detail, setDetail] = useState<SettlementDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [note, setNote] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState<'complete' | 'revision' | null>(null)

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

    fetchSettlementDetail(prId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setDetail(data)
          setNote('')
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat detail settlement.'))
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

  const canDecide = getUserRole(user) === 'akuntan' && detail?.status === 'pending_settlement'

  const handleComplete = async () => {
    if (!detail || submitting !== null) return
    setSubmitting('complete')
    setActionError(null)
    try {
      const res = await completeSettlement(detail.id, note)
      onCompleted(res.message || `Settlement ${detail.request_number} berhasil disahkan.`)
      onClose()
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Gagal mengesahkan settlement.'))
    } finally {
      setSubmitting(null)
    }
  }

  const handleRevision = async () => {
    if (!detail || submitting !== null) return
    if (!note.trim()) {
      setActionError('Catatan revisi wajib diisi.')
      return
    }
    setSubmitting('revision')
    setActionError(null)
    try {
      const res = await requestSettlementRevision(detail.id, note)
      onCompleted(res.message || `Permintaan revisi ${detail.request_number} berhasil dikirim.`)
      onClose()
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Gagal mengirim permintaan revisi.'))
    } finally {
      setSubmitting(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settlement-modal-title"
      onClick={() => {
        if (submitting === null) onClose()
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="settlement-modal-title"
                className="text-base font-semibold tabular-nums text-foreground"
              >
                {detail ? detail.request_number : 'Verifikasi Settlement'}
              </h2>
              {detail ? (
                <StatusBadge
                  variant={detail.status === 'completed' ? 'success' : 'warning'}
                  label={
                    detail.status === 'completed'
                      ? 'Selesai'
                      : detail.revision_requested
                        ? 'Menunggu Revisi Gudang'
                        : 'Menunggu Verifikasi'
                  }
                />
              ) : null}
            </div>
            {detail ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                Pemohon: {detail.requester?.name ?? 'Gudang'} • Diperbarui{' '}
                {formatShortDateTime(detail.updated_at)}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={onClose}
            aria-label="Tutup verifikasi settlement"
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            {closeIcon}
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : errorMessage ? (
            <div className="rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-sm text-destructive">
              {errorMessage}
            </div>
          ) : detail ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-border bg-secondary/25 p-3">
                  <p className="text-[11px] font-medium text-muted-foreground">Estimasi</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    {formatRupiah(detail.reconciliation.estimated_total)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-secondary/25 p-3">
                  <p className="text-[11px] font-medium text-muted-foreground">Aktual</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    {formatRupiah(detail.reconciliation.actual_total)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-secondary/25 p-3">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Selisih ({detail.reconciliation.difference_label})
                  </p>
                  <p
                    className={
                      detail.reconciliation.difference < 0
                        ? 'mt-1 text-sm font-semibold tabular-nums text-destructive'
                        : 'mt-1 text-sm font-semibold tabular-nums text-status-success'
                    }
                  >
                    {formatRupiah(Math.abs(detail.reconciliation.difference))}
                  </p>
                </div>
              </div>

              {detail.note ? (
                <div className="rounded-lg border border-border bg-secondary/45 px-3.5 py-2.5 text-xs text-foreground">
                  <span className="font-semibold text-muted-foreground">Catatan: </span>
                  {detail.note}
                </div>
              ) : null}

              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-secondary/45 font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3.5 py-2">Bahan Baku</th>
                      <th className="px-2 py-2 text-right">Est. Qty</th>
                      <th className="px-2 py-2 text-right">Akt. Qty</th>
                      <th className="px-2 py-2 text-right">Est. Subtotal</th>
                      <th className="px-3.5 py-2 text-right">Akt. Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {detail.items.map((item) => {
                      const unit = item.ingredient?.unit_code ?? item.ingredient?.unit ?? ''
                      return (
                        <tr key={item.id}>
                          <td className="px-3.5 py-2.5 font-medium text-foreground">
                            {item.ingredient?.name ?? `Bahan #${item.id}`}
                          </td>
                          <td className="px-2 py-2.5 text-right tabular-nums text-muted-foreground">
                            {item.estimated_quantity} {unit}
                          </td>
                          <td className="px-2 py-2.5 text-right tabular-nums text-foreground">
                            {item.actual_quantity != null ? `${item.actual_quantity} ${unit}` : '—'}
                          </td>
                          <td className="px-2 py-2.5 text-right tabular-nums text-muted-foreground">
                            {formatRupiah(item.estimated_subtotal)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-medium tabular-nums text-foreground">
                            {item.actual_subtotal != null
                              ? formatRupiah(item.actual_subtotal)
                              : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {canDecide ? (
                <div className="space-y-2">
                  <Label htmlFor="settlement-review-note" className="text-xs font-medium">
                    Catatan pengesahan / permintaan revisi
                  </Label>
                  <textarea
                    id="settlement-review-note"
                    rows={3}
                    value={note}
                    onChange={(event) => {
                      setNote(event.target.value)
                      setActionError(null)
                    }}
                    placeholder="Opsional saat mengesahkan, wajib diisi jika meminta revisi nota..."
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
          {canDecide ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={submitting !== null}
                onClick={() => void handleRevision()}
                className="h-9 cursor-pointer rounded-md border-status-warning/50 bg-card px-4 text-xs font-semibold text-status-warning hover:bg-status-warning-bg"
              >
                {submitting === 'revision' ? 'Mengirim...' : 'Minta Revisi'}
              </Button>
              <Button
                type="button"
                disabled={submitting !== null}
                onClick={() => void handleComplete()}
                className="h-9 cursor-pointer rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
              >
                {submitting === 'complete' ? 'Mengesahkan...' : 'Sahkan Settlement'}
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
