import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import CheckCircle2 from 'lucide-react/icons/check-circle-2'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import { BestSellerDetailModal } from '@/components/admin/BestSellerDetailModal'
import { PurchaseRequestReviewModal } from '@/components/admin/PurchaseRequestReviewModal'
import { ReceiptModal } from '@/components/kasir/ReceiptModal'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  fetchBestSellers,
  fetchFinanceSummary,
  fetchFinanceTransactions,
  fetchPurchaseRequests,
  isRequestCanceled,
  type BestSellerRow,
  type FinanceSummaryData,
  type FinanceTransactionRow,
  type PurchaseRequestsResponse,
} from '@/lib/dashboardApi'
import {
  formatNumber,
  formatRupiah,
  formatShortDateTime,
  getPeriodRange,
  type DashboardPeriod,
} from '@/lib/format'

const PERIOD_OPTIONS: readonly { id: DashboardPeriod; label: string }[] = [
  { id: 'today', label: 'Hari ini' },
  { id: '7days', label: '7 hari' },
  { id: 'this_month', label: 'Bulan ini' },
]

type DirectionFilter = 'all' | 'in' | 'out'

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const checkIcon = <CheckCircle2 className="size-4 shrink-0 text-status-success" aria-hidden="true" />

export default function AkuntanDashboard() {
  const [period, setPeriod] = useState<DashboardPeriod>('today')
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all')
  const [refreshTick, setRefreshTick] = useState(0)

  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [summary, setSummary] = useState<FinanceSummaryData | null>(null)
  const [transactions, setTransactions] = useState<FinanceTransactionRow[]>([])
  const [purchaseRequests, setPurchaseRequests] = useState<PurchaseRequestsResponse | null>(null)
  const [bestSellers, setBestSellers] = useState<BestSellerRow[]>([])

  const [reviewPrId, setReviewPrId] = useState<number | null>(null)
  const [bestSellerProductId, setBestSellerProductId] = useState<number | null>(null)
  const [receiptPaymentId, setReceiptPaymentId] = useState<number | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { dateFrom, dateTo } = getPeriodRange(period)

    setLoading(true)
    setErrorMessage(null)

    Promise.allSettled([
      fetchFinanceSummary({ date_from: dateFrom, date_to: dateTo }, controller.signal),
      fetchFinanceTransactions(
        { date_from: dateFrom, date_to: dateTo, per_page: 8 },
        controller.signal,
      ),
      fetchPurchaseRequests({ status: 'pending', per_page: 5 }, controller.signal),
      fetchBestSellers({ period, per_page: 4 }, controller.signal),
    ])
      .then((results) => {
        if (controller.signal.aborted) return

        let failedCount = 0
        let canceled = false

        const [sumRes, txRes, prRes, bestRes] = results

        if (sumRes.status === 'fulfilled') setSummary(sumRes.value)
        else if (isRequestCanceled(sumRes.reason)) canceled = true
        else failedCount++

        if (txRes.status === 'fulfilled') setTransactions(txRes.value.data)
        else if (isRequestCanceled(txRes.reason)) canceled = true
        else failedCount++

        if (prRes.status === 'fulfilled') setPurchaseRequests(prRes.value)
        else if (isRequestCanceled(prRes.reason)) canceled = true
        else failedCount++

        if (bestRes.status === 'fulfilled') setBestSellers(bestRes.value.data)
        else if (isRequestCanceled(bestRes.reason)) canceled = true
        else failedCount++

        if (!canceled && failedCount > 0) {
          setErrorMessage(
            failedCount === results.length
              ? 'Gagal memuat ringkasan keuangan. Periksa koneksi server lalu coba lagi.'
              : 'Sebagian data keuangan tidak dapat dimuat.',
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

  const filteredTransactions = useMemo(() => {
    if (directionFilter === 'all') return transactions
    return transactions.filter((tx) => tx.category.type === directionFilter)
  }, [transactions, directionFilter])

  const cashAmount = summary?.recorded_success.cash.amount ?? 0
  const qrisAmount = summary?.recorded_success.qris.amount ?? 0
  const totalMethodAmount = cashAmount + qrisAmount
  const cashPct = totalMethodAmount > 0 ? Math.round((cashAmount / totalMethodAmount) * 100) : 0
  const qrisPct = totalMethodAmount > 0 ? 100 - cashPct : 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ringkasan keuangan"
        subtitle="Pantau arus kas masuk dan keluar, komposisi metode bayar, dan persetujuan pengajuan."
        actions={
          <>
            <div
              role="group"
              aria-label="Filter periode keuangan"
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
        <div className="flex items-center gap-2 rounded-lg border border-status-success/30 bg-status-success-bg px-4 py-2.5 text-xs font-medium text-status-success">
          {checkIcon}
          <span>{actionNotice}</span>
        </div>
      ) : null}

      {/* 4-column financial ledger */}
      <section
        aria-label="Metrik keuangan"
        className="grid divide-y divide-border overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Kas masuk</p>
          {loading && !summary ? (
            <Skeleton className="mt-2.5 h-8 w-32" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-foreground">
              {formatRupiah(summary?.ledger.income ?? 0)}
            </p>
          )}
          <p className="mt-2 text-xs text-ink-muted">Penjualan dan pendapatan lain</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Kas keluar</p>
          {loading && !summary ? (
            <Skeleton className="mt-2.5 h-8 w-32" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-foreground">
              {formatRupiah(summary?.ledger.expenses ?? 0)}
            </p>
          )}
          <p className="mt-2 text-xs text-ink-muted">Belanja bahan dan operasional</p>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">Arus kas bersih</p>
            {summary ? (
              <StatusBadge
                variant={summary.net.status === 'RECORDED' ? 'success' : 'warning'}
                label={summary.net.status === 'RECORDED' ? 'Final' : 'Sementara'}
              />
            ) : null}
          </div>
          {loading && !summary ? (
            <Skeleton className="mt-2.5 h-8 w-32" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-foreground">
              {formatRupiah(summary?.ledger.known_net ?? 0)}
            </p>
          )}
          <p className="mt-2 text-xs text-ink-muted">Selisih kas masuk dan keluar</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">Purchase request</p>
          {loading && !purchaseRequests ? (
            <Skeleton className="mt-2.5 h-8 w-20" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-foreground">
              {formatNumber(purchaseRequests?.summary.pending_count ?? 0)} menunggu
            </p>
          )}
          <p className="mt-2 text-xs tabular-nums text-ink-muted">
            Estimasi {formatRupiah(purchaseRequests?.summary.pending_estimated_total ?? 0)}
          </p>
        </div>
      </section>

      {/* Asymmetrical 8 : 4 split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="overflow-hidden rounded-lg border border-border bg-card lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Buku transaksi kas</h2>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'in', label: 'Masuk' },
                    { id: 'out', label: 'Keluar' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDirectionFilter(item.id)}
                    className={
                      directionFilter === item.id
                        ? 'cursor-pointer rounded-sm bg-card px-2.5 py-1 font-medium text-foreground'
                        : 'cursor-pointer rounded-sm px-2.5 py-1 text-muted-foreground hover:text-foreground'
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <Link to="/finance" className="text-xs font-medium text-primary hover:underline">
                Lihat semua
              </Link>
            </div>
          </div>

          {loading && transactions.length === 0 ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm font-medium text-foreground">
                Belum ada mutasi kas pada periode ini
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Transaksi penjualan atau pengeluaran bahan baku akan tercatat otomatis di sini.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5">Waktu</th>
                    <th className="px-4 py-2.5">Kategori</th>
                    <th className="px-4 py-2.5">Arah</th>
                    <th className="px-4 py-2.5">Referensi</th>
                    <th className="px-5 py-2.5 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredTransactions.map((tx) => {
                    const isIn = tx.category.type === 'in'
                    return (
                      <tr key={tx.id} className="transition-colors hover:bg-secondary/35">
                        <td className="px-5 py-3 text-xs tabular-nums text-ink-muted">
                          {formatShortDateTime(tx.transacted_at)}
                        </td>
                        <td className="px-4 py-3 font-medium text-foreground">
                          {tx.category.name}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            variant={isIn ? 'success' : 'error'}
                            label={isIn ? 'Kas masuk' : 'Kas keluar'}
                          />
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                          {tx.payment?.id ? (
                            <button
                              type="button"
                              onClick={() => setReceiptPaymentId(tx.payment!.id)}
                              className="cursor-pointer font-medium text-primary hover:underline"
                            >
                              {tx.payment.reference}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td
                          className={
                            isIn
                              ? 'px-5 py-3 text-right font-semibold tabular-nums text-status-success'
                              : 'px-5 py-3 text-right font-semibold tabular-nums text-destructive'
                          }
                        >
                          {isIn ? '+' : '-'}
                          {formatRupiah(tx.amount)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="space-y-6 lg:col-span-4">
          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Komposisi metode bayar</h2>
            </div>
            <div className="space-y-4 p-5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-foreground">Tunai (Rupiah)</span>
                  <span className="font-semibold tabular-nums text-foreground">
                    {formatRupiah(cashAmount)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${cashPct}%` }} />
                </div>
                <p className="text-xs tabular-nums text-ink-muted">
                  {formatNumber(summary?.recorded_success.cash.count ?? 0)} transaksi ({cashPct}%)
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-foreground">QRIS</span>
                  <span className="font-semibold tabular-nums text-foreground">
                    {formatRupiah(qrisAmount)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-brand-accent"
                    style={{ width: `${qrisPct}%` }}
                  />
                </div>
                <p className="text-xs tabular-nums text-ink-muted">
                  {formatNumber(summary?.recorded_success.qris.count ?? 0)} transaksi ({qrisPct}%)
                </p>
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Pengajuan menunggu</h2>
              <Link
                to="/purchase-requests"
                className="text-xs font-medium text-primary hover:underline"
              >
                Tinjau
              </Link>
            </div>
            {!purchaseRequests || purchaseRequests.data.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">
                Tidak ada pengajuan pembelian yang menunggu persetujuan.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {purchaseRequests.data.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => setReviewPrId(pr.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-secondary/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium tabular-nums text-foreground">
                        {pr.request_number}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {pr.requester?.name ?? 'Gudang'} ({pr.items_count} item)
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                      {formatRupiah(pr.estimated_total)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Produk terlaris</h2>
              <Link
                to="/sales-reports?tab=best-sellers"
                className="text-xs font-medium text-primary hover:underline"
              >
                Semua
              </Link>
            </div>
            {bestSellers.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">Belum ada data penjualan produk.</p>
            ) : (
              <div className="divide-y divide-border">
                {bestSellers.map((item) =>
                  item.product?.id ? (
                    <button
                      key={item.rank}
                      type="button"
                      onClick={() => setBestSellerProductId(item.product!.id)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-secondary/40"
                    >
                      <span className="truncate text-sm text-foreground">
                        {item.product.name}
                      </span>
                      <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                        {formatNumber(item.total_quantity)} porsi
                      </span>
                    </button>
                  ) : (
                    <div
                      key={item.rank}
                      className="flex items-center justify-between gap-3 px-5 py-3"
                    >
                      <span className="truncate text-sm text-foreground">Produk</span>
                      <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                        {formatNumber(item.total_quantity)} porsi
                      </span>
                    </div>
                  ),
                )}
              </div>
            )}
          </section>
        </div>
      </div>
      <PurchaseRequestReviewModal
        prId={reviewPrId}
        onClose={() => setReviewPrId(null)}
        onCompleted={(message) => {
          setActionNotice(message)
          toast.success(message)
          triggerRefresh()
        }}
      />
      <BestSellerDetailModal
        productId={bestSellerProductId}
        period={{ period }}
        onClose={() => setBestSellerProductId(null)}
      />
      <ReceiptModal paymentId={receiptPaymentId} onClose={() => setReceiptPaymentId(null)} />
    </div>
  )
}
