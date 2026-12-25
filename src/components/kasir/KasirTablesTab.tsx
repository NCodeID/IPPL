import { useCallback, useEffect, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge, type StatusBadgeVariant } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { fetchTables, isRequestCanceled, type TableItem } from '@/lib/dashboardApi'
import { extractApiErrorMessage, fetchTablesSummary, type TablesSummary } from '@/lib/kasirApi'
import { matchesSearch } from '@/lib/search'
import { Input } from '@/components/ui/input'

interface KasirTablesTabProps {
  refreshTick: number
  onStartOrderForTable: (table: TableItem) => void
  onOpenOrderDetail: (orderId: number) => void
  onGoToCheckoutOrder: (orderId: number) => void
  onLoadingChange: (loading: boolean) => void
}

type TableFilter = 'all' | 'available' | 'processing' | 'occupied'

const TABLE_STATUS_META: Record<
  TableItem['status'],
  { label: string; variant: StatusBadgeVariant }
> = {
  available: { label: 'Tersedia', variant: 'success' },
  processing: { label: 'Diproses', variant: 'warning' },
  occupied: { label: 'Terisi', variant: 'brand' },
}

const TABLE_FILTERS: { id: TableFilter; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'available', label: 'Tersedia' },
  { id: 'processing', label: 'Diproses' },
  { id: 'occupied', label: 'Terisi' },
]

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />

export function KasirTablesTab({
  refreshTick,
  onStartOrderForTable,
  onOpenOrderDetail,
  onGoToCheckoutOrder,
  onLoadingChange,
}: KasirTablesTabProps) {
  const [statusFilter, setStatusFilter] = useState<TableFilter>('all')
  const [search, setSearch] = useState('')
  const [localReload, setLocalReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [summary, setSummary] = useState<TablesSummary | null>(null)
  const [tables, setTables] = useState<TableItem[]>([])

  const reload = useCallback(() => {
    setLocalReload((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    onLoadingChange(true)
    setErrorMessage(null)

    Promise.all([
      fetchTablesSummary(controller.signal),
      fetchTables(
        { status: statusFilter === 'all' ? undefined : statusFilter, per_page: 50 },
        controller.signal,
      ),
    ])
      .then(([summaryData, tablesRes]) => {
        if (controller.signal.aborted) return
        setSummary(summaryData)
        setTables(tablesRes.data)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat status meja.'))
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

  const visibleTables = tables.filter((table) =>
    matchesSearch(search, `meja ${table.number}`, table.customer_name, table.order?.order_number),
  )

  return (
    <section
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
            onClick={reload}
            className="h-7 cursor-pointer rounded-md border-destructive/30 bg-card px-2.5 text-xs font-medium text-destructive"
          >
            Coba lagi
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-5 text-xs">
          <div>
            <span className="text-muted-foreground">Total meja: </span>
            <strong className="font-semibold tabular-nums text-foreground">
              {summary?.total_tables ?? 0}
            </strong>
          </div>
          <div>
            <span className="text-muted-foreground">Tersedia: </span>
            <strong className="font-semibold tabular-nums text-status-success">
              {summary?.available_tables ?? 0}
            </strong>
          </div>
          <div>
            <span className="text-muted-foreground">Terisi / Hold: </span>
            <strong className="font-semibold tabular-nums text-primary">
              {summary?.occupied_tables ?? 0}
            </strong>
          </div>
        </div>

        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari meja atau pelanggan..."
          aria-label="Cari meja"
          className="h-9 max-w-xs bg-card text-sm"
        />
        <div
          role="group"
          aria-label="Filter status meja"
          className="inline-flex items-center rounded-lg border border-border bg-secondary/60 p-0.5"
        >
          {TABLE_FILTERS.map((filter) => {
            const active = filter.id === statusFilter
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
              </button>
            )
          })}
        </div>
      </div>

      {loading && tables.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : visibleTables.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Tidak ada meja yang sesuai dengan filter saat ini.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleTables.map((table) => {
            const meta = TABLE_STATUS_META[table.status]
            return (
              <div
                key={table.id}
                className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-card p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-semibold tabular-nums text-foreground">
                      Meja {table.number}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Kapasitas {table.capacity} orang
                    </p>
                    {table.order ? (
                      <p className="mt-1.5 truncate text-xs font-medium text-foreground">
                        {table.order.order_number}
                        {table.customer_name ? ` — ${table.customer_name}` : ''}
                      </p>
                    ) : table.status === 'occupied' ? (
                      <p className="mt-1.5 text-xs font-medium text-status-warning">
                        Sedang di-hold
                      </p>
                    ) : null}
                  </div>
                  <StatusBadge variant={meta.variant} label={meta.label} />
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                  {table.status === 'available' ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onStartOrderForTable(table)}
                      className="h-8 cursor-pointer rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                    >
                      Buat Pesanan
                    </Button>
                  ) : table.order ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onOpenOrderDetail(table.order!.id)}
                        className="h-8 cursor-pointer rounded-md border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
                      >
                        Detail
                      </Button>
                      {table.order.order_status === 'served' ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => onGoToCheckoutOrder(table.order!.id)}
                          className="h-8 cursor-pointer rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                        >
                          Bayar
                        </Button>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-xs text-muted-foreground">Hold aktif</span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
