import { useEffect, useState } from 'react'
import X from 'lucide-react/icons/x'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { fetchSalesReportDetail, type SalesReportDetail } from '@/lib/adminApi'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { formatRupiah, formatShortDateTime } from '@/lib/format'
import { extractApiErrorMessage } from '@/lib/kasirApi'

interface SalesReportDetailModalProps {
  orderId: number | null
  onClose: () => void
}

const closeIcon = <X className="size-4" aria-hidden="true" />

export function SalesReportDetailModal({ orderId, onClose }: SalesReportDetailModalProps) {
  const [detail, setDetail] = useState<SalesReportDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (orderId === null) {
      setDetail(null)
      setErrorMessage(null)
      return
    }

    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    fetchSalesReportDetail(orderId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setDetail(data)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat detail transaksi.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [orderId])

  useEffect(() => {
    if (orderId === null) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [orderId, onClose])

  if (orderId === null) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sales-detail-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="sales-detail-modal-title"
                className="text-base font-semibold tabular-nums text-foreground"
              >
                {detail ? detail.order_number : 'Detail Transaksi'}
              </h2>
              {detail ? <StatusBadge variant="success" label={detail.status} /> : null}
            </div>
            {detail ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {detail.table_number != null ? `Meja ${detail.table_number}` : 'Takeaway'} •{' '}
                {detail.payment_method_name ?? 'Tunai'} • Kasir: {detail.cashier?.name ?? '—'}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail transaksi"
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            {closeIcon}
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : errorMessage ? (
            <div className="rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-sm text-destructive">
              {errorMessage}
            </div>
          ) : detail ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/35 px-3.5 py-2.5 text-xs">
                <span className="text-muted-foreground">
                  {detail.total_menu} menu ({detail.total_pcs} item)
                </span>
                <span className="tabular-nums text-foreground">
                  Selesai: {formatShortDateTime(detail.completed_at)}
                </span>
              </div>

              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3.5 py-2">Menu</th>
                      <th className="px-2 py-2 text-right">Qty</th>
                      <th className="px-3.5 py-2 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {detail.items.map((item, idx) => (
                      <tr key={`${item.product_name ?? 'item'}-${idx}`}>
                        <td className="px-3.5 py-2.5">
                          <p className="font-medium text-foreground">
                            {item.product_name ?? 'Menu'}
                          </p>
                          <p className="text-xs tabular-nums text-muted-foreground">
                            {formatRupiah(item.unit_price)}
                          </p>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-foreground">
                          {item.quantity}×
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-medium tabular-nums text-foreground">
                          {formatRupiah(item.subtotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <dl className="space-y-2 rounded-lg border border-border bg-secondary/25 p-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="font-medium tabular-nums text-foreground">
                    {formatRupiah(detail.bill.subtotal)}
                  </dd>
                </div>
                {detail.bill.discount > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Diskon</dt>
                    <dd className="font-medium tabular-nums text-status-success">
                      -{formatRupiah(detail.bill.discount)}
                    </dd>
                  </div>
                ) : null}
                {detail.bill.service_charge > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Biaya Layanan</dt>
                    <dd className="font-medium tabular-nums text-foreground">
                      {formatRupiah(detail.bill.service_charge)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Pajak PB1 ({detail.bill.tax_rate}%)</dt>
                  <dd className="font-medium tabular-nums text-foreground">
                    {formatRupiah(detail.bill.tax)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                  <dt className="text-foreground">Total Dibayar</dt>
                  <dd className="tabular-nums text-primary">{formatRupiah(detail.bill.total)}</dd>
                </div>
              </dl>
            </>
          ) : null}
        </div>

        <div className="flex justify-end border-t border-border px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-9 cursor-pointer rounded-md border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-secondary"
          >
            Tutup
          </Button>
        </div>
      </div>
    </div>
  )
}
