import { useCallback, useEffect, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import CheckCircle2 from 'lucide-react/icons/check-circle-2'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { fetchOrderMonitor, isRequestCanceled, type OrderMonitorResponse } from '@/lib/dashboardApi'
import { formatShortTime } from '@/lib/format'
import { getOrderStatusMeta } from '@/lib/orderStatus'
import { extractApiErrorMessage, serveOrder } from '@/lib/kasirApi'
import { matchesSearch } from '@/lib/search'
import { Input } from '@/components/ui/input'

interface KasirOrdersTabProps {
  refreshTick: number
  onOpenOrderDetail: (orderId: number) => void
  onGoToCheckoutOrder: (orderId: number) => void
  onLoadingChange: (loading: boolean) => void
}

type MonitorFilter = 'all' | 'pending' | 'cooking' | 'ready' | 'served'

const MONITOR_FILTERS: { id: MonitorFilter; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'pending', label: 'Menunggu' },
  { id: 'cooking', label: 'Dimasak' },
  { id: 'ready', label: 'Siap antar' },
  { id: 'served', label: 'Siap bayar' },
]

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const checkIcon = (
  <CheckCircle2 className="size-4 shrink-0 text-status-success" aria-hidden="true" />
)

export function KasirOrdersTab({
  refreshTick,
  onOpenOrderDetail,
  onGoToCheckoutOrder,
  onLoadingChange,
}: KasirOrdersTabProps) {
  const [statusFilter, setStatusFilter] = useState<MonitorFilter>('all')
  const [search, setSearch] = useState('')
  const [localReload, setLocalReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [monitor, setMonitor] = useState<OrderMonitorResponse | null>(null)

  const [servingId, setServingId] = useState<number | null>(null)
  const [servedFeedback, setServedFeedback] = useState<{
    orderId: number
    orderNumber: string
  } | null>(null)

  const reload = useCallback(() => {
    setLocalReload((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    onLoadingChange(true)
    setErrorMessage(null)

    fetchOrderMonitor(
      { status: statusFilter === 'all' ? undefined : statusFilter, per_page: 30 },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) setMonitor(res)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat monitor pesanan.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
          onLoadingChange(false)
        }
      })

    return () => controller.abort()
  }, [statusFilter, refreshTick, localReload, onLoadingChange])

  const handleServeTakeaway = async (orderId: number, orderNumber: string) => {
    if (servingId !== null) return
    setServingId(orderId)
    setErrorMessage(null)
    try {
      await serveOrder(orderId)
      setServedFeedback({ orderId, orderNumber })
      reload()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal menyerahkan pesanan takeaway.'))
    } finally {
      setServingId(null)
    }
  }

  const orders = monitor?.data ?? []

  const visibleOrders = orders.filter((order) =>
    matchesSearch(
      search,
      order.order_number,
      order.customer_name,
      order.table_number === null ? 'takeaway' : `meja ${order.table_number}`,
    ),
  )

  return (
    <section
      role="tabpanel"
      id="tabpanel-orders"
      aria-labelledby="tab-orders"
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

      {servedFeedback ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-success/30 bg-status-success-bg px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            {checkIcon}
            <p className="text-sm font-medium text-foreground">
              Pesanan takeaway{' '}
              <strong className="tabular-nums">{servedFeedback.orderNumber}</strong> ditandai Siap
              Bayar.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => onGoToCheckoutOrder(servedFeedback.orderId)}
              className="h-8 cursor-pointer rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
            >
              Lanjut ke Checkout
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setServedFeedback(null)}
              className="h-8 cursor-pointer rounded-md border-border bg-card px-3 text-xs font-medium text-foreground"
            >
              Tutup
            </Button>
          </div>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            Monitor pesanan ({monitor?.counts.total ?? 0})
          </h2>

          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari no. order, pelanggan, atau meja..."
            aria-label="Cari pesanan"
            className="h-9 max-w-xs bg-card text-sm"
          />
          <div
            role="group"
            aria-label="Filter status pesanan"
            className="inline-flex flex-wrap items-center rounded-lg border border-border bg-secondary/60 p-0.5"
          >
            {MONITOR_FILTERS.map((filter) => {
              const active = filter.id === statusFilter
              const count =
                filter.id === 'all' ? monitor?.counts.total : monitor?.counts.by_status[filter.id]
              return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setStatusFilter(filter.id)}
                  aria-pressed={active}
                  className={
                    active
                      ? 'cursor-pointer rounded-md bg-card px-3 py-1 text-xs font-semibold text-primary shadow-xs'
                      : 'cursor-pointer rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground'
                  }
                >
                  {filter.label}
                  {typeof count === 'number' ? ` (${count})` : ''}
                </button>
              )
            })}
          </div>
        </div>

        {loading && orders.length === 0 ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : visibleOrders.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            Belum ada pesanan aktif sesuai filter saat ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">No. Order</th>
                  <th className="px-4 py-2.5">Meja / Tipe</th>
                  <th className="px-4 py-2.5">Pelanggan</th>
                  <th className="px-4 py-2.5">Item</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Waktu</th>
                  <th className="px-5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visibleOrders.map((order) => {
                  const meta = getOrderStatusMeta(order.status)
                  const isTakeawayReady = order.status === 'ready' && order.table_number === null
                  const isDineInReady = order.status === 'ready' && order.table_number !== null

                  return (
                    <tr key={order.id} className="hover:bg-secondary/35">
                      <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                        {order.order_number}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {order.table_number != null ? `Meja ${order.table_number}` : 'Takeaway'}
                      </td>
                      <td className="px-4 py-3 text-foreground">{order.customer_name}</td>
                      <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                        {order.items_count} item
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge variant={meta.variant} label={meta.label} />
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums text-ink-muted">
                        {formatShortTime(order.created_at)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenOrderDetail(order.id)}
                            className="h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-secondary"
                          >
                            Detail
                          </Button>
                          {isTakeawayReady ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={servingId === order.id}
                              onClick={() => void handleServeTakeaway(order.id, order.order_number)}
                              className="h-7 cursor-pointer rounded bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                            >
                              {servingId === order.id ? 'Menyerahkan...' : 'Serahkan'}
                            </Button>
                          ) : isDineInReady ? (
                            <span className="text-[11px] text-muted-foreground">
                              Diantar runner
                            </span>
                          ) : order.status === 'served' ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => onGoToCheckoutOrder(order.id)}
                              className="h-7 cursor-pointer rounded bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                            >
                              Checkout
                            </Button>
                          ) : null}
                        </div>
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
