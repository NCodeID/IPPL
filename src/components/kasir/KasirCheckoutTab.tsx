import { useCallback, useEffect, useMemo, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import CheckCircle2 from 'lucide-react/icons/check-circle-2'
import ExternalLink from 'lucide-react/icons/external-link'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  fetchCashierCheckout,
  isRequestCanceled,
  type CashierCheckoutResponse,
  type CheckoutOrderItem,
} from '@/lib/dashboardApi'
import { formatRupiah, formatShortTime } from '@/lib/format'
import { getOrderStatusMeta } from '@/lib/orderStatus'
import { safeExternalUrl } from '@/lib/url'
import {
  extractApiErrorMessage,
  fetchOrderDetail,
  fetchOrderPaymentStatus,
  initiateOrderQris,
  payOrderCash,
  reconcileOrderQris,
  type CashPaymentResult,
  type OrderDetail,
  type QrisPaymentResult,
} from '@/lib/kasirApi'

interface KasirCheckoutTabProps {
  refreshTick: number
  initialSelectedOrderId: number | null
  onClearInitialOrder: () => void
  onOpenOrderDetail: (orderId: number) => void
  onOpenReceipt: (paymentId: number) => void
  onLoadingChange: (loading: boolean) => void
}

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const checkIcon = (
  <CheckCircle2 className="size-4 shrink-0 text-status-success" aria-hidden="true" />
)
const externalLinkIcon = <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />

const CASH_PRESETS = [50_000, 100_000, 200_000]

