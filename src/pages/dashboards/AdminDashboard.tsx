import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import CheckCircle2 from 'lucide-react/icons/check-circle-2'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import TrendingDown from 'lucide-react/icons/trending-down'
import TrendingUp from 'lucide-react/icons/trending-up'
import { AdminQuickPayModal } from '@/components/admin/AdminQuickPayModal'
import { BestSellerDetailModal } from '@/components/admin/BestSellerDetailModal'
import { PurchaseRequestReviewModal } from '@/components/admin/PurchaseRequestReviewModal'
import { SalesReportDetailModal } from '@/components/admin/SalesReportDetailModal'
import { DonutChart } from '@/components/DonutChart'
import { OrderDetailModal } from '@/components/kasir/OrderDetailModal'
import { ReceiptModal } from '@/components/kasir/ReceiptModal'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge, type StatusBadgeVariant } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  fetchBestSellers,
  fetchCashierCheckout,
  fetchPurchaseRequests,
  fetchSalesReports,
  fetchTables,
  isRequestCanceled,
  type BestSellerRow,
  type CashierCheckoutResponse,
  type CheckoutOrderItem,
  type PurchaseRequestsResponse,
  type SalesReportResponse,
  type TableItem,
} from '@/lib/dashboardApi'
import {
  formatNumber,
  formatRupiah,
  formatShortDateTime,
  formatShortTime,
  type DashboardPeriod,
} from '@/lib/format'
import { getOrderStatusMeta } from '@/lib/orderStatus'

const PERIOD_OPTIONS: readonly { id: DashboardPeriod; label: string }[] = [
  { id: 'today', label: 'Hari ini' },
  { id: '7days', label: '7 hari' },
  { id: 'this_month', label: 'Bulan ini' },
]

type UnpaidFilter = 'all' | 'served' | 'processing'
type TableFilter = 'all' | TableItem['status']

const TABLE_STATUS_META: Record<
  TableItem['status'],
  { label: string; variant: StatusBadgeVariant }
> = {
  available: { label: 'Tersedia', variant: 'success' },
  processing: { label: 'Diproses', variant: 'warning' },
  occupied: { label: 'Terisi', variant: 'brand' },
}

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const checkIcon = <CheckCircle2 className="size-4 shrink-0 text-status-success" aria-hidden="true" />
const trendUpIcon = <TrendingUp className="size-3.5 shrink-0" aria-hidden="true" />
const trendDownIcon = <TrendingDown className="size-3.5 shrink-0" aria-hidden="true" />

