import { useCallback, useEffect, useMemo, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge, type StatusBadgeVariant } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { Button } from '@/components/ui/button'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import {
  fetchCashierCheckout,
  fetchOrderMonitor,
  fetchPaymentHistory,
  fetchTables,
  isRequestCanceled,
  type CashierCheckoutResponse,
  type OrderMonitorRow,
  type PaymentHistoryRow,
  type TableItem,
} from '@/lib/dashboardApi'
import { formatRupiah, formatShortDateTime, formatShortTime } from '@/lib/format'

const KASIR_TABS: readonly WorkspaceTabItem[] = [
  { id: 'checkout', label: 'Checkout & Pembayaran' },
  { id: 'tables', label: 'Meja & Hold' },
  { id: 'orders', label: 'Monitor & Antar' },
  { id: 'history', label: 'Riwayat & Struk' },
]

const TABLE_STATUS_META: Record<
  TableItem['status'],
  { label: string; variant: StatusBadgeVariant }
> = {
  available: { label: 'Tersedia', variant: 'success' },
  processing: { label: 'Diproses', variant: 'warning' },
  occupied: { label: 'Terisi', variant: 'brand' },
}

const ORDER_STATUS_META: Record<string, { label: string; variant: StatusBadgeVariant }> = {
  pending: { label: 'Menunggu', variant: 'neutral' },
  cooking: { label: 'Dimasak', variant: 'warning' },
  ready: { label: 'Siap antar', variant: 'brand' },
  served: { label: 'Siap bayar', variant: 'success' },
  completed: { label: 'Selesai', variant: 'success' },
  cancelled: { label: 'Dibatalkan', variant: 'error' },
}

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />

