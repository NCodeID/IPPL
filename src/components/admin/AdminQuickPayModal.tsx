import { useEffect, useMemo, useState } from 'react'
import ExternalLink from 'lucide-react/icons/external-link'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import X from 'lucide-react/icons/x'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { CheckoutOrderItem } from '@/lib/dashboardApi'
import { formatRupiah } from '@/lib/format'
import {
  extractApiErrorMessage,
  fetchOrderPaymentStatus,
  initiateOrderQris,
  payOrderCash,
  reconcileOrderQris,
  type QrisPaymentResult,
} from '@/lib/kasirApi'

interface AdminQuickPayModalProps {
  order: CheckoutOrderItem | null
  onClose: () => void
  onPaid: (info: { message: string; paymentId: number }) => void
}

const CASH_PRESETS = [50_000, 100_000, 200_000]
const closeIcon = <X className="size-4" aria-hidden="true" />
const externalLinkIcon = <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />

export function AdminQuickPayModal({ order, onClose, onPaid }: AdminQuickPayModalProps) {
  const [method, setMethod] = useState<'cash' | 'qris'>('cash')
  const [tenderInput, setTenderInput] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [reconciling, setReconciling] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [qrisSession, setQrisSession] = useState<QrisPaymentResult | null>(null)

  useEffect(() => {
    if (!order) {
      setErrorMessage(null)
      setQrisSession(null)
      setTenderInput('')
      return
    }
    setMethod(order.payment_in_progress ? 'qris' : 'cash')
    setTenderInput(String(order.bill_preview.total))
    setErrorMessage(null)
    setQrisSession(null)
  }, [order])

  useEffect(() => {
    if (!order) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting && !reconciling) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [order, submitting, reconciling, onClose])

  useEffect(() => {
    if (!order || !qrisSession || qrisSession.payment.status !== 'pending') return
    const controller = new AbortController()
    const orderId = qrisSession.order.id
    const paymentId = qrisSession.payment.id

    const timer = window.setInterval(() => {
      if (document.hidden) return
      fetchOrderPaymentStatus(orderId, paymentId, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return
          if (result.payment.status === 'success') {
            onPaid({
              message: `Pembayaran QRIS ${order.order_number} terkonfirmasi Lunas.`,
              paymentId: result.payment.id,
            })
            onClose()
          } else if (result.payment.status === 'expired') {
            setQrisSession(result)
            setErrorMessage('Sesi QRIS telah kedaluwarsa. Mulai pembayaran QRIS baru.')
          }
        })
        .catch(() => {})
    }, 5_000)

    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [order, qrisSession, onPaid, onClose])

  const parsedTender = useMemo(() => {
    const digits = tenderInput.replace(/\D/g, '')
    return digits ? Number.parseInt(digits, 10) : 0
  }, [tenderInput])

  if (!order) return null

  const billTotal = order.bill_preview.total
  const changeAmount = parsedTender - billTotal

  const handlePayCash = async () => {
    if (submitting) return
    if (parsedTender < billTotal) {
      setErrorMessage('Nominal uang diterima kurang dari total tagihan.')
      return
    }
    setSubmitting(true)
    setErrorMessage(null)
    try {
      const result = await payOrderCash(order.id, parsedTender)
      onPaid({
        message: `Pembayaran tunai ${order.order_number} berhasil (Kembalian ${formatRupiah(result.payment.change_amount)}).`,
        paymentId: result.payment.id,
      })
      onClose()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal memproses pembayaran tunai.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleInitiateQris = async () => {
    if (submitting) return
    setSubmitting(true)
    setErrorMessage(null)
    try {
      const result = await initiateOrderQris(order.id)
      setQrisSession(result)
      if (result.payment.status === 'success') {
        onPaid({
          message: `Pembayaran QRIS ${order.order_number} terkonfirmasi Lunas.`,
          paymentId: result.payment.id,
        })
        onClose()
      }
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal memulai pembayaran QRIS.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleReconcileQris = async () => {
    if (!qrisSession || reconciling) return
    setReconciling(true)
    setErrorMessage(null)
    try {
      const result = await reconcileOrderQris(qrisSession.order.id, qrisSession.payment.id)
      setQrisSession(result)
      if (result.payment.status === 'success') {
        onPaid({
          message: `Pembayaran QRIS ${order.order_number} terkonfirmasi Lunas.`,
          paymentId: result.payment.id,
        })
        onClose()
      } else if (result.payment.status === 'expired') {
        setErrorMessage('Sesi QRIS telah kedaluwarsa. Mulai pembayaran QRIS baru.')
      } else {
        setErrorMessage('Pembayaran QRIS masih berstatus pending di penyedia.')
      }
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal memeriksa status QRIS.'))
    } finally {
      setReconciling(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-quick-pay-title"
      onClick={() => {
        if (!submitting && !reconciling) onClose()
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-primary px-5 py-4 text-primary-foreground">
          <div>
            <p className="text-xs font-medium text-[#D5E6DC]">
              Proses pembayaran • {order.order_number}
            </p>
            <h2
              id="admin-quick-pay-title"
              className="mt-0.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-white"
            >
              {formatRupiah(billTotal)}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting || reconciling}
            onClick={onClose}
            aria-label="Tutup modal pembayaran"
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-primary-foreground/80 transition-colors hover:bg-brand-hover hover:text-white disabled:opacity-50"
          >
            {closeIcon}
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <dl className="space-y-1.5 border-b border-border pb-3 text-xs">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="font-medium tabular-nums text-foreground">
                {formatRupiah(order.bill_preview.subtotal)}
              </dd>
            </div>
            {order.bill_preview.discount > 0 ? (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Diskon</dt>
                <dd className="font-medium tabular-nums text-status-success">
                  -{formatRupiah(order.bill_preview.discount)}
                </dd>
              </div>
            ) : null}
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                Biaya Layanan ({order.bill_preview.service_rate ?? 5}%)
              </dt>
              <dd className="font-medium tabular-nums text-foreground">
                {formatRupiah(order.bill_preview.service_charge)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                Pajak PB1 ({order.bill_preview.tax_rate ?? 10}%)
              </dt>
              <dd className="font-medium tabular-nums text-foreground">
                {formatRupiah(order.bill_preview.tax)}
              </dd>
            </div>
          </dl>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={order.payment_in_progress}
              onClick={() => {
                setMethod('cash')
                setErrorMessage(null)
              }}
              aria-pressed={method === 'cash'}
              className={
                method === 'cash'
                  ? 'cursor-pointer rounded-md border border-primary bg-secondary py-2 text-xs font-semibold text-primary disabled:opacity-50'
                  : 'cursor-pointer rounded-md border border-border bg-card py-2 text-xs font-medium text-muted-foreground hover:bg-secondary/50 disabled:opacity-50'
              }
            >
              Tunai (Rupiah)
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod('qris')
                setErrorMessage(null)
              }}
              aria-pressed={method === 'qris'}
              className={
                method === 'qris'
                  ? 'cursor-pointer rounded-md border border-primary bg-secondary py-2 text-xs font-semibold text-primary'
                  : 'cursor-pointer rounded-md border border-border bg-card py-2 text-xs font-medium text-muted-foreground hover:bg-secondary/50'
              }
            >
              QRIS
            </button>
          </div>

          {method === 'cash' ? (
            <div className="space-y-3 rounded-lg border border-border bg-secondary/25 p-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="admin-pay-tender" className="text-xs font-medium">
                  Uang diterima (Rp)
                </Label>
                <Input
                  id="admin-pay-tender"
                  type="text"
                  inputMode="numeric"
                  value={tenderInput}
                  onChange={(event) => {
                    setTenderInput(event.target.value.replace(/\D/g, ''))
                    setErrorMessage(null)
                  }}
                  className="h-9 bg-card font-semibold tabular-nums"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setTenderInput(String(billTotal))}
                  className="cursor-pointer rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-secondary"
                >
                  Uang Pas
                </button>
                {CASH_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTenderInput(String(preset))}
                    className="cursor-pointer rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-medium tabular-nums text-foreground hover:bg-secondary"
                  >
                    {formatRupiah(preset)}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                <span className="text-muted-foreground">Kembalian</span>
                <span
                  className={
                    changeAmount >= 0
                      ? 'text-sm font-semibold tabular-nums text-status-success'
                      : 'text-sm font-semibold tabular-nums text-destructive'
                  }
                >
                  {changeAmount >= 0
                    ? formatRupiah(changeAmount)
                    : `Kurang ${formatRupiah(Math.abs(changeAmount))}`}
                </span>
              </div>
            </div>
          ) : qrisSession ? (
            <div className="space-y-3 rounded-lg border border-border bg-secondary/25 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">Sesi QRIS</span>
                <StatusBadge
                  variant={qrisSession.payment.status === 'expired' ? 'error' : 'warning'}
                  label={qrisSession.payment.status === 'expired' ? 'Kedaluwarsa' : 'Menunggu Bayar'}
                />
              </div>
              <p className="truncate tabular-nums text-muted-foreground">
                Ref: {qrisSession.payment.reference}
              </p>
              <div className="flex flex-wrap gap-2">
                {qrisSession.checkout?.redirect_url ? (
                  <a
                    href={qrisSession.checkout.redirect_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md border border-primary bg-card px-3 text-xs font-medium text-primary hover:bg-secondary"
                  >
                    <span>Buka QRIS</span>
                    {externalLinkIcon}
                  </a>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={reconciling}
                  onClick={() => void handleReconcileQris()}
                  className="h-8 flex-1 cursor-pointer gap-1.5 rounded-md border-border bg-card text-xs font-medium text-foreground hover:bg-secondary"
                >
                  <span className={reconciling ? 'inline-flex animate-spin' : 'inline-flex'}>
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                  </span>
                  <span>Cek Status</span>
                </Button>
              </div>
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-status-error-bg px-3 py-2 text-xs text-destructive"
            >
              {errorMessage}
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            disabled={submitting || reconciling}
            onClick={onClose}
            className="h-9 cursor-pointer rounded-md border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-secondary"
          >
            Batal
          </Button>
          {method === 'cash' ? (
            <Button
              type="button"
              disabled={submitting || parsedTender < billTotal || !order.can_initiate_payment}
              onClick={() => void handlePayCash()}
              className="h-9 cursor-pointer rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
            >
              {submitting ? 'Memproses...' : 'Selesaikan Tunai'}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={submitting}
              onClick={() => void handleInitiateQris()}
              className="h-9 cursor-pointer rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
            >
              {submitting
                ? 'Menghubungkan...'
                : order.payment_in_progress
                  ? 'Lanjutkan QRIS'
                  : 'Buat QRIS'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
