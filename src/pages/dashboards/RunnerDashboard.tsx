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
  fetchOrderMonitor,
  fetchTables,
  isRequestCanceled,
  type OrderMonitorRow,
  type TableItem,
} from '@/lib/dashboardApi'
import { formatShortTime } from '@/lib/format'
import { extractApiErrorMessage, serveOrder } from '@/lib/kasirApi'

const RUNNER_TABS: readonly WorkspaceTabItem[] = [
  { id: 'tables', label: 'Denah & Status Meja' },
  { id: 'orders', label: 'Monitor & Antar Pesanan' },
]

type TableFilter = 'all' | TableItem['status']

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
  ready: { label: 'Siap antar', variant: 'success' },
  served: { label: 'Disajikan', variant: 'brand' },
}

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />

export default function RunnerDashboard() {
  const [activeTab, setActiveTab] = useUrlTab(RUNNER_TABS)
  const [tableFilter, setTableFilter] = useState<TableFilter>('all')
  const [refreshTick, setRefreshTick] = useState(0)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [tables, setTables] = useState<TableItem[]>([])
  const [orders, setOrders] = useState<OrderMonitorRow[]>([])
  const [servingId, setServingId] = useState<number | null>(null)
  const [servedNotice, setServedNotice] = useState<string | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  const handleServe = useCallback(
    async (order: OrderMonitorRow) => {
      if (servingId !== null) return
      setServingId(order.id)
      setErrorMessage(null)
      setServedNotice(null)
      try {
        await serveOrder(order.id)
        setServedNotice(`Pesanan ${order.order_number} ditandai sudah disajikan.`)
        triggerRefresh()
      } catch (err) {
        setErrorMessage(extractApiErrorMessage(err, 'Gagal menandai pesanan disajikan.'))
      } finally {
        setServingId(null)
      }
    },
    [servingId, triggerRefresh],
  )

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    const load =
      activeTab === 'tables'
        ? fetchTables({ per_page: 50 }, controller.signal).then((res) => {
            if (!controller.signal.aborted) setTables(res.data)
          })
        : fetchOrderMonitor({ per_page: 30 }, controller.signal).then((res) => {
            if (!controller.signal.aborted) setOrders(res.data)
          })

    load
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage('Gagal memuat data operasional runner.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [activeTab, refreshTick])

  const filteredTables = useMemo(() => {
    if (tableFilter === 'all') return tables
    return tables.filter((table) => table.status === tableFilter)
  }, [tables, tableFilter])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operasional runner"
        subtitle="Kelola ketersediaan meja, catat pesanan pelanggan, dan antar hidangan siap saji."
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
        tabs={RUNNER_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Workspace runner"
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

      {activeTab === 'tables' ? (
        <section
          role="tabpanel"
          id="tabpanel-tables"
          aria-labelledby="tab-tables"
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Denah lantai restoran</h2>
            <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'available', label: 'Tersedia' },
                  { id: 'processing', label: 'Diproses' },
                  { id: 'occupied', label: 'Terisi' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTableFilter(item.id)}
                  className={
                    tableFilter === item.id
                      ? 'cursor-pointer rounded-sm bg-card px-2.5 py-1 font-medium text-foreground'
                      : 'cursor-pointer rounded-sm px-2.5 py-1 text-muted-foreground hover:text-foreground'
                  }
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {loading && tables.length === 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : filteredTables.length === 0 ? (
            <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              Tidak ada meja yang sesuai dengan filter status saat ini.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredTables.map((table) => {
                const meta = TABLE_STATUS_META[table.status]
                return (
                  <div
                    key={table.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-5"
                  >
                    <div className="min-w-0">
                      <p className="text-base font-semibold tabular-nums text-foreground">
                        Meja {table.number}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        Kapasitas {table.capacity} orang
                        {table.order ? ` • ${table.order.order_number}` : ''}
                      </p>
                    </div>
                    <StatusBadge variant={meta.variant} label={meta.label} />
                  </div>
                )
              })}
            </div>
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
            <h2 className="text-sm font-semibold text-foreground">Antrean pesanan aktif</h2>
          </div>
          {servedNotice ? (
            <div className="border-b border-border bg-status-success-bg px-5 py-2.5 text-xs font-medium text-status-success">
              {servedNotice}
            </div>
          ) : null}
          {loading && orders.length === 0 ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : orders.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              Belum ada pesanan aktif saat ini.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5">No. Order</th>
                    <th className="px-4 py-2.5">Meja / Tipe</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-5 py-2.5 text-right">Masuk</th>
                    <th className="px-5 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {orders.map((order) => {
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
                          {order.table_number != null ? `Meja ${order.table_number}` : 'Takeaway'}
                          {order.customer_name ? ` — ${order.customer_name}` : ''}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge variant={meta.variant} label={meta.label} />
                        </td>
                        <td className="px-5 py-3 text-right text-xs tabular-nums text-ink-muted">
                          {formatShortTime(order.created_at)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {order.status === 'ready' ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={servingId === order.id}
                              onClick={() => void handleServe(order)}
                              className="h-7 cursor-pointer rounded bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                            >
                              {servingId === order.id ? 'Menyajikan...' : 'Sajikan'}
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
        </section>
      ) : null}
    </div>
  )
}
