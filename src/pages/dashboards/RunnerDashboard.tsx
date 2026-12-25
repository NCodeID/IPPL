import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import { KasirNewOrderTab } from '@/components/kasir/KasirNewOrderTab'
import { OrderDetailModal } from '@/components/kasir/OrderDetailModal'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge, type StatusBadgeVariant } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { Button } from '@/components/ui/button'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import { fetchTables, isRequestCanceled, type TableItem } from '@/lib/dashboardApi'
import {
  extractApiErrorMessage,
  fetchTableDetail,
  fetchTablesSummary,
  serveOrder,
  type TablesSummary,
} from '@/lib/kasirApi'
import { getOrderStatusMeta } from '@/lib/orderStatus'
import { matchesSearch } from '@/lib/search'
import { Input } from '@/components/ui/input'

type TableFilter = 'all' | TableItem['status']

const RUNNER_TABS: readonly WorkspaceTabItem[] = [
  { id: 'tables', label: 'Operasional Meja' },
  { id: 'new-order', label: 'Buat Pesanan' },
]

const TABLE_STATUS_META: Record<
  TableItem['status'],
  { label: string; variant: StatusBadgeVariant }
> = {
  available: { label: 'Tersedia', variant: 'success' },
  processing: { label: 'Diproses', variant: 'warning' },
  occupied: { label: 'Terisi', variant: 'brand' },
}

const TABLE_FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'available', label: 'Tersedia' },
  { id: 'processing', label: 'Diproses' },
  { id: 'occupied', label: 'Terisi' },
] as const

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />

