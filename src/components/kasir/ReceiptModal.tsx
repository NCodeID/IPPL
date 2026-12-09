import { useCallback, useEffect, useState } from 'react'
import Printer from 'lucide-react/icons/printer'
import X from 'lucide-react/icons/x'
import { Skeleton } from '@/components/Skeleton'
import { Button } from '@/components/ui/button'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { formatRupiah, formatShortDateTime } from '@/lib/format'
import { extractApiErrorMessage, fetchPaymentReceipt, type PaymentReceiptData } from '@/lib/kasirApi'

interface ReceiptModalProps {
  paymentId: number | null
  onClose: () => void
}

const closeIcon = <X className="size-4" aria-hidden="true" />
const printIcon = <Printer className="size-4" aria-hidden="true" />

export function ReceiptModal({ paymentId, onClose }: ReceiptModalProps) {
  const [receipt, setReceipt] = useState<PaymentReceiptData | null>(null)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (paymentId === null) {
      setReceipt(null)
      setErrorMessage(null)
      return
    }

    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    fetchPaymentReceipt(paymentId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setReceipt(data)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Struk pembayaran tidak dapat dimuat.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [paymentId])

  useEffect(() => {
    if (paymentId === null) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [paymentId, onClose])

  const handlePrint = useCallback(() => {
    document.body.classList.add('printing-receipt')
    const cleanup = () => {
      document.body.classList.remove('printing-receipt')
      window.removeEventListener('afterprint', cleanup)
    }
    window.addEventListener('afterprint', cleanup)
    try {
      window.print()
    } finally {
      window.setTimeout(cleanup, 500)
    }
  }, [])

  if (paymentId === null) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      onClick={onClose}
    >
      <div
        className="kasir-receipt-printable flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="no-print flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 id="receipt-modal-title" className="text-sm font-semibold text-foreground">
            Struk Pembayaran
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup struk"
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            {closeIcon}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : errorMessage ? (
            <div className="rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-sm text-destructive">
              {errorMessage}
            </div>
          ) : receipt ? (
            <div className="space-y-4 text-xs">
              <div className="border-b border-dashed border-border pb-3 text-center">
                <p className="text-base font-bold tracking-tight text-foreground">RestoNexa</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Struk Pembayaran Resmi
                </p>
              </div>

              <dl className="space-y-1.5 border-b border-dashed border-border pb-3">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">No. Order</dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    {receipt.order.order_number}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Referensi</dt>
                  <dd className="max-w-[220px] truncate font-medium tabular-nums text-foreground">
                    {receipt.payment.reference}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Waktu Lunas</dt>
                  <dd className="tabular-nums text-foreground">
                    {formatShortDateTime(receipt.payment.paid_at ?? receipt.order.completed_at)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Pelanggan</dt>
                  <dd className="text-foreground">
                    {receipt.order.customer_name} •{' '}
                    {receipt.order.table ? `Meja ${receipt.order.table.number}` : 'Takeaway'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Kasir</dt>
                  <dd className="text-foreground">{receipt.payment.cashier?.name ?? '-'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Metode</dt>
                  <dd className="font-medium text-foreground">{receipt.payment.method.name}</dd>
                </div>
              </dl>

              <div className="space-y-2 border-b border-dashed border-border pb-3">
                {receipt.items.map((item, idx) => (
                  <div
                    key={`${item.product_id}-${idx}`}
                    className="flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">
                        {item.product_name ?? `Produk #${item.product_id}`}
                      </p>
                      <p className="text-[11px] tabular-nums text-muted-foreground">
                        {item.quantity} × {formatRupiah(item.unit_price)}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums text-foreground">
                      {formatRupiah(item.subtotal)}
                    </span>
                  </div>
                ))}
              </div>

              <dl className="space-y-1.5">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="tabular-nums text-foreground">
                    {formatRupiah(receipt.totals.subtotal)}
                  </dd>
                </div>
                {receipt.totals.discount > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Diskon</dt>
                    <dd className="tabular-nums text-status-success">
                      -{formatRupiah(receipt.totals.discount)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Biaya Layanan (5%)</dt>
                  <dd className="tabular-nums text-foreground">
                    {formatRupiah(receipt.totals.service_charge)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Pajak PB1 (10%)</dt>
                  <dd className="tabular-nums text-foreground">
                    {formatRupiah(receipt.totals.tax)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
                  <dt className="text-foreground">Total Bayar</dt>
                  <dd className="tabular-nums text-primary">{formatRupiah(receipt.totals.total)}</dd>
                </div>

                {receipt.payment.method.type === 'cash' &&
                receipt.payment.tendered_amount !== null ? (
                  <div className="mt-2 space-y-1 border-t border-dashed border-border pt-2">
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Uang Diterima</dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {formatRupiah(receipt.payment.tendered_amount)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Kembalian</dt>
                      <dd className="font-semibold tabular-nums text-status-success">
                        {formatRupiah(receipt.payment.change_amount ?? 0)}
                      </dd>
                    </div>
                  </div>
                ) : null}

                {receipt.payment.method.type === 'qris' ? (
                  <p className="mt-2 border-t border-dashed border-border pt-2 text-[11px] text-muted-foreground">
                    Biaya penyedia QRIS: {receipt.fee.status === 'UNKNOWN' ? 'Belum tercatat' : receipt.fee.status}
                  </p>
                ) : null}
              </dl>
            </div>
          ) : null}
        </div>

        <div className="no-print flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-9 cursor-pointer rounded-md border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-secondary"
          >
            Tutup
          </Button>
          {receipt ? (
            <Button
              type="button"
              onClick={handlePrint}
              className="h-9 cursor-pointer gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
            >
              {printIcon}
              <span>Cetak Struk</span>
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