export default function KasirDashboard() {
  const [activeTab, setActiveTab] = useUrlTab(KASIR_TABS)
  const [refreshTick, setRefreshTick] = useState(0)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [checkout, setCheckout] = useState<CashierCheckoutResponse | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null)
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'qris'>('cash')

  const [tables, setTables] = useState<TableItem[]>([])
  const [ordersMonitor, setOrdersMonitor] = useState<OrderMonitorRow[]>([])
  const [paymentHistory, setPaymentHistory] = useState<PaymentHistoryRow[]>([])

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    const loadTab = async () => {
      if (activeTab === 'checkout') {
        const res = await fetchCashierCheckout({ view: 'all_unpaid', per_page: 25 }, controller.signal)
        if (controller.signal.aborted) return
        setCheckout(res)
        setSelectedOrderId((prev) =>
          prev && res.data.some((o) => o.id === prev) ? prev : (res.data[0]?.id ?? null),
        )
      } else if (activeTab === 'tables') {
        const res = await fetchTables({ per_page: 50 }, controller.signal)
        if (!controller.signal.aborted) setTables(res.data)
      } else if (activeTab === 'orders') {
        const res = await fetchOrderMonitor({ per_page: 30 }, controller.signal)
        if (!controller.signal.aborted) setOrdersMonitor(res.data)
      } else if (activeTab === 'history') {
        const res = await fetchPaymentHistory({ per_page: 20 }, controller.signal)
        if (!controller.signal.aborted) setPaymentHistory(res.data)
      }
    }

    loadTab()
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage('Gagal memuat data kasir dari server.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [activeTab, refreshTick])

  const selectedOrder = useMemo(
    () => checkout?.data.find((o) => o.id === selectedOrderId) ?? null,
    [checkout, selectedOrderId],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Terminal kasir"
        subtitle="Proses checkout pesanan, terima pembayaran Tunai atau QRIS, dan pantau status meja."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={triggerRefresh}
            className="h-8 cursor-pointer gap-1.5 rounded-lg border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <span className={loading ? 'inline-flex animate-spin' : 'inline-flex'}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
            </span>
            <span>Muat ulang</span>
          </Button>
        }
      />

      <WorkspaceTabs
        tabs={KASIR_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Workspace kasir"
      />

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
            onClick={triggerRefresh}
            className="h-7 cursor-pointer rounded-md border-destructive/30 bg-card px-2.5 text-xs font-medium text-destructive"
          >
            Coba lagi
          </Button>
        </div>
      ) : null}

      {activeTab === 'checkout' ? (
        <div
          role="tabpanel"
          id="tabpanel-checkout"
          aria-labelledby="tab-checkout"
          className="grid gap-6 lg:grid-cols-12"
        >
          <section className="flex min-h-[380px] flex-col overflow-hidden rounded-lg border border-border bg-card lg:col-span-7">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Pesanan siap bayar</h2>
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                {checkout?.summary.all_unpaid.count ?? 0} pesanan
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
                  Belum ada pesanan menunggu pembayaran
                </p>
                <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                  Pesanan dine-in atau takeaway yang belum lunas akan muncul di daftar ini.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {checkout.data.map((order) => {
                  const isSelected = order.id === selectedOrderId
                  const statusMeta = ORDER_STATUS_META[order.status] ?? {
                    label: order.status,
                    variant: 'neutral' as StatusBadgeVariant,
                  }
                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => setSelectedOrderId(order.id)}
                      className={
                        isSelected
                          ? 'flex w-full cursor-pointer items-center justify-between gap-4 bg-secondary/75 px-5 py-3.5 text-left transition-colors'
                          : 'flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-secondary/40'
                      }
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold tabular-nums text-foreground">
                            {order.order_number}
                          </span>
                          <StatusBadge variant={statusMeta.variant} label={statusMeta.label} />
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
                  <span className="text-xs font-medium tabular-nums text-brand-mint">
                    {selectedOrder.order_number}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-3xl font-semibold tabular-nums tracking-[-0.02em] text-white">
                {formatRupiah(selectedOrder?.bill_preview.total ?? 0)}
              </p>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-6 p-5">
              <div className="space-y-4">
                {selectedOrder ? (
                  <dl className="space-y-2 border-b border-border pb-4 text-sm">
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
                      <dt className="text-muted-foreground">Pajak PB1</dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {formatRupiah(selectedOrder.bill_preview.tax)}
                      </dd>
                    </div>
                  </dl>
                ) : null}

                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Metode pembayaran</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('cash')}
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
                      onClick={() => setPaymentMethod('qris')}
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
              </div>

              <Button
                type="button"
                disabled={!selectedOrder || !selectedOrder.can_initiate_payment}
                className="h-11 w-full cursor-pointer rounded-md bg-primary text-sm font-semibold text-primary-foreground hover:bg-brand-hover"
              >
                {selectedOrder && !selectedOrder.can_initiate_payment
                  ? 'Menunggu pesanan disajikan'
                  : 'Selesaikan pembayaran'}
              </Button>
            </div>
          </section>
        </div>
      ) : null}

      {activeTab === 'tables' ? (
        <section
          role="tabpanel"
          id="tabpanel-tables"
          aria-labelledby="tab-tables"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {loading && tables.length === 0 ? (
            <>
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </>
          ) : tables.length === 0 ? (
            <div className="col-span-full rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              Belum ada meja aktif terdaftar.
            </div>
          ) : (
            tables.map((table) => {
              const meta = TABLE_STATUS_META[table.status]
              return (
                <div
                  key={table.id}
                  className="flex items-center justify-between rounded-lg border border-border bg-card p-5"
                >
                  <div>
                    <p className="text-base font-semibold tabular-nums text-foreground">
                      Meja {table.number}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Kapasitas {table.capacity} orang
                      {table.order ? ` • ${table.order.order_number}` : ''}
                    </p>
                  </div>
                  <StatusBadge variant={meta.variant} label={meta.label} />
                </div>
              )
            })
          )}
        </section>
      ) : null}

      {activeTab === 'orders' ? (
        <section
          role="tabpanel"
          id="tabpanel-orders"
          aria-labelledby="tab-orders"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Monitor pesanan</h2>
          </div>
          {loading && ordersMonitor.length === 0 ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : ordersMonitor.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              Belum ada pesanan aktif untuk dipantau.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5">No. Order</th>
                    <th className="px-4 py-2.5">Meja / Tipe</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-5 py-2.5 text-right">Waktu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {ordersMonitor.map((order) => {
                    const meta = ORDER_STATUS_META[order.status] ?? {
                      label: order.status,
                      variant: 'neutral' as StatusBadgeVariant,
                    }
                    return (
                      <tr key={order.id} className="hover:bg-secondary/35">
                        <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                          {order.order_number}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {order.table ? `Meja ${order.table.number}` : 'Takeaway'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge variant={meta.variant} label={meta.label} />
                        </td>
                        <td className="px-5 py-3 text-right text-xs tabular-nums text-ink-muted">
                          {formatShortTime(order.created_at)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {activeTab === 'history' ? (
        <section
          role="tabpanel"
          id="tabpanel-history"
          aria-labelledby="tab-history"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Riwayat pembayaran</h2>
          </div>
          {loading && paymentHistory.length === 0 ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : paymentHistory.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              Belum ada riwayat pembayaran tercatat.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5">Referensi</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Nominal</th>
                    <th className="px-5 py-2.5 text-right">Waktu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paymentHistory.map((item) => (
                    <tr key={item.id} className="hover:bg-secondary/35">
                      <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                        {item.payment_reference}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          variant={item.status === 'success' ? 'success' : 'warning'}
                          label={item.status === 'success' ? 'Lunas' : item.status}
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                        {formatRupiah(item.amount)}
                      </td>
                      <td className="px-5 py-3 text-right text-xs tabular-nums text-ink-muted">
                        {formatShortDateTime(item.paid_at ?? item.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </div>
  )
}