export default function AdminDashboard() {
  const [period, setPeriod] = useState<DashboardPeriod>('today')
  const [unpaidFilter, setUnpaidFilter] = useState<UnpaidFilter>('all')
  const [tableStatusFilter, setTableStatusFilter] = useState<TableFilter>('all')
  const [refreshTick, setRefreshTick] = useState(0)

  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<{
    message: string
    paymentId?: number
  } | null>(null)

  const [salesReport, setSalesReport] = useState<SalesReportResponse | null>(null)
  const [checkout, setCheckout] = useState<CashierCheckoutResponse | null>(null)
  const [tables, setTables] = useState<TableItem[]>([])
  const [bestSellers, setBestSellers] = useState<BestSellerRow[]>([])
  const [purchaseRequests, setPurchaseRequests] = useState<PurchaseRequestsResponse | null>(null)

  const [detailOrderId, setDetailOrderId] = useState<number | null>(null)
  const [quickPayOrder, setQuickPayOrder] = useState<CheckoutOrderItem | null>(null)
  const [salesDetailOrderId, setSalesDetailOrderId] = useState<number | null>(null)
  const [bestSellerProductId, setBestSellerProductId] = useState<number | null>(null)
  const [reviewPrId, setReviewPrId] = useState<number | null>(null)
  const [receiptPaymentId, setReceiptPaymentId] = useState<number | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    Promise.allSettled([
      fetchSalesReports({ period, per_page: 5 }, controller.signal),
      fetchCashierCheckout({ view: 'all_unpaid', per_page: 8 }, controller.signal),
      fetchTables({ per_page: 50 }, controller.signal),
      fetchBestSellers({ period, per_page: 5 }, controller.signal),
      fetchPurchaseRequests({ status: 'pending', per_page: 4 }, controller.signal),
    ])
      .then((results) => {
        if (controller.signal.aborted) return

        let failedCount = 0
        let canceled = false

        const [salesRes, checkoutRes, tablesRes, bestRes, prRes] = results

        if (salesRes.status === 'fulfilled') setSalesReport(salesRes.value)
        else if (isRequestCanceled(salesRes.reason)) canceled = true
        else failedCount++

        if (checkoutRes.status === 'fulfilled') setCheckout(checkoutRes.value)
        else if (isRequestCanceled(checkoutRes.reason)) canceled = true
        else failedCount++

        if (tablesRes.status === 'fulfilled') setTables(tablesRes.value.data)
        else if (isRequestCanceled(tablesRes.reason)) canceled = true
        else failedCount++

        if (bestRes.status === 'fulfilled') setBestSellers(bestRes.value.data)
        else if (isRequestCanceled(bestRes.reason)) canceled = true
        else failedCount++

        if (prRes.status === 'fulfilled') setPurchaseRequests(prRes.value)
        else if (isRequestCanceled(prRes.reason)) canceled = true
        else failedCount++

        if (!canceled && failedCount > 0) {
          setErrorMessage(
            failedCount === results.length
              ? 'Gagal memuat data dashboard. Periksa koneksi backend lalu coba lagi.'
              : 'Sebagian data tidak dapat dimuat dari server.',
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [period, refreshTick])

  const filteredUnpaidOrders = useMemo(() => {
    const rows = checkout?.data ?? []
    if (unpaidFilter === 'served') return rows.filter((row) => row.status === 'served')
    if (unpaidFilter === 'processing') return rows.filter((row) => row.status !== 'served')
    return rows
  }, [checkout, unpaidFilter])

  const occupiedTablesCount = useMemo(
    () => tables.filter((table) => table.display_status === 'occupied').length,
    [tables],
  )
  const totalTablesCount = tables.length
  const occupancyPct =
    totalTablesCount > 0 ? Math.round((occupiedTablesCount / totalTablesCount) * 100) : 0

  const tableComposition = useMemo(() => {
    let available = 0
    let processing = 0
    let occupied = 0
    for (const table of tables) {
      if (table.status === 'available') available++
      else if (table.status === 'processing') processing++
      else if (table.status === 'occupied') occupied++
    }
    return { available, processing, occupied }
  }, [tables])

  const filteredTables = useMemo(() => {
    if (tableStatusFilter === 'all') return tables
    return tables.filter((table) => table.status === tableStatusFilter)
  }, [tables, tableStatusFilter])

  const ringOccupancyPct =
    totalTablesCount > 0 ? Math.round((tableComposition.occupied / totalTablesCount) * 100) : 0

  const ringSegments: {
    status: TableItem['status']
    label: string
    value: number
    color: string
  }[] = [
    { status: 'occupied', label: 'Terisi', value: tableComposition.occupied, color: 'var(--primary)' },
    {
      status: 'processing',
      label: 'Diproses',
      value: tableComposition.processing,
      color: 'var(--status-warning)',
    },
    {
      status: 'available',
      label: 'Tersedia',
      value: tableComposition.available,
      color: 'var(--brand-mint)',
    },
  ]

  const maxBestSellerRevenue = useMemo(
    () => bestSellers.reduce((max, item) => Math.max(max, item.total_revenue), 0),
    [bestSellers],
  )
  const salesDelta = salesReport?.summary.net_sales_change_percent ?? null

  const handleToggleTableFilter = useCallback((status: TableItem['status']) => {
    setTableStatusFilter((prev) => (prev === status ? 'all' : status))
  }, [])

  const handlePrCompleted = useCallback(
    (message: string) => {
      setActionNotice({ message })
      triggerRefresh()
    },
    [triggerRefresh],
  )

  const handleOrderPaid = useCallback(
    (info: { message: string; paymentId: number }) => {
      setActionNotice({ message: info.message, paymentId: info.paymentId })
      triggerRefresh()
    },
    [triggerRefresh],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ringkasan operasional"
        subtitle="Pantau penjualan, pesanan aktif, okupansi meja, dan pengajuan pembelian."
        actions={
          <>
            <div
              role="group"
              aria-label="Filter periode"
              className="inline-flex items-center rounded-lg border border-border bg-card p-1"
            >
              {PERIOD_OPTIONS.map((option) => {
                const active = option.id === period
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setPeriod(option.id)}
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
            className="h-7 cursor-pointer rounded-md border-destructive/30 bg-card px-2.5 text-xs font-medium text-destructive hover:bg-status-error-bg"
          >
            Coba lagi
          </Button>
        </div>
      ) : null}

      {actionNotice ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-success/30 bg-status-success-bg px-4 py-3 text-sm">
          <div className="flex items-center gap-2.5">
            {checkIcon}
            <span className="font-medium text-foreground">{actionNotice.message}</span>
          </div>
          <div className="flex items-center gap-2">
            {actionNotice.paymentId != null ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setReceiptPaymentId(actionNotice.paymentId ?? null)}
                className="h-7 cursor-pointer rounded-md bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
              >
                Lihat &amp; Cetak Struk
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setActionNotice(null)}
              className="h-7 cursor-pointer rounded-md border-border bg-card px-2.5 text-xs font-medium text-foreground"
            >
              Tutup
            </Button>
          </div>
        </div>
      ) : null}

      {/* 4-column metric ledger */}
      <section
        aria-label="Metrik utama"
        className="grid divide-y divide-border overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
      >
        <Link to="/sales-reports" className="block p-5 transition-colors hover:bg-secondary/30">
          <p className="text-xs font-medium text-muted-foreground">Penjualan bersih</p>
          {loading && !salesReport ? (
            <Skeleton className="mt-2.5 h-8 w-32" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-foreground">
              {formatRupiah(salesReport?.summary.net_sales ?? 0)}
            </p>
          )}
          <div className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
            <span className="tabular-nums">
              {formatNumber(salesReport?.summary.total_transactions ?? 0)} transaksi
            </span>
            {salesDelta !== null ? (
              <span
                className={
                  salesDelta >= 0
                    ? 'inline-flex items-center gap-0.5 font-medium tabular-nums text-status-success'
                    : 'inline-flex items-center gap-0.5 font-medium tabular-nums text-destructive'
                }
              >
                {salesDelta >= 0 ? trendUpIcon : trendDownIcon}
                {salesDelta >= 0 ? '+' : ''}
                {salesDelta}%
              </span>
            ) : null}
          </div>
        </Link>

        <Link to="/orders" className="block p-5 transition-colors hover:bg-secondary/30">
          <p className="text-xs font-medium text-muted-foreground">Pesanan belum lunas</p>
          {loading && !checkout ? (
            <Skeleton className="mt-2.5 h-8 w-20" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-foreground">
              {formatNumber(checkout?.summary.all_unpaid.count ?? 0)}
            </p>
          )}
          <p className="mt-2 text-xs tabular-nums text-ink-muted">
            Estimasi {formatRupiah(checkout?.summary.all_unpaid.preview_total ?? 0)}
          </p>
        </Link>

        <button
          type="button"
          onClick={() => handleToggleTableFilter('occupied')}
          className="block w-full cursor-pointer p-5 text-left transition-colors hover:bg-secondary/30"
        >
          <p className="text-xs font-medium text-muted-foreground">Okupansi meja</p>
          {loading && tables.length === 0 ? (
            <Skeleton className="mt-2.5 h-8 w-20" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-foreground">
              {occupiedTablesCount} / {totalTablesCount}
            </p>
          )}
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${occupancyPct}%` }}
              />
            </div>
            <span className="text-xs font-medium tabular-nums text-ink-muted">{occupancyPct}%</span>
          </div>
        </button>

        <Link to="/purchase-requests" className="block p-5 transition-colors hover:bg-secondary/30">
          <p className="text-xs font-medium text-muted-foreground">Purchase request</p>
          {loading && !purchaseRequests ? (
            <Skeleton className="mt-2.5 h-8 w-16" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-foreground">
              {formatNumber(purchaseRequests?.summary.pending_count ?? 0)} menunggu
            </p>
          )}
          <p className="mt-2 text-xs tabular-nums text-ink-muted">
            Estimasi {formatRupiah(purchaseRequests?.summary.pending_estimated_total ?? 0)}
          </p>
        </Link>
      </section>

      {/* Asymmetrical 8 : 4 operational workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 8 cols */}
        <div className="space-y-6 lg:col-span-8">
          {/* Active unpaid orders table */}
          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <h2 className="text-sm font-semibold text-foreground">Pesanan aktif belum lunas</h2>
                <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {filteredUnpaidOrders.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'served', label: 'Siap bayar' },
                      { id: 'processing', label: 'Diproses' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setUnpaidFilter(item.id)}
                      className={
                        unpaidFilter === item.id
                          ? 'cursor-pointer rounded-sm bg-card px-2.5 py-1 font-medium text-foreground'
                          : 'cursor-pointer rounded-sm px-2.5 py-1 text-muted-foreground hover:text-foreground'
                      }
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <Link
                  to="/orders"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Lihat semua
                </Link>
              </div>
            </div>

            {loading && !checkout ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            ) : filteredUnpaidOrders.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-medium text-foreground">Tidak ada pesanan aktif</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Semua pesanan pada filter ini sudah diselesaikan atau belum ada pesanan masuk.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5">No. Order</th>
                      <th className="px-4 py-2.5">Meja / Tipe</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Estimasi</th>
                      <th className="px-4 py-2.5 text-right">Masuk</th>
                      <th className="px-5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredUnpaidOrders.map((order) => {
                      const statusMeta = getOrderStatusMeta(order.status)
                      const canPay = order.can_initiate_payment || order.payment_in_progress
                      return (
                        <tr key={order.id} className="transition-colors hover:bg-secondary/35">
                          <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                            {order.order_number}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {order.table ? `Meja ${order.table.number}` : 'Takeaway'}
                            {order.customer_name ? ` (${order.customer_name})` : ''}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge variant={statusMeta.variant} label={statusMeta.label} />
                              {order.payment_in_progress ? (
                                <StatusBadge variant="warning" label="QRIS Pending" />
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-medium tabular-nums text-foreground">
                            {formatRupiah(order.bill_preview.total)}
                          </td>
                          <td className="px-4 py-3 text-right text-xs tabular-nums text-ink-muted">
                            {formatShortTime(order.created_at)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setDetailOrderId(order.id)}
                                className="h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-secondary"
                              >
                                Detail
                              </Button>
                              {canPay ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => setQuickPayOrder(order)}
                                  className="h-7 cursor-pointer rounded bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                                >
                                  {order.payment_in_progress ? 'Lanjut QRIS' : 'Bayar'}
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
          </section>

          {/* Recent completed transactions */}
          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Transaksi terbaru</h2>
              <Link
                to="/sales-reports"
                className="text-xs font-medium text-primary hover:underline"
              >
                Laporan lengkap
              </Link>
            </div>

            {loading && !salesReport ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            ) : !salesReport || salesReport.data.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-medium text-foreground">
                  Belum ada transaksi pada periode ini
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Ubah filter periode di atas atau tunggu transaksi pembayaran selesai.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5">No. Order</th>
                      <th className="px-4 py-2.5">Metode</th>
                      <th className="px-4 py-2.5">Kasir</th>
                      <th className="px-4 py-2.5 text-right">Total</th>
                      <th className="px-4 py-2.5 text-right">Selesai</th>
                      <th className="px-5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {salesReport.data.map((row) => (
                      <tr key={row.id} className="transition-colors hover:bg-secondary/35">
                        <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                          {row.order_number}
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
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-foreground">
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
                            onClick={() => setSalesDetailOrderId(row.id)}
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
            )}
          </section>
        </div>

        {/* Right 4 cols */}
        <div className="space-y-6 lg:col-span-4">
          {/* Table composition ring */}
          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Komposisi meja</h2>
              <span className="text-xs tabular-nums text-muted-foreground">
                {totalTablesCount} meja
              </span>
            </div>
            {loading && tables.length === 0 ? (
              <div className="flex items-center justify-center p-6">
                <Skeleton className="size-44 rounded-full" />
              </div>
            ) : totalTablesCount === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">Belum ada meja aktif terdaftar.</p>
            ) : (
              <div className="flex flex-col-reverse items-center gap-5 p-5 sm:grid sm:grid-cols-[1fr_auto] sm:items-center">
                <ul className="w-full space-y-1.5">
                  {ringSegments.map((segment) => {
                    const pct =
                      totalTablesCount > 0
                        ? Math.round((segment.value / totalTablesCount) * 100)
                        : 0
                    const isSelected = tableStatusFilter === segment.status
                    return (
                      <li key={segment.label}>
                        <button
                          type="button"
                          onClick={() => handleToggleTableFilter(segment.status)}
                          aria-pressed={isSelected}
                          className={
                            isSelected
                              ? 'flex w-full cursor-pointer items-center justify-between gap-3 rounded-md bg-secondary px-2 py-1.5 text-sm transition-colors'
                              : 'flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-secondary/50'
                          }
                        >
                          <span className="flex items-center gap-2 text-muted-foreground">
                            <span
                              className="size-2.5 rounded-full"
                              style={{ backgroundColor: segment.color }}
                              aria-hidden="true"
                            />
                            {segment.label}
                          </span>
                          <span className="font-semibold tabular-nums text-foreground">
                            {segment.value}
                            <span className="ml-1 text-xs font-normal text-ink-muted">{pct}%</span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <DonutChart
                  segments={ringSegments}
                  ariaLabel={`Okupansi meja ${ringOccupancyPct}%: ${tableComposition.occupied} terisi, ${tableComposition.processing} diproses, ${tableComposition.available} tersedia dari ${totalTablesCount} meja`}
                >
                  <span className="text-3xl font-semibold tabular-nums tracking-[-0.02em] text-foreground">
                    {ringOccupancyPct}%
                  </span>
                  <span className="mt-0.5 text-xs text-muted-foreground">terisi</span>
                </DonutChart>
              </div>
            )}
          </section>

          {/* Floor table grid */}
          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">Detail Meja</h2>
                {tableStatusFilter !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => setTableStatusFilter('all')}
                    className="cursor-pointer rounded bg-secondary px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-secondary/80"
                  >
                    {TABLE_STATUS_META[tableStatusFilter].label} ×
                  </button>
                ) : null}
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">
                {occupiedTablesCount}/{totalTablesCount} terisi
              </span>
            </div>
            {loading && tables.length === 0 ? (
              <div className="grid grid-cols-2 gap-2.5 p-4">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : filteredTables.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">
                Tidak ada meja pada filter status ini.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 p-4">
                {filteredTables.map((table) => {
                  const meta = TABLE_STATUS_META[table.status]
                  const activeOrder = table.order
                  if (activeOrder) {
                    return (
                      <button
                        key={table.id}
                        type="button"
                        onClick={() => setDetailOrderId(activeOrder.id)}
                        className="flex cursor-pointer flex-col justify-between gap-2 rounded-md border border-border bg-background/60 p-3 text-left transition-colors hover:border-brand-accent/60 hover:bg-secondary/40"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-sm font-semibold tabular-nums text-foreground">
                            Meja {table.number}
                          </span>
                          <span className="text-[11px] tabular-nums text-ink-muted">
                            {table.capacity} kursi
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {table.customer_name ?? activeOrder.order_number}
                        </p>
                        <StatusBadge variant={meta.variant} label={meta.label} />
                      </button>
                    )
                  }
                  return (
                    <div
                      key={table.id}
                      className="flex flex-col justify-between gap-2 rounded-md border border-border bg-background/60 p-3"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-semibold tabular-nums text-foreground">
                          Meja {table.number}
                        </span>
                        <span className="text-[11px] tabular-nums text-ink-muted">
                          {table.capacity} kursi
                        </span>
                      </div>
                      {table.status === 'occupied' ? (
                        <p className="text-[11px] text-status-warning">Sedang di-hold</p>
                      ) : null}
                      <StatusBadge variant={meta.variant} label={meta.label} />
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Best sellers */}
          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Menu terlaris</h2>
              <Link
                to="/sales-reports?tab=best-sellers"
                className="text-xs font-medium text-primary hover:underline"
              >
                Detail
              </Link>
            </div>
            {loading && bestSellers.length === 0 ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : bestSellers.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">
                Belum ada data penjualan menu pada periode ini.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {bestSellers.map((item) => {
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
                        if (productId !== null) setBestSellerProductId(productId)
                      }}
                      className="block w-full cursor-pointer px-5 py-3.5 text-left transition-colors hover:bg-secondary/35 disabled:cursor-default"
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="truncate text-sm font-medium text-foreground">
                          <span className="mr-1.5 tabular-nums text-ink-muted">{item.rank}.</span>
                          {item.product?.name ?? 'Produk'}
                        </p>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                          {formatRupiah(item.total_revenue)}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <div
                          className="h-2 flex-1 overflow-hidden rounded-full bg-secondary"
                          aria-hidden="true"
                        >
                          <div
                            className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out motion-reduce:transition-none"
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                          {formatNumber(item.total_quantity)} porsi
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          {/* Pending purchase requests */}
          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Pengajuan menunggu</h2>
              <Link
                to="/purchase-requests"
                className="text-xs font-medium text-primary hover:underline"
              >
                Semua
              </Link>
            </div>
            {loading && !purchaseRequests ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : !purchaseRequests || purchaseRequests.data.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">
                Tidak ada purchase request yang menunggu persetujuan.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {purchaseRequests.data.map((pr) => (
                  <div
                    key={pr.id}
                    className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-secondary/35"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium tabular-nums text-foreground">
                        {pr.request_number}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {pr.requester?.name ?? 'Gudang'} ({pr.items_count} item) •{' '}
                        <span className="font-medium tabular-nums text-foreground">
                          {formatRupiah(pr.estimated_total)}
                        </span>
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setReviewPrId(pr.id)}
                      className="h-7 shrink-0 cursor-pointer rounded border-border bg-card px-2.5 text-xs font-medium text-primary hover:bg-secondary"
                    >
                      Tinjau
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <OrderDetailModal orderId={detailOrderId} onClose={() => setDetailOrderId(null)} />
      <AdminQuickPayModal
        order={quickPayOrder}
        onClose={() => setQuickPayOrder(null)}
        onPaid={handleOrderPaid}
      />
      <SalesReportDetailModal
        orderId={salesDetailOrderId}
        onClose={() => setSalesDetailOrderId(null)}
      />
      <BestSellerDetailModal
        productId={bestSellerProductId}
        period={period}
        onClose={() => setBestSellerProductId(null)}
      />
      <PurchaseRequestReviewModal
        prId={reviewPrId}
        onClose={() => setReviewPrId(null)}
        onCompleted={handlePrCompleted}
      />
      <ReceiptModal paymentId={receiptPaymentId} onClose={() => setReceiptPaymentId(null)} />
    </div>
  )
}
