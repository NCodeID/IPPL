import { useCallback, useEffect, useMemo, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import Search from 'lucide-react/icons/search'
import TrendingDown from 'lucide-react/icons/trending-down'
import TrendingUp from 'lucide-react/icons/trending-up'
import { BestSellerDetailModal } from '@/components/admin/BestSellerDetailModal'
import { SalesReportDetailModal } from '@/components/admin/SalesReportDetailModal'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import {
  fetchBestSellers,
  fetchSalesReports,
  isRequestCanceled,
  type BestSellerResponse,
  type SalesReportResponse,
} from '@/lib/dashboardApi'
import {
  formatNumber,
  formatRupiah,
  formatShortDateTime,
  type DashboardPeriod,
} from '@/lib/format'
import {
  extractApiErrorMessage,
  fetchCategories,
  type CatalogCategory,
} from '@/lib/kasirApi'

const SALES_TABS: readonly WorkspaceTabItem[] = [
  { id: 'reports', label: 'Laporan penjualan' },
  { id: 'best-sellers', label: 'Produk terlaris' },
]

const PERIOD_OPTIONS: readonly { id: DashboardPeriod; label: string }[] = [
  { id: 'today', label: 'Hari ini' },
  { id: '7days', label: '7 hari' },
  { id: 'this_month', label: 'Bulan ini' },
]

type PaymentMethodFilter = 'all' | 'cash' | 'qris' | 'transfer' | 'card'
type BestSellerSort = 'quantity' | 'revenue'

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const searchIcon = <Search className="size-4 text-muted-foreground" aria-hidden="true" />
const trendUpIcon = <TrendingUp className="size-3.5 shrink-0" aria-hidden="true" />
const trendDownIcon = <TrendingDown className="size-3.5 shrink-0" aria-hidden="true" />

export default function SalesReportsPage() {
  const [activeTab, setActiveTab] = useUrlTab(SALES_TABS)
  const [period, setPeriod] = useState<DashboardPeriod>('this_month')
  const [refreshTick, setRefreshTick] = useState(0)

  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [methodFilter, setMethodFilter] = useState<PaymentMethodFilter>('all')
  const [reportPage, setReportPage] = useState(1)

  const [categories, setCategories] = useState<CatalogCategory[]>([])
  const [categoryId, setCategoryId] = useState<number | 'all'>('all')
  const [sortBy, setSortBy] = useState<BestSellerSort>('quantity')

  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [salesReport, setSalesReport] = useState<SalesReportResponse | null>(null)
  const [bestSellers, setBestSellers] = useState<BestSellerResponse | null>(null)

  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null)
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
      setReportPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    fetchCategories(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCategories(data)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    const load = async () => {
      if (activeTab === 'reports') {
        const data = await fetchSalesReports(
          {
            period,
            search: debouncedSearch || undefined,
            payment_method: methodFilter === 'all' ? undefined : methodFilter,
            page: reportPage,
            per_page: 15,
          },
          controller.signal,
        )
        if (!controller.signal.aborted) setSalesReport(data)
      } else {
        const data = await fetchBestSellers(
          {
            period,
            search: debouncedSearch || undefined,
            category_id: categoryId === 'all' ? undefined : categoryId,
            sort: sortBy,
            per_page: 25,
          },
          controller.signal,
        )
        if (!controller.signal.aborted) setBestSellers(data)
      }
    }

    load()
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat data laporan penjualan.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [activeTab, period, debouncedSearch, methodFilter, reportPage, categoryId, sortBy, refreshTick])

  const maxBestSellerRevenue = useMemo(
    () => (bestSellers?.data ?? []).reduce((max, item) => Math.max(max, item.total_revenue), 0),
    [bestSellers],
  )
  const salesDelta = salesReport?.summary.net_sales_change_percent ?? null

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Penjualan"
        subtitle="Rekap transaksi penjualan per periode dan performa menu terlaris."
        actions={
          <>
            <div
              role="group"
              aria-label="Filter periode laporan"
              className="inline-flex items-center rounded-lg border border-border bg-card p-1"
            >
              {PERIOD_OPTIONS.map((option) => {
                const active = option.id === period
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      setPeriod(option.id)
                      setReportPage(1)
                    }}
                    aria-pressed={active}
                    className={
                      active
                        ? 'cursor-pointer rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground transition-colors'
                        : 'cursor-pointer rounded-md px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground'
                    }
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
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
        }
      />

      <WorkspaceTabs
        tabs={SALES_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab laporan penjualan"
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

      {activeTab === 'reports' ? (
        <div
          role="tabpanel"
          id="tabpanel-reports"
          aria-labelledby="tab-reports"
          className="space-y-5"
        >
          <section
            aria-label="Ringkasan penjualan"
            className="grid divide-y divide-border overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
          >
            <div className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Penjualan bersih</p>
              {loading && !salesReport ? (
                <Skeleton className="mt-2 h-8 w-28" />
              ) : (
                <p className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
                  {formatRupiah(salesReport?.summary.net_sales ?? 0)}
                </p>
              )}
              {salesDelta !== null ? (
                <span
                  className={
                    salesDelta >= 0
                      ? 'mt-1.5 inline-flex items-center gap-0.5 text-xs font-medium tabular-nums text-status-success'
                      : 'mt-1.5 inline-flex items-center gap-0.5 text-xs font-medium tabular-nums text-destructive'
                  }
                >
                  {salesDelta >= 0 ? trendUpIcon : trendDownIcon}
                  {salesDelta >= 0 ? '+' : ''}
                  {salesDelta}% vs periode lalu
                </span>
              ) : null}
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Total transaksi</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
                {formatNumber(salesReport?.summary.total_transactions ?? 0)}
              </p>
              <p className="mt-1.5 text-xs tabular-nums text-ink-muted">
                Rata-rata {formatRupiah(salesReport?.summary.average_per_receipt ?? 0)} / struk
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Total diskon</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
                {formatRupiah(salesReport?.summary.total_discount ?? 0)}
              </p>
              <p className="mt-1.5 text-xs tabular-nums text-ink-muted">
                {formatNumber(salesReport?.summary.discount_order_count ?? 0)} pesanan berdiskon
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Total pajak PB1</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
                {formatRupiah(salesReport?.summary.total_tax ?? 0)}
              </p>
              <p className="mt-1.5 text-xs tabular-nums text-ink-muted">
                {formatNumber(salesReport?.filtered_count ?? 0)} transaksi terfilter
              </p>
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="relative w-full sm:max-w-xs">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">
                  {searchIcon}
                </span>
                <Input
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Cari no. order, meja, atau kasir..."
                  aria-label="Cari transaksi"
                  className="h-8 bg-card pl-9 text-xs"
                />
              </div>
              <select
                aria-label="Filter metode pembayaran"
                value={methodFilter}
                onChange={(event) => {
                  setMethodFilter(event.target.value as PaymentMethodFilter)
                  setReportPage(1)
                }}
                className="h-8 cursor-pointer rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground"
              >
                <option value="all">Semua metode</option>
                <option value="cash">Tunai</option>
                <option value="qris">QRIS</option>
                <option value="transfer">Transfer</option>
                <option value="card">Kartu</option>
              </select>
            </div>

            {loading && !salesReport ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : !salesReport || salesReport.data.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                Belum ada transaksi penjualan pada filter ini.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                      <tr>
                        <th className="px-5 py-2.5">No. Order</th>
                        <th className="px-4 py-2.5">Tipe</th>
                        <th className="px-4 py-2.5">Metode</th>
                        <th className="px-4 py-2.5">Kasir</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                        <th className="px-4 py-2.5 text-right">Selesai</th>
                        <th className="px-5 py-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {salesReport.data.map((row) => (
                        <tr key={row.id} className="hover:bg-secondary/35">
                          <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                            {row.order_number}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {row.table_number != null ? `Meja ${row.table_number}` : 'Takeaway'}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge
                              variant={row.payment_method_type === 'qris' ? 'brand' : 'neutral'}
                              label={row.payment_method_name ?? 'Tunai'}
                            />
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {row.cashier?.name ?? '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                            {formatRupiah(row.total)}
                          </td>
                          <td className="px-4 py-3 text-right text-xs tabular-nums text-ink-muted">
                            {formatShortDateTime(row.completed_at)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedOrderId(row.id)}
                              className="h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-secondary"
                            >
                              Detail
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {salesReport.meta.last_page > 1 ? (
                  <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      Halaman {salesReport.meta.current_page} dari {salesReport.meta.last_page} (
                      {salesReport.meta.total} data)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={reportPage <= 1 || loading}
                        onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                        className="h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs"
                      >
                        Sebelumnya
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={reportPage >= salesReport.meta.last_page || loading}
                        onClick={() => setReportPage((p) => p + 1)}
                        className="h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs"
                      >
                        Berikutnya
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </section>
        </div>
      ) : null}

      {activeTab === 'best-sellers' ? (
        <div
          role="tabpanel"
          id="tabpanel-best-sellers"
          aria-labelledby="tab-best-sellers"
          className="space-y-5"
        >
          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="relative w-full sm:max-w-xs">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">
                  {searchIcon}
                </span>
                <Input
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Cari nama produk..."
                  aria-label="Cari produk terlaris"
                  className="h-8 bg-card pl-9 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter kategori"
                  value={categoryId === 'all' ? 'all' : String(categoryId)}
                  onChange={(event) =>
                    setCategoryId(event.target.value === 'all' ? 'all' : Number(event.target.value))
                  }
                  className="h-8 cursor-pointer rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground"
                >
                  <option value="all">Semua kategori</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Urutkan produk"
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value as BestSellerSort)}
                  className="h-8 cursor-pointer rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground"
                >
                  <option value="quantity">Urutkan: Terbanyak</option>
                  <option value="revenue">Urutkan: Pendapatan tertinggi</option>
                </select>
              </div>
            </div>

            {loading && !bestSellers ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : !bestSellers || bestSellers.data.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                Belum ada data penjualan produk pada periode ini.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {bestSellers.data.map((item) => {
                  const ratio =
                    maxBestSellerRevenue > 0
                      ? Math.round((item.total_revenue / maxBestSellerRevenue) * 100)
                      : 0
                  const productId = item.product?.id ?? null
                  return (
                    <button
                      key={item.rank}
                      type="button"
                      disabled={productId === null}
                      onClick={() => {
                        if (productId !== null) setSelectedProductId(productId)
                      }}
                      className="flex w-full cursor-pointer flex-col gap-2 px-5 py-3.5 text-left transition-colors hover:bg-secondary/35 disabled:cursor-default"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold tabular-nums text-ink-muted">
                            #{item.rank}
                          </span>
                          <span className="text-sm font-semibold text-foreground">
                            {item.product?.name ?? 'Produk'}
                          </span>
                          {item.product?.category ? (
                            <span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
                              {item.product.category}
                            </span>
                          ) : null}
                          {item.badge ? <StatusBadge variant="brand" label={item.badge} /> : null}
                        </div>
                        <span className="text-sm font-semibold tabular-nums text-foreground">
                          {formatRupiah(item.total_revenue)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <div
                          className="h-2 flex-1 overflow-hidden rounded-full bg-secondary"
                          aria-hidden="true"
                        >
                          <div
                            className="h-full rounded-full bg-primary transition-[width] duration-300"
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                          {formatNumber(item.total_quantity)} porsi ({item.revenue_percent}%)
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      ) : null}

      <SalesReportDetailModal
        orderId={selectedOrderId}
        onClose={() => setSelectedOrderId(null)}
      />
      <BestSellerDetailModal
        productId={selectedProductId}
        period={period}
        onClose={() => setSelectedProductId(null)}
      />
    </div>
  )
}
