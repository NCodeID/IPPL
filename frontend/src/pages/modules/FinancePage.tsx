import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import Plus from 'lucide-react/icons/plus'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import { KasirHistoryTab } from '@/components/kasir/KasirHistoryTab'
import { ReceiptModal } from '@/components/kasir/ReceiptModal'
import { PageHeader } from '@/components/PageHeader'
import { PeriodFilter } from '@/components/PeriodFilter'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { getUserRole } from '@/lib/rbac'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import { createCashTransaction, fetchCashCategories, type CashCategoryItem } from '@/lib/adminApi'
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
  type ReportPeriod,
} from '@/lib/format'
import { extractApiErrorMessage } from '@/lib/kasirApi'

const FINANCE_TABS: readonly WorkspaceTabItem[] = [
  { id: 'cash', label: 'Ringkasan & transaksi kas' },
  { id: 'payments', label: 'Riwayat pembayaran' },
]

type DirectionFilter = 'all' | 'in' | 'out'

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />

export default function FinancePage() {
  const [activeTab, setActiveTab] = useUrlTab(FINANCE_TABS)
  const [period, setPeriod] = useState<ReportPeriod>({ period: 'this_month' })
  const [direction, setDirection] = useState<DirectionFilter>('all')
  const [refreshTick, setRefreshTick] = useState(0)
  // Mencatat kas hanya Akuntan (UC-19); Admin hanya melihat.
  const { user } = useAuth()
  const canRecordCash = getUserRole(user) === 'akuntan'

  const [cashLoading, setCashLoading] = useState(true)
  const [paymentsLoading, setPaymentsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [summary, setSummary] = useState<FinanceSummaryData | null>(null)
  const [transactions, setTransactions] = useState<FinanceTransactionRow[]>([])
  const [receiptPaymentId, setReceiptPaymentId] = useState<number | null>(null)

  const [cashModalOpen, setCashModalOpen] = useState(false)
  const [cashCategories, setCashCategories] = useState<CashCategoryItem[]>([])
  const [cashCatId, setCashCatId] = useState<number | ''>('')
  const [cashAmount, setCashAmount] = useState('')
  const [cashDesc, setCashDesc] = useState('')
  const [cashDate, setCashDate] = useState('')
  const [cashSaving, setCashSaving] = useState(false)
  const [cashNotice, setCashNotice] = useState<string | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  const openCashModal = useCallback(async () => {
    setCashModalOpen(true)
    setErrorMessage(null)
    try {
      const cats = await fetchCashCategories()
      setCashCategories(cats)
      if (cats.length > 0 && cashCatId === '') setCashCatId(cats[0].id)
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat kategori kas.'))
    }
  }, [cashCatId])

  const handleCreateCash = async (event: React.FormEvent) => {
    event.preventDefault()
    if (cashSaving || !cashCatId) return
    const amountNum = Number.parseInt(cashAmount.replace(/\D/g, ''), 10)
    if (Number.isNaN(amountNum) || amountNum < 1) {
      setErrorMessage('Nominal transaksi kas harus minimal Rp 1.')
      return
    }
    setCashSaving(true)
    setErrorMessage(null)
    setCashNotice(null)
    try {
      const res = await createCashTransaction({
        cash_category_id: Number(cashCatId),
        amount: amountNum,
        description: cashDesc.trim(),
        // Kosong berarti waktu penyimpanan.
        ...(cashDate
          ? { transacted_at: `${cashDate}T${new Date().toTimeString().slice(0, 8)}` }
          : {}),
      })
      setCashNotice(res.message)
      toast.success(res.message)
      setCashAmount('')
      setCashDesc('')
      setCashDate('')
      setCashModalOpen(false)
      triggerRefresh()
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Gagal mencatat transaksi kas.')
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setCashSaving(false)
    }
  }

  useEffect(() => {
    if (activeTab !== 'cash') return
    const controller = new AbortController()
    const { dateFrom, dateTo } =
      period.period === 'custom'
        ? { dateFrom: period.start_date, dateTo: period.end_date }
        : getPeriodRange(period.period)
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
              <>
                {canRecordCash ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void openCashModal()}
                    className="h-8 cursor-pointer gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Catat Transaksi</span>
                  </Button>
                ) : null}
                <PeriodFilter label="Filter periode keuangan" value={period} onChange={setPeriod} />
              </>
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

      {cashNotice ? (
        <div className="rounded-lg border border-status-success/30 bg-status-success-bg px-4 py-2.5 text-xs font-medium text-status-success">
          {cashNotice}
        </div>
      ) : null}

      {activeTab === 'cash' ? (
        <div role="tabpanel" id="tabpanel-cash" aria-labelledby="tab-cash" className="space-y-5">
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
                {summary?.net.status === 'PROVISIONAL'
                  ? 'Provisional (QRIS fee pending)'
                  : 'Tercatat'}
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
                      <th className="px-4 py-2.5">Keterangan</th>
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
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {tx.description ?? '—'}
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

      <Dialog
        open={cashModalOpen}
        onOpenChange={(open) => {
          if (!open && !cashSaving) setCashModalOpen(false)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Catat Transaksi Kas</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateCash} className="space-y-4">
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">Kategori kas</Label>
                <Select
                  value={cashCatId ? String(cashCatId) : undefined}
                  onValueChange={(val) => setCashCatId(Number(val))}
                >
                  <SelectTrigger className="h-9 w-full bg-card text-sm">
                    <SelectValue placeholder="Pilih kategori kas" />
                  </SelectTrigger>
                  <SelectContent>
                    {cashCategories.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.type === 'in' ? '[Masuk] ' : '[Keluar] '}
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Nominal (Rp)</Label>
                <Input
                  required
                  type="number"
                  min={1}
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                  placeholder="cth. 150000"
                  className="h-9 bg-card text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Keterangan</Label>
                <Input
                  required
                  value={cashDesc}
                  onChange={(e) => setCashDesc(e.target.value)}
                  placeholder="cth. Pembelian gas LPG dapur"
                  className="h-9 bg-card text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cash-date" className="text-xs">
                  Tanggal (kosongkan untuk hari ini)
                </Label>
                <Input
                  id="cash-date"
                  type="date"
                  value={cashDate}
                  onChange={(e) => setCashDate(e.target.value)}
                  className="h-9 bg-card text-sm"
                />
              </div>
            </div>
            {errorMessage ? (
              <p role="alert" className="text-xs text-destructive">
                {errorMessage}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCashModalOpen(false)}
                className="h-9 cursor-pointer px-4 text-xs"
              >
                Batal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={cashSaving}
                className="h-9 cursor-pointer bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                {cashSaving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
