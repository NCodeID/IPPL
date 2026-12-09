import { useCallback, useEffect, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge, type StatusBadgeVariant } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  fetchPaymentHistory,
  isRequestCanceled,
  type PaymentHistoryRow,
} from '@/lib/dashboardApi'
import { formatRupiah, formatShortDateTime } from '@/lib/format'
import { extractApiErrorMessage, reconcileOrderQris } from '@/lib/kasirApi'

interface KasirHistoryTabProps {
  refreshTick: number
  onOpenReceipt: (paymentId: number) => void
  onLoadingChange: (loading: boolean) => void
}

type StatusFilter = 'all' | 'success' | 'pending' | 'expired' | 'failed'
type MethodFilter = 'all' | 'cash' | 'qris'

const PAYMENT_STATUS_META: Record<
  PaymentHistoryRow['status'],
  { label: string; variant: StatusBadgeVariant }
> = {
  success: { label: 'Lunas', variant: 'success' },
  pending: { label: 'Pending', variant: 'warning' },
  expired: { label: 'Expired', variant: 'neutral' },
  failed: { label: 'Gagal', variant: 'error' },
}

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />

export function KasirHistoryTab({
  refreshTick,
  onOpenReceipt,
  onLoadingChange,
}: KasirHistoryTabProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [methodFilter, setMethodFilter] = useState<MethodFilter>('all')
  const [localReload, setLocalReload] = useState(0)

  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null)
  const [rows, setRows] = useState<PaymentHistoryRow[]>([])
  const [reconcilingId, setReconcilingId] = useState<number | null>(null)

  const reload = useCallback(() => {
    setLocalReload((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    onLoadingChange(true)
    setErrorMessage(null)

    fetchPaymentHistory(
      {
        status: statusFilter === 'all' ? undefined : statusFilter,
        method: methodFilter === 'all' ? undefined : methodFilter,
        per_page: 25,
      },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) setRows(res.data)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat riwayat pembayaran.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
          onLoadingChange(false)
        }
      })

    return () => controller.abort()
  }, [statusFilter, methodFilter, refreshTick, localReload, onLoadingChange])

  const handleReconcile = async (row: PaymentHistoryRow) => {
    if (reconcilingId !== null) return
    setReconcilingId(row.id)
    setErrorMessage(null)
    setNoticeMessage(null)
    try {
      const result = await reconcileOrderQris(row.order.id, row.id)
      if (result.payment.status === 'success') {
        setNoticeMessage(`Pembayaran ${row.reference} terkonfirmasi Lunas.`)
      } else if (result.payment.status === 'expired') {
        setNoticeMessage(`Pembayaran ${row.reference} telah kedaluwarsa.`)
      } else {
        setNoticeMessage(`Pembayaran ${row.reference} masih menunggu penyelesaian di penyedia.`)
      }
      reload()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal melakukan rekonsiliasi QRIS.'))
    } finally {
      setReconcilingId(null)
    }
  }

  return (
    <section
      role="tabpanel"
      id="tabpanel-history"
      aria-labelledby="tab-history"
      className="space-y-4"
    >
      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            {alertIcon}
            <span>{errorMessage}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={reload}
            className="h-7 cursor-pointer rounded-md border-destructive/30 bg-card px-2.5 text-xs font-medium text-destructive"
          >
            Coba lagi
          </Button>
        </div>
      ) : null}

      {noticeMessage ? (
        <div className="rounded-lg border border-border bg-secondary/60 px-4 py-2.5 text-xs font-medium text-foreground">
          {noticeMessage}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">Riwayat pembayaran</h2>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter status pembayaran"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              className="h-8 cursor-pointer rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground"
            >
              <option value="all">Semua status</option>
              <option value="success">Lunas</option>
              <option value="pending">Pending</option>
              <option value="expired">Expired</option>
              <option value="failed">Gagal</option>
            </select>

            <select
              aria-label="Filter metode pembayaran"
              value={methodFilter}
              onChange={(event) => setMethodFilter(event.target.value as MethodFilter)}
              className="h-8 cursor-pointer rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground"
            >
              <option value="all">Semua metode</option>
              <option value="cash">Tunai</option>
              <option value="qris">QRIS</option>
            </select>
          </div>
        </div>

        {loading && rows.length === 0 ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            Belum ada riwayat pembayaran sesuai filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">Referensi</th>
                  <th className="px-4 py-2.5">Order</th>
                  <th className="px-4 py-2.5">Metode</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Nominal</th>
                  <th className="px-4 py-2.5 text-right">Waktu</th>
                  <th className="px-5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((item) => {
                  const statusMeta = PAYMENT_STATUS_META[item.status] ?? {
                    label: item.status,
                    variant: 'neutral' as StatusBadgeVariant,
                  }

                  return (
                    <tr key={item.id} className="hover:bg-secondary/35">
                      <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                        <span className="block max-w-[180px] truncate" title={item.reference}>
                          {item.reference}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium tabular-nums text-foreground">
                          {item.order.order_number}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {item.order.order_type === 'dine_in' ? 'Dine-in' : 'Takeaway'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-foreground">
                        {item.method.name}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge variant={statusMeta.variant} label={statusMeta.label} />
                          {item.integrity === 'CONFLICT' ? (
                            <StatusBadge variant="error" label="Konflik" />
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                        {formatRupiah(item.amount)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums text-ink-muted">
                        {formatShortDateTime(item.paid_at ?? item.created_at)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {item.status === 'success' && item.integrity === 'CONSISTENT' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenReceipt(item.id)}
                            className="h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-secondary"
                          >
                            Struk
                          </Button>
                        ) : item.status === 'pending' && item.method.type === 'qris' ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={reconcilingId === item.id}
                            onClick={() => void handleReconcile(item)}
                            className="h-7 cursor-pointer rounded bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                          >
                            {reconcilingId === item.id ? 'Memeriksa...' : 'Rekonsiliasi'}
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
