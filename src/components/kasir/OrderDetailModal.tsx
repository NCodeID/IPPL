import { useEffect, useState } from 'react'
import X from 'lucide-react/icons/x'
import { Skeleton } from '@/components/Skeleton'
import { Button } from '@/components/ui/button'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { formatRupiah } from '@/lib/format'
import { extractApiErrorMessage, fetchOrderDetail, type OrderDetail } from '@/lib/kasirApi'

interface OrderDetailModalProps {
  orderId: number | null
  onClose: () => void
}

const closeIcon = <X className="size-4" aria-hidden="true" />

export function OrderDetailModal({ orderId, onClose }: OrderDetailModalProps) {
  const [detail, setDetail] = useState<OrderDetail | null>(null)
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

    fetchOrderDetail(orderId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setDetail(data)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat detail pesanan.'))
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
      aria-labelledby="order-detail-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 id="order-detail-modal-title" className="text-base font-semibold text-foreground">
              {detail ? detail.order_number : 'Detail Pesanan'}
            </h2>
            {detail ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {detail.customer_name} • {detail.order_type === 'dine in' ? 'Dine-in' : 'Takeaway'} •{' '}
                {detail.total_menu} menu ({detail.total_item} item)
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail pesanan"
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
              {detail.note && detail.note !== 'Tidak ada' ? (
                <div className="rounded-lg border border-border bg-secondary/45 px-3.5 py-2.5 text-xs text-foreground">
                  <span className="font-semibold text-muted-foreground">Catatan: </span>
                  {detail.note}
                </div>
              ) : null}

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
                      <tr key={`${item.menu_name ?? 'item'}-${idx}`}>
                        <td className="px-3.5 py-2.5">
                          <p className="font-medium text-foreground">
                            {item.menu_name ?? 'Menu tidak tersedia'}
                          </p>
                          <p className="text-xs tabular-nums text-muted-foreground">
                            {formatRupiah(item.unit_price)}
                          </p>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-foreground">
                          {item.quantity}x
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
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">
                    Biaya Layanan ({detail.bill.service_rate}%)
                  </dt>
                  <dd className="font-medium tabular-nums text-foreground">
                    {formatRupiah(detail.bill.service_charge)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Pajak PB1 ({detail.bill.tax_rate}%)</dt>
                  <dd className="font-medium tabular-nums text-foreground">
                    {formatRupiah(detail.bill.tax)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                  <dt className="text-foreground">Total Tagihan</dt>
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
