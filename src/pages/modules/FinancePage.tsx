import { useCallback, useEffect, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import { KasirHistoryTab } from '@/components/kasir/KasirHistoryTab'
import { ReceiptModal } from '@/components/kasir/ReceiptModal'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { Button } from '@/components/ui/button'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import {
  fetchFinanceSummary,
  fetchFinanceTransactions,
  isRequestCanceled,
  type FinanceSummaryData,
  type FinanceTransactionRow,
} from '@/lib/dashboardApi'
import {
  formatNumber,
  formatRupiah,
  formatShortDateTime,
  getPeriodRange,
  type DashboardPeriod,
} from '@/lib/format'
import { extractApiErrorMessage } from '@/lib/kasirApi'

const FINANCE_TABS: readonly WorkspaceTabItem[] = [
  { id: 'cash', label: 'Ringkasan & transaksi kas' },
  { id: 'payments', label: 'Riwayat pembayaran' },
]

const PERIOD_OPTIONS: readonly { id: DashboardPeriod; label: string }[] = [
  { id: 'today', label: 'Hari ini' },
  { id: '7days', label: '7 hari' },
  { id: 'this_month', label: 'Bulan ini' },
]

type DirectionFilter = 'all' | 'in' | 'out'

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />

export default function FinancePage() {
  const [activeTab, setActiveTab] = useUrlTab(FINANCE_TABS)
  const [period, setPeriod] = useState<DashboardPeriod>('this_month')
  const [direction, setDirection] = useState<DirectionFilter>('all')
  const [refreshTick, setRefreshTick] = useState(0)

  const [cashLoading, setCashLoading] = useState(true)
  const [paymentsLoading, setPaymentsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [summary, setSummary] = useState<FinanceSummaryData | null>(null)
  const [transactions, setTransactions] = useState<FinanceTransactionRow[]>([])
  const [receiptPaymentId, setReceiptPaymentId] = useState<number | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    if (activeTab !== 'cash') return
    const controller = new AbortController()
    const { dateFrom, dateTo } = getPeriodRange(period)
    setCashLoading(true)
    setErrorMessage(null)

    Promise.all([
      fetchFinanceSummary({ date_from: dateFrom, date_to: dateTo }, controller.signal),
      fetchFinanceTransactions(
        {
          date_from: dateFrom,
          date_to: dateTo,
          direction: direction === 'all' ? undefined : direction,
          per_page: 30,
        },
        controller.signal,
      ),
    ])
      .then(([sumData, txRes]) => {
        if (controller.signal.aborted) return
        setSummary(sumData)
        setTransactions(txRes.data)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat ringkasan keuangan.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCashLoading(false)
      })

    return () => controller.abort()
  }, [activeTab, period, direction, refreshTick])

  const isBusy = activeTab === 'cash' ? cashLoading : paymentsLoading

  return (
    <div className="space-y-6">
      <PageHeader
        title="Keuangan"
        subtitle="Ringkasan arus kas, daftar transaksi kas, dan riwayat pembayaran."
        actions={
          <>
            {activeTab === 'cash' ? (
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
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isBusy}
              onClick={triggerRefresh}
              className="h-8 cursor-pointer gap-1.5 rounded-lg border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
            >
              <span className={isBusy ? 'inline-flex animate-spin' : 'inline-flex'}>
                <RefreshCw className="size-3.5" aria-hidden="true" />
              </span>
              <span>Muat ulang</span>
            </Button>
          </>
        }
      />

      <WorkspaceTabs
        tabs={FINANCE_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab keuangan"
      />

      {activeTab === 'cash' ? (
        <div
          role="tabpanel"
          id="tabpanel-cash"
          aria-labelledby="tab-cash"
          className="space-y-5"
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

          <section
            aria-label="Ringkasan arus kas"
            className="grid divide-y divide-border overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
          >
            <div className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Pemasukan kas</p>
              {cashLoading && !summary ? (
                <Skeleton className="mt-2 h-8 w-28" />
              ) : (
                <p className="mt-1.5 text-2xl font-semibold tabular-nums text-status-success">
                  {formatRupiah(summary?.ledger.income ?? 0)}
                </p>
              )}
              <p className="mt-1.5 text-xs tabular-nums text-ink-muted">
                Penjualan bruto {formatRupiah(summary?.ledger.linked_gross_income ?? 0)}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Pengeluaran kas</p>
              {cashLoading && !summary ? (
                <Skeleton className="mt-2 h-8 w-28" />
              ) : (
                <p className="mt-1.5 text-2xl font-semibold tabular-nums text-destructive">
                  {formatRupiah(summary?.ledger.expenses ?? 0)}
                </p>
              )}
              <p className="mt-1.5 text-xs tabular-nums text-ink-muted">
                Biaya penyedia {formatRupiah(summary?.ledger.recorded_provider_fee_expense ?? 0)}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Arus kas bersih</p>
              {cashLoading && !summary ? (
                <Skeleton className="mt-2 h-8 w-28" />
              ) : (
                <p className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
                  {formatRupiah(summary?.ledger.known_net ?? 0)}
                </p>
              )}
              <p className="mt-1.5 text-xs text-ink-muted">
                Status:{' '}
                {summary?.net.status === 'PROVISIONAL' ? 'Provisional (QRIS fee pending)' : 'Tercatat'}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-muted-foreground">Penjualan diterima</p>
              {cashLoading && !summary ? (
                <Skeleton className="mt-2 h-8 w-28" />
              ) : (
                <p className="mt-1.5 text-2xl font-semibold tabular-nums text-primary">
                  {formatRupiah(summary?.accepted_sales.total.amount ?? 0)}
                </p>
              )}
              <p className="mt-1.5 text-xs tabular-nums text-ink-muted">
                Tunai {formatNumber(summary?.accepted_sales.cash.count ?? 0)} • QRIS{' '}
                {formatNumber(summary?.accepted_sales.qris.count ?? 0)}
              </p>
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">
                Mutasi kas ({transactions.length})
              </h2>
              <div
                role="group"
                aria-label="Filter arah kas"
                className="inline-flex items-center rounded-lg border border-border bg-secondary/60 p-0.5"
              >
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'in', label: 'Kas masuk' },
                    { id: 'out', label: 'Kas keluar' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDirection(item.id)}
                    aria-pressed={direction === item.id}
                    className={
                      direction === item.id
                        ? 'cursor-pointer rounded-md bg-card px-3 py-1 text-xs font-semibold text-primary shadow-xs'
                        : 'cursor-pointer rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground'
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {cashLoading && transactions.length === 0 ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : transactions.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                Belum ada mutasi kas tercatat pada periode ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5">Kategori</th>
                      <th className="px-4 py-2.5">Tipe</th>
                      <th className="px-4 py-2.5">Referensi</th>
                      <th className="px-4 py-2.5 text-right">Nominal</th>
                      <th className="px-5 py-2.5 text-right">Waktu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {transactions.map((tx) => {
                      const isIncome = tx.category.type === 'in'
                      return (
                        <tr key={tx.id} className="hover:bg-secondary/35">
                          <td className="px-5 py-3 font-medium text-foreground">
                            {tx.category.name}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge
                              variant={isIncome ? 'success' : 'error'}
                              label={isIncome ? 'Masuk' : 'Keluar'}
                            />
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                            {tx.payment?.reference ?? tx.link_kind ?? '—'}
                          </td>
                          <td
                            className={
                              isIncome
                                ? 'px-4 py-3 text-right font-semibold tabular-nums text-status-success'
                                : 'px-4 py-3 text-right font-semibold tabular-nums text-destructive'
                            }
                          >
                            {isIncome ? '+' : '-'}
                            {formatRupiah(tx.amount)}
                          </td>
                          <td className="px-5 py-3 text-right text-xs tabular-nums text-ink-muted">
                            {formatShortDateTime(tx.transacted_at)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}

      {activeTab === 'payments' ? (
        <KasirHistoryTab
          refreshTick={refreshTick}
          onOpenReceipt={setReceiptPaymentId}
          onLoadingChange={setPaymentsLoading}
        />
      ) : null}

      <ReceiptModal paymentId={receiptPaymentId} onClose={() => setReceiptPaymentId(null)} />
    </div>
  )
}