export function KasirCheckoutTab({
  refreshTick,
  initialSelectedOrderId,
  onClearInitialOrder,
  onOpenOrderDetail,
  onOpenReceipt,
  onLoadingChange,
}: KasirCheckoutTabProps) {
  const [view, setView] = useState<'served' | 'all_unpaid'>('served')
  const [localReload, setLocalReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [checkout, setCheckout] = useState<CashierCheckoutResponse | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null)
  const [orderDetail, setOrderDetail] = useState<OrderDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'qris'>('cash')
  const [tenderInput, setTenderInput] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const [paid, setPaid] = useState<CashPaymentResult | QrisPaymentResult | null>(null)
  const [qrisSession, setQrisSession] = useState<QrisPaymentResult | null>(null)
  const [reconciling, setReconciling] = useState(false)

  const reloadCheckout = useCallback(() => {
    setLocalReload((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    onLoadingChange(true)
    setErrorMessage(null)

    fetchCashierCheckout({ view, per_page: 25 }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setCheckout(res)

        if (initialSelectedOrderId !== null) {
          if (res.data.some((o) => o.id === initialSelectedOrderId)) {
            setSelectedOrderId(initialSelectedOrderId)
            onClearInitialOrder()
            return
          }
          if (view === 'served') {
            setView('all_unpaid')
            return
          }
          onClearInitialOrder()
        }

        setSelectedOrderId((prev) =>
          prev && res.data.some((o) => o.id === prev) ? prev : (res.data[0]?.id ?? null),
        )
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat daftar checkout kasir.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
          onLoadingChange(false)
        }
      })

    return () => controller.abort()
  }, [view, refreshTick, localReload, initialSelectedOrderId, onClearInitialOrder, onLoadingChange])

  const selectedOrder: CheckoutOrderItem | null = useMemo(
    () => checkout?.data.find((o) => o.id === selectedOrderId) ?? null,
    [checkout, selectedOrderId],
  )

  const selectedId = selectedOrder?.id
  const selectedTotal = selectedOrder?.bill_preview.total

  useEffect(() => {
    setActionError(null)
    setQrisSession(null)

    if (selectedId === undefined) {
      setOrderDetail(null)
      setTenderInput('')
      return
    }

    setTenderInput(String(selectedTotal))

    const controller = new AbortController()
    setDetailLoading(true)
    fetchOrderDetail(selectedId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) setOrderDetail(detail)
      })
      .catch(() => {
        if (!controller.signal.aborted) setOrderDetail(null)
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false)
      })

    return () => controller.abort()
  }, [selectedId, selectedTotal])

  useEffect(() => {
    if (!qrisSession || qrisSession.payment.status !== 'pending') return
    const controller = new AbortController()
    const orderId = qrisSession.order.id
    const paymentId = qrisSession.payment.id

    const timer = window.setInterval(() => {
      if (document.hidden) return
      fetchOrderPaymentStatus(orderId, paymentId, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return
          if (result.payment.status === 'success') {
            setPaid(result)
            reloadCheckout()
          } else if (result.payment.status === 'expired') {
            setQrisSession(result)
            setActionError('Sesi QRIS telah kedaluwarsa. Mulai pembayaran QRIS baru.')
            reloadCheckout()
          }
        })
        .catch(() => {})
    }, 5_000)

    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [qrisSession, reloadCheckout])

  const parsedTender = useMemo(() => {
    const digits = tenderInput.replace(/\D/g, '')
    return digits ? Number.parseInt(digits, 10) : 0
  }, [tenderInput])

  const billTotal = selectedOrder?.bill_preview.total ?? 0
  const changeAmount = parsedTender - billTotal

  const handleSelectOrder = (orderId: number) => {
    setPaid(null)
    setSelectedOrderId(orderId)
  }

  const handlePayCash = async () => {
    if (!selectedOrder || submitting) return
    if (parsedTender < selectedOrder.bill_preview.total) {
      setActionError('Nominal uang diterima kurang dari total tagihan.')
      return
    }

    setSubmitting(true)
    setActionError(null)
    try {
      const result = await payOrderCash(selectedOrder.id, parsedTender)
      setPaid(result)
      setQrisSession(null)
      reloadCheckout()
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Gagal memproses pembayaran tunai.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleInitiateQris = async () => {
    if (!selectedOrder || submitting) return
    setSubmitting(true)
    setActionError(null)
    try {
      const result = await initiateOrderQris(selectedOrder.id)
      setQrisSession(result)
      if (result.payment.status === 'success') {
        setPaid(result)
        reloadCheckout()
      }
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Gagal memulai pembayaran QRIS.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleReconcileQris = async () => {
    if (!qrisSession || reconciling) return
    setReconciling(true)
    setActionError(null)
    try {
      const result = await reconcileOrderQris(qrisSession.order.id, qrisSession.payment.id)
      setQrisSession(result)
      if (result.payment.status === 'success') {
        setPaid(result)
        reloadCheckout()
      } else if (result.payment.status === 'expired') {
        setActionError('Sesi QRIS telah kedaluwarsa. Mulai pembayaran QRIS baru.')
        reloadCheckout()
      } else {
        setActionError('Pembayaran QRIS masih berstatus pending di penyedia.')
      }
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Gagal memeriksa status QRIS.'))
    } finally {
      setReconciling(false)
    }
  }

  const canPayQris = Boolean(
    selectedOrder && (selectedOrder.can_initiate_payment || selectedOrder.payment_in_progress),
  )
  const qrisRedirectUrl = qrisSession ? safeExternalUrl(qrisSession.checkout?.redirect_url) : null

  return (
    <div
      role="tabpanel"
      id="tabpanel-checkout"
      aria-labelledby="tab-checkout"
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
            onClick={reloadCheckout}
            className="h-7 cursor-pointer rounded-md border-destructive/30 bg-card px-2.5 text-xs font-medium text-destructive"
          >
            Coba lagi
          </Button>
        </div>
      ) : null}

      {paid ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-status-success/30 bg-status-success-bg px-5 py-4">
          <div className="flex items-start gap-3">
            {checkIcon}
            <div>
              <p className="text-sm font-semibold text-foreground">
                Pembayaran {paid.payment.method === 'cash' ? 'Tunai' : 'QRIS'} Berhasil —{' '}
                {paid.order.order_number}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                Ref: {paid.payment.reference} • Total {formatRupiah(paid.payment.amount)}
                {'tendered_amount' in paid.payment ? (
                  <>
                    {' '}
                    • Diterima {formatRupiah(paid.payment.tendered_amount)} • Kembalian{' '}
                    <strong className="text-status-success">
                      {formatRupiah(paid.payment.change_amount)}
                    </strong>
                  </>
                ) : null}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => onOpenReceipt(paid.payment.id)}
              className="h-8 cursor-pointer rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
            >
              Lihat &amp; Cetak Struk
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPaid(null)}
              className="h-8 cursor-pointer rounded-md border-border bg-card px-3 text-xs font-medium text-foreground"
            >
              Tutup
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="flex min-h-[420px] flex-col overflow-hidden rounded-lg border border-border bg-card lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Filter antrean checkout"
                className="inline-flex items-center rounded-lg border border-border bg-secondary/60 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setView('served')}
                  aria-pressed={view === 'served'}
                  className={
                    view === 'served'
                      ? 'cursor-pointer rounded-md bg-card px-3 py-1 text-xs font-semibold text-primary shadow-xs'
                      : 'cursor-pointer rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground'
                  }
                >
                  Siap bayar ({checkout?.summary.served.count ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setView('all_unpaid')}
                  aria-pressed={view === 'all_unpaid'}
                  className={
                    view === 'all_unpaid'
                      ? 'cursor-pointer rounded-md bg-card px-3 py-1 text-xs font-semibold text-primary shadow-xs'
                      : 'cursor-pointer rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground'
                  }
                >
                  Semua belum lunas ({checkout?.summary.all_unpaid.count ?? 0})
                </button>
              </div>
            </div>
            <span className="text-xs font-medium tabular-nums text-muted-foreground">
              Potensi:{' '}
              {formatRupiah(
                view === 'served'
                  ? (checkout?.summary.served.preview_total ?? 0)
                  : (checkout?.summary.all_unpaid.preview_total ?? 0),
              )}
            </span>
          </div>

          {loading && !checkout ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : !checkout || checkout.data.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <p className="text-sm font-medium text-foreground">
                {view === 'served'
                  ? 'Belum ada pesanan berstatus Siap Bayar'
                  : 'Belum ada pesanan menunggu pembayaran'}
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                {view === 'served'
                  ? 'Pesanan yang sudah disajikan akan otomatis muncul di sini, atau periksa tab Semua belum lunas.'
                  : 'Pesanan dine-in atau takeaway yang belum lunas akan muncul di daftar ini.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border overflow-y-auto">
              {checkout.data.map((order) => {
                const isSelected = order.id === selectedOrderId
                const statusMeta = getOrderStatusMeta(order.status)
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => handleSelectOrder(order.id)}
                    className={
                      isSelected
                        ? 'flex w-full cursor-pointer items-center justify-between gap-4 bg-secondary/75 px-5 py-3.5 text-left transition-colors'
                        : 'flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-secondary/40'
                    }
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold tabular-nums text-foreground">
                          {order.order_number}
                        </span>
                        <StatusBadge variant={statusMeta.variant} label={statusMeta.label} />
                        {order.payment_in_progress ? (
                          <StatusBadge variant="warning" label="QRIS Pending" />
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {order.table ? `Meja ${order.table.number}` : 'Takeaway'}
                        {order.customer_name ? ` — ${order.customer_name}` : ''}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums text-foreground">
                        {formatRupiah(order.bill_preview.total)}
                      </p>
                      <p className="text-[11px] tabular-nums text-ink-muted">
                        {formatShortTime(order.created_at)}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="flex flex-col overflow-hidden rounded-lg border border-border bg-card lg:col-span-5">
          <div className="bg-primary px-5 py-4 text-primary-foreground">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#D5E6DC]">Ringkasan tagihan</p>
              {selectedOrder ? (
                <button
                  type="button"
                  onClick={() => onOpenOrderDetail(selectedOrder.id)}
                  className="cursor-pointer text-xs font-medium tabular-nums text-brand-mint underline-offset-2 hover:underline"
                >
                  {selectedOrder.order_number}
                </button>
              ) : null}
            </div>
            <p className="mt-1 text-3xl font-semibold tabular-nums tracking-[-0.02em] text-white">
              {formatRupiah(billTotal)}
            </p>
          </div>

          <div className="flex flex-1 flex-col justify-between gap-5 p-5">
            <div className="space-y-4">
              {selectedOrder ? (
                <>
                  <div className="space-y-2 border-b border-border pb-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-muted-foreground">Daftar item</p>
                      <button
                        type="button"
                        onClick={() => onOpenOrderDetail(selectedOrder.id)}
                        className="cursor-pointer text-xs font-medium text-primary hover:underline"
                      >
                        Lihat detail
                      </button>
                    </div>
                    {detailLoading ? (
                      <Skeleton className="h-12 w-full" />
                    ) : orderDetail && orderDetail.items.length > 0 ? (
                      <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-1 text-xs">
                        {orderDetail.items.map((item, idx) => (
                          <li
                            key={`${item.menu_name ?? 'item'}-${idx}`}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="truncate text-foreground">
                              {item.quantity}× {item.menu_name ?? 'Menu'}
                            </span>
                            <span className="shrink-0 font-medium tabular-nums text-muted-foreground">
                              {formatRupiah(item.subtotal)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground">Item pesanan tidak tersedia.</p>
                    )}
                  </div>

                  <dl className="space-y-1.5 border-b border-border pb-3.5 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Subtotal</dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {formatRupiah(selectedOrder.bill_preview.subtotal)}
                      </dd>
                    </div>
                    {selectedOrder.bill_preview.discount > 0 ? (
                      <div className="flex justify-between">
                        <dt className="text-muted-foreground">Diskon</dt>
                        <dd className="font-medium tabular-nums text-status-success">
                          -{formatRupiah(selectedOrder.bill_preview.discount)}
                        </dd>
                      </div>
                    ) : null}
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">
                        Biaya Layanan ({selectedOrder.bill_preview.service_rate ?? 5}%)
                      </dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {formatRupiah(selectedOrder.bill_preview.service_charge)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">
                        Pajak PB1 ({selectedOrder.bill_preview.tax_rate ?? 10}%)
                      </dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {formatRupiah(selectedOrder.bill_preview.tax)}
                      </dd>
                    </div>
                  </dl>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Pilih pesanan di sebelah kiri untuk memproses pembayaran.
                </p>
              )}

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Metode pembayaran</p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('cash')
                      setActionError(null)
                    }}
                    aria-pressed={paymentMethod === 'cash'}
                    className={
                      paymentMethod === 'cash'
                        ? 'cursor-pointer rounded-md border border-primary bg-secondary px-3.5 py-2.5 text-center text-sm font-medium text-primary'
                        : 'cursor-pointer rounded-md border border-border bg-card px-3.5 py-2.5 text-center text-sm font-medium text-muted-foreground hover:bg-secondary/50'
                    }
                  >
                    Tunai (Rupiah)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('qris')
                      setActionError(null)
                    }}
                    aria-pressed={paymentMethod === 'qris'}
                    className={
                      paymentMethod === 'qris'
                        ? 'cursor-pointer rounded-md border border-primary bg-secondary px-3.5 py-2.5 text-center text-sm font-medium text-primary'
                        : 'cursor-pointer rounded-md border border-border bg-card px-3.5 py-2.5 text-center text-sm font-medium text-muted-foreground hover:bg-secondary/50'
                    }
                  >
                    QRIS
                  </button>
                </div>
              </div>

              {selectedOrder && paymentMethod === 'cash' ? (
                <div className="space-y-3 rounded-lg border border-border bg-secondary/25 p-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="kasir-tender-input" className="text-xs font-medium">
                      Uang diterima (Rp)
                    </Label>
                    <Input
                      id="kasir-tender-input"
                      type="text"
                      inputMode="numeric"
                      value={tenderInput}
                      onChange={(event) => {
                        setTenderInput(event.target.value.replace(/\D/g, ''))
                        setActionError(null)
                      }}
                      placeholder="Masukkan nominal tunai"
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
              ) : null}

              {selectedOrder && paymentMethod === 'qris' && qrisSession ? (
                <div className="space-y-3 rounded-lg border border-border bg-secondary/25 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">Sesi QRIS</span>
                    <StatusBadge
                      variant={
                        qrisSession.payment.status === 'success'
                          ? 'success'
                          : qrisSession.payment.status === 'expired'
                            ? 'error'
                            : 'warning'
                      }
                      label={
                        qrisSession.payment.status === 'success'
                          ? 'Lunas'
                          : qrisSession.payment.status === 'expired'
                            ? 'Kedaluwarsa'
                            : 'Menunggu Bayar'
                      }
                    />
                  </div>
                  <p className="truncate tabular-nums text-muted-foreground">
                    Ref: {qrisSession.payment.reference}
                  </p>

                  {qrisSession.payment.status === 'success' ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onOpenReceipt(qrisSession.payment.id)}
                      className="h-9 w-full cursor-pointer rounded-md bg-primary text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                    >
                      Lihat &amp; Cetak Struk
                    </Button>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {qrisRedirectUrl ? (
                        <a
                          href={qrisRedirectUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md border border-primary bg-card px-3 text-xs font-medium text-primary hover:bg-secondary"
                        >
                          <span>Buka Halaman QRIS</span>
                          {externalLinkIcon}
                        </a>
                      ) : null}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={reconciling}
                        onClick={handleReconcileQris}
                        className="h-8 flex-1 cursor-pointer gap-1.5 rounded-md border-border bg-card text-xs font-medium text-foreground hover:bg-secondary"
                      >
                        <span className={reconciling ? 'inline-flex animate-spin' : 'inline-flex'}>
                          <RefreshCw className="size-3.5" aria-hidden="true" />
                        </span>
                        <span>Cek &amp; Rekonsiliasi Status</span>
                      </Button>
                    </div>
                  )}
                </div>
              ) : null}

              {actionError ? (
                <div
                  role="alert"
                  className="rounded-md border border-destructive/30 bg-status-error-bg px-3 py-2 text-xs text-destructive"
                >
                  {actionError}
                </div>
              ) : null}
            </div>

            {paymentMethod === 'cash' ? (
              <Button
                type="button"
                disabled={
                  !selectedOrder ||
                  !selectedOrder.can_initiate_payment ||
                  submitting ||
                  parsedTender < billTotal
                }
                onClick={handlePayCash}
                className="h-11 w-full cursor-pointer rounded-md bg-primary text-sm font-semibold text-primary-foreground hover:bg-brand-hover"
              >
                {submitting
                  ? 'Memproses tunai...'
                  : selectedOrder && !selectedOrder.can_initiate_payment
                    ? selectedOrder.payment_in_progress
                      ? 'Pembayaran QRIS sedang berjalan'
                      : 'Menunggu pesanan disajikan'
                    : 'Selesaikan pembayaran tunai'}
              </Button>
            ) : (
              <Button
                type="button"
                disabled={!canPayQris || submitting}
                onClick={handleInitiateQris}
                className="h-11 w-full cursor-pointer rounded-md bg-primary text-sm font-semibold text-primary-foreground hover:bg-brand-hover"
              >
                {submitting
                  ? 'Menghubungkan QRIS...'
                  : selectedOrder && !canPayQris
                    ? 'Menunggu pesanan disajikan'
                    : selectedOrder?.payment_in_progress
                      ? 'Lanjutkan sesi QRIS'
                      : 'Buat kode pembayaran QRIS'}
              </Button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