export default function RunnerDashboard() {
  const [activeTab, setActiveTab] = useUrlTab(RUNNER_TABS)
  const [tableFilter, setTableFilter] = useState<TableFilter>('all')
  const [refreshTick, setRefreshTick] = useState(0)
  const [tableSearch, setTableSearch] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [servedNotice, setServedNotice] = useState<string | null>(null)
  const [summary, setSummary] = useState<TablesSummary | null>(null)
  const [tables, setTables] = useState<TableItem[]>([])
  const [servingId, setServingId] = useState<number | null>(null)
  const [refreshingTableId, setRefreshingTableId] = useState<number | null>(null)
  const [detailOrderId, setDetailOrderId] = useState<number | null>(null)
  const [preselectedTable, setPreselectedTable] = useState<TableItem | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  const handleClearPreselectedTable = useCallback(() => {
    setPreselectedTable(null)
  }, [])

  const handleStartOrderForTable = useCallback(
    (table: TableItem) => {
      setPreselectedTable(table)
      setActiveTab('new-order')
    },
    [setActiveTab],
  )

  useEffect(() => {
    if (activeTab !== 'tables') return
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    Promise.all([
      fetchTablesSummary(controller.signal),
      fetchTables({ per_page: 50 }, controller.signal),
    ])
      .then(([summaryData, tablesRes]) => {
        if (controller.signal.aborted) return
        setSummary(summaryData)
        setTables(tablesRes.data)
      })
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

  // 15-second live polling while viewing tables
  useEffect(() => {
    if (!autoRefresh || activeTab !== 'tables') return
    const timer = window.setInterval(() => {
      if (document.hidden || detailOrderId !== null || servingId !== null) return
      triggerRefresh()
    }, 15_000)

    return () => window.clearInterval(timer)
  }, [autoRefresh, activeTab, detailOrderId, servingId, triggerRefresh])

  const handleServe = useCallback(
    async (order: { id: number; order_number: string }) => {
      if (servingId !== null) return
      setServingId(order.id)
      setErrorMessage(null)
      setServedNotice(null)
      try {
        await serveOrder(order.id)
        const msg = `Pesanan ${order.order_number} ditandai sudah disajikan.`
        setServedNotice(msg)
        toast.success(msg)
        triggerRefresh()
      } catch (err) {
        const msg = extractApiErrorMessage(err, 'Gagal menandai pesanan disajikan.')
        setErrorMessage(msg)
        toast.error(msg)
      } finally {
        setServingId(null)
      }
    },
    [servingId, triggerRefresh],
  )

  const handleRefreshSingleTable = useCallback(
    async (tableId: number) => {
      if (refreshingTableId !== null) return
      setRefreshingTableId(tableId)
      try {
        const updated = await fetchTableDetail(tableId)
        setTables((prev) => prev.map((t) => (t.id === tableId ? updated : t)))
      } catch (err) {
        setErrorMessage(extractApiErrorMessage(err, 'Gagal memperbarui status meja.'))
      } finally {
        setRefreshingTableId(null)
      }
    },
    [refreshingTableId],
  )

  const filteredTables = useMemo(() => {
    return tables.filter(
      (table) =>
        (tableFilter === 'all' || table.status === tableFilter) &&
        matchesSearch(
          tableSearch,
          `meja ${table.number}`,
          table.customer_name,
          table.order?.order_number,
        ),
    )
  }, [tables, tableFilter, tableSearch])

  const readyCount = useMemo(
    () => tables.filter((table) => table.order?.order_status === 'ready').length,
    [tables],
  )

  return (
    <div className="space-y-5">
      <PageHeader
        title="Operasional meja"
        subtitle="Pantau setiap meja, buat pesanan dine-in, dan sajikan hidangan siap antar."
        actions={
          <>
            {readyCount > 0 ? (
              <span className="rounded-full bg-status-warning-bg px-2.5 py-1 text-xs font-semibold tabular-nums text-status-warning">
                {readyCount} siap antar
              </span>
            ) : null}
            {activeTab === 'tables' ? (
              <>
                <button
                  type="button"
                  onClick={() => setAutoRefresh((prev) => !prev)}
                  aria-pressed={autoRefresh}
                  className={
                    autoRefresh
                      ? 'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary/30 bg-secondary px-2.5 text-xs font-medium text-primary'
                      : 'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground'
                  }
                >
                  <span
                    className={
                      autoRefresh
                        ? 'size-2 animate-pulse rounded-full bg-status-success'
                        : 'size-2 rounded-full bg-muted-foreground/40'
                    }
                  />
                  <span>Auto 15d</span>
                </button>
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
              </>
            ) : null}
          </>
        }
      />

      <WorkspaceTabs
        tabs={RUNNER_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Workspace runner"
      />

      {activeTab === 'tables' ? (
        <div
          role="tabpanel"
          id="tabpanel-tables"
          aria-labelledby="tab-tables"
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
                onClick={triggerRefresh}
                className="h-7 cursor-pointer rounded-md border-destructive/30 bg-card px-2.5 text-xs font-medium text-destructive"
              >
                Coba lagi
              </Button>
            </div>
          ) : null}

          {servedNotice ? (
            <div className="rounded-lg border border-status-success/30 bg-status-success-bg px-4 py-2.5 text-xs font-medium text-status-success">
              {servedNotice}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span>
                <span className="text-muted-foreground">Total meja: </span>
                <strong className="font-semibold tabular-nums text-foreground">
                  {summary?.total_tables ?? tables.length}
                </strong>
              </span>
              <span>
                <span className="text-muted-foreground">Tersedia: </span>
                <strong className="font-semibold tabular-nums text-status-success">
                  {summary?.available_tables ??
                    tables.filter((t) => t.status === 'available').length}
                </strong>
              </span>
              <span>
                <span className="text-muted-foreground">Terisi: </span>
                <strong className="font-semibold tabular-nums text-foreground">
                  {summary?.occupied_tables ??
                    tables.filter((t) => t.status !== 'available').length}
                </strong>
              </span>
            </div>

            <Input
              type="search"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Cari meja atau pelanggan..."
              aria-label="Cari meja"
              className="h-9 max-w-xs bg-card text-sm"
            />
            <div className="inline-flex rounded-lg border border-border bg-secondary/60 p-0.5 text-xs">
              {TABLE_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setTableFilter(filter.id)}
                  aria-pressed={tableFilter === filter.id}
                  className={
                    tableFilter === filter.id
                      ? 'cursor-pointer rounded-md bg-card px-3 py-1 font-semibold text-primary shadow-xs'
                      : 'cursor-pointer rounded-md px-3 py-1 font-medium text-muted-foreground hover:text-foreground'
                  }
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          {loading && filteredTables.length === 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
            </div>
          ) : filteredTables.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              Tidak ada meja untuk filter ini.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredTables.map((table) => {
                const order = table.order
                const meta = TABLE_STATUS_META[table.status]
                const isReady = order?.order_status === 'ready'
                const isRefreshingThis = refreshingTableId === table.id
                return (
                  <article
                    key={table.id}
                    className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-brand-accent/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-base font-semibold tabular-nums text-foreground">
                          Meja {table.number}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Kapasitas {table.capacity} orang
                        </p>
                      </div>
                      <StatusBadge variant={meta.variant} label={meta.label} />
                    </div>

                    {order ? (
                      <div className="rounded-lg bg-secondary/50 px-3 py-2">
                        <p className="text-xs font-medium tabular-nums text-foreground">
                          {order.order_number}
                          {order.customer_name ? ` · ${order.customer_name}` : ''}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {isReady
                            ? 'Siap antar — tandai sudah disajikan'
                            : `Status pesanan: ${getOrderStatusMeta(order.order_status).label}`}
                        </p>
                      </div>
                    ) : (
                      <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                        Belum ada pesanan aktif
                      </p>
                    )}

                    <div className="mt-auto flex flex-wrap items-center justify-end gap-2">
                      {table.status === 'available' ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleStartOrderForTable(table)}
                          className="h-8 cursor-pointer rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                        >
                          Buat pesanan
                        </Button>
                      ) : null}

                      {order ? (
                        <>
                          <button
                            type="button"
                            disabled={isRefreshingThis}
                            onClick={() => void handleRefreshSingleTable(table.id)}
                            aria-label={`Segarkan meja ${table.number}`}
                            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
                          >
                            <RefreshCw
                              className={isRefreshingThis ? 'size-3.5 animate-spin' : 'size-3.5'}
                              aria-hidden="true"
                            />
                          </button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setDetailOrderId(order.id)}
                            className="h-8 cursor-pointer rounded-md px-3 text-xs font-medium"
                          >
                            Detail
                          </Button>
                          {isReady ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={servingId === order.id}
                              onClick={() =>
                                void handleServe({
                                  id: order.id,
                                  order_number: order.order_number,
                                })
                              }
                              className="h-8 cursor-pointer rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                            >
                              {servingId === order.id ? 'Menyajikan...' : 'Sajikan'}
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      ) : (
        <KasirNewOrderTab
          preselectedTable={preselectedTable}
          onClearPreselectedTable={handleClearPreselectedTable}
          onOrderCreated={triggerRefresh}
          onGoToMonitor={() => setActiveTab('tables')}
          monitorButtonLabel="Lihat meja"
        />
      )}

      <OrderDetailModal orderId={detailOrderId} onClose={() => setDetailOrderId(null)} />
    </div>
  )
}
