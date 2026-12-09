import { useCallback, useEffect, useMemo, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge, type StatusBadgeVariant } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { fetchTables, isRequestCanceled, type TableItem } from '@/lib/dashboardApi'
import { extractApiErrorMessage, serveOrder } from '@/lib/kasirApi'

type TableFilter = 'all' | TableItem['status']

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
  const [tableFilter, setTableFilter] = useState<TableFilter>('all')
  const [refreshTick, setRefreshTick] = useState(0)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [servedNotice, setServedNotice] = useState<string | null>(null)
  const [tables, setTables] = useState<TableItem[]>([])
  const [servingId, setServingId] = useState<number | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    fetchTables({ per_page: 50 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setTables(res.data)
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
  }, [refreshTick])

  const handleServe = useCallback(
    async (order: { id: number; order_number: string }) => {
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

  const filteredTables = useMemo(() => {
    if (tableFilter === 'all') return tables
    return tables.filter((table) => table.status === tableFilter)
  }, [tables, tableFilter])

  const readyCount = useMemo(
    () => tables.filter((table) => table.order?.order_status === 'ready').length,
    [tables],
  )

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground sm:text-2xl">
            Operasional meja
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pantau setiap meja dan proses pesanannya langsung di satu halaman.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {readyCount > 0 ? (
            <span className="rounded-full bg-status-warning-bg px-2.5 py-1 text-xs font-semibold tabular-nums text-status-warning">
              {readyCount} siap antar
            </span>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={triggerRefresh}
            className="h-8 cursor-pointer gap-1.5 rounded-lg border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
          >
            {loading ? 'Memuat...' : 'Muat ulang'}
          </Button>
        </div>
      </header>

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
                        : `Status pesanan: ${order.order_status}`}
                    </p>
                  </div>
                ) : (
                  <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                    Belum ada pesanan aktif
                  </p>
                )}

                <div className="mt-auto flex items-center justify-end gap-2">
                  {order && isReady ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={servingId === order.id}
                      onClick={() =>
                        void handleServe({ id: order.id, order_number: order.order_number })
                      }
                      className="h-8 cursor-pointer rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                    >
                      {servingId === order.id ? 'Menyajikan...' : 'Sajikan'}
                    </Button>
                  ) : order ? (
                    <span className="text-xs text-muted-foreground">Menunggu dapur</span>
                  ) : null}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
