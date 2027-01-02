import { useCallback, useEffect, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import CheckCircle2 from 'lucide-react/icons/check-circle-2'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import Search from 'lucide-react/icons/search'
import { PurchaseRequestReviewModal } from '@/components/admin/PurchaseRequestReviewModal'
import { SettlementReviewModal } from '@/components/admin/SettlementReviewModal'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/AuthContext'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import { fetchSettlementList, type SettlementListResponse } from '@/lib/adminApi'
import {
  fetchPurchaseRequests,
  isRequestCanceled,
  type PurchaseRequestsResponse,
} from '@/lib/dashboardApi'
import { getUserRole } from '@/lib/rbac'
import { formatNumber, formatRupiah, formatShortDateTime } from '@/lib/format'
import { getPrStatusMeta } from '@/lib/prStatus'
import { extractApiErrorMessage } from '@/lib/kasirApi'

const PURCHASE_TABS: readonly WorkspaceTabItem[] = [
  { id: 'requests', label: 'Purchase request' },
  { id: 'settlements', label: 'Settlement' },
]

type PrFilter = 'all' | 'pending' | 'approved' | 'rejected'
type SettlementFilter = 'all' | 'pending_settlement' | 'completed'

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const checkIcon = <CheckCircle2 className="size-4 shrink-0 text-status-success" aria-hidden="true" />
const searchIcon = <Search className="size-4 text-muted-foreground" aria-hidden="true" />

export default function PurchaseRequestsPage() {
  // Admin hanya melihat; keputusan PR dan settlement milik Akuntan (UC-16, UC-17).
  const { user } = useAuth()
  const canDecide = getUserRole(user) === 'akuntan'
  const [activeTab, setActiveTab] = useUrlTab(PURCHASE_TABS)
  const [refreshTick, setRefreshTick] = useState(0)

  const [prFilter, setPrFilter] = useState<PrFilter>('all')
  const [settlementFilter, setSettlementFilter] = useState<SettlementFilter>('all')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')

  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null)

  const [prData, setPrData] = useState<PurchaseRequestsResponse | null>(null)
  const [settlementData, setSettlementData] = useState<SettlementListResponse | null>(null)

  const [reviewPrId, setReviewPrId] = useState<number | null>(null)
  const [reviewSettlementId, setReviewSettlementId] = useState<number | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    const load = async () => {
      if (activeTab === 'requests') {
        const res = await fetchPurchaseRequests(
          {
            status: prFilter,
            search: debouncedSearch || undefined,
            per_page: 25,
          },
          controller.signal,
        )
        if (!controller.signal.aborted) setPrData(res)
      } else {
        const res = await fetchSettlementList(
          {
            status: settlementFilter,
            search: debouncedSearch || undefined,
            per_page: 25,
          },
          controller.signal,
        )
        if (!controller.signal.aborted) setSettlementData(res)
      }
    }

    load()
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat data pengadaan.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [activeTab, prFilter, settlementFilter, debouncedSearch, refreshTick])

  const handleActionCompleted = useCallback(
    (message: string) => {
      setNoticeMessage(message)
      triggerRefresh()
    },
    [triggerRefresh],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Request"
        subtitle={
          canDecide
            ? 'Tinjau pengajuan pembelian bahan baku dan verifikasi penyelesaian settlement.'
            : 'Pantau pengajuan pembelian bahan baku dan penyelesaian settlement.'
        }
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
        tabs={PURCHASE_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab purchase request"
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

      {noticeMessage ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-success/30 bg-status-success-bg px-4 py-3 text-sm">
          <div className="flex items-center gap-2.5">
            {checkIcon}
            <span className="font-medium text-foreground">{noticeMessage}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setNoticeMessage(null)}
            className="h-7 cursor-pointer rounded-md border-border bg-card px-2.5 text-xs font-medium text-foreground"
          >
            Tutup
          </Button>
        </div>
      ) : null}

      {activeTab === 'requests' ? (
        <div
          role="tabpanel"
          id="tabpanel-requests"
          aria-labelledby="tab-requests"
          className="space-y-5"
        >
          <section
            aria-label="Ringkasan purchase request"
            className="grid divide-y divide-border overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
          >
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Menunggu persetujuan</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-status-warning">
                {formatNumber(prData?.summary.pending_count ?? 0)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Disetujui bulan ini</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-status-success">
                {formatNumber(prData?.summary.approved_this_month ?? 0)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Ditolak bulan ini</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-destructive">
                {formatNumber(prData?.summary.rejected_this_month ?? 0)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Total estimasi pending</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {formatRupiah(prData?.summary.pending_estimated_total ?? 0)}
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
                  placeholder="Cari no. PR atau pemohon..."
                  aria-label="Cari purchase request"
                  className="h-8 bg-card pl-9 text-xs"
                />
              </div>

              <div
                role="group"
                aria-label="Filter status PR"
                className="inline-flex flex-wrap items-center rounded-lg border border-border bg-secondary/60 p-0.5"
              >
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'pending', label: 'Menunggu' },
                    { id: 'approved', label: 'Disetujui' },
                    { id: 'rejected', label: 'Ditolak' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPrFilter(item.id)}
                    aria-pressed={prFilter === item.id}
                    className={
                      prFilter === item.id
                        ? 'cursor-pointer rounded-md bg-card px-3 py-1 text-xs font-semibold text-primary shadow-xs'
                        : 'cursor-pointer rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground'
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {loading && !prData ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : !prData || prData.data.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                Belum ada purchase request sesuai filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5">No. PR</th>
                      <th className="px-4 py-2.5">Pemohon</th>
                      <th className="px-4 py-2.5">Item</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Estimasi</th>
                      <th className="px-4 py-2.5 text-right">Dibuat</th>
                      <th className="px-5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {prData.data.map((pr) => {
                      const meta = getPrStatusMeta(pr.status)
                      return (
                        <tr key={pr.id} className="hover:bg-secondary/35">
                          <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                            {pr.request_number}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {pr.requester?.name ?? 'Gudang'}
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                            {pr.items_count} item
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge variant={meta.variant} label={meta.label} />
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                            {formatRupiah(pr.estimated_total)}
                          </td>
                          <td className="px-4 py-3 text-right text-xs tabular-nums text-ink-muted">
                            {formatShortDateTime(pr.created_at)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <Button
                              type="button"
                              variant={pr.status === 'pending' ? 'default' : 'outline'}
                              size="sm"
                              onClick={() => setReviewPrId(pr.id)}
                              className={
                                pr.status === 'pending'
                                  ? 'h-7 cursor-pointer rounded bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-brand-hover'
                                  : 'h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-secondary'
                              }
                            >
                              {canDecide && pr.status === 'pending' ? 'Tinjau' : 'Detail'}
                            </Button>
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

      {activeTab === 'settlements' ? (
        <div
          role="tabpanel"
          id="tabpanel-settlements"
          aria-labelledby="tab-settlements"
          className="space-y-5"
        >
          <section
            aria-label="Ringkasan settlement"
            className="grid divide-y divide-border overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
          >
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Menunggu settlement</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-status-warning">
                {formatNumber(settlementData?.summary.pending_settlement_count ?? 0)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Selesai bulan ini</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-status-success">
                {formatNumber(settlementData?.summary.completed_this_month ?? 0)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Ada selisih</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {formatNumber(settlementData?.summary.with_difference_count ?? 0)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Total aktual bulan ini</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {formatRupiah(settlementData?.summary.total_actual_this_month ?? 0)}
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
                  placeholder="Cari no. PR atau pemohon..."
                  aria-label="Cari settlement"
                  className="h-8 bg-card pl-9 text-xs"
                />
              </div>

              <div
                role="group"
                aria-label="Filter status settlement"
                className="inline-flex items-center rounded-lg border border-border bg-secondary/60 p-0.5"
              >
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'pending_settlement', label: 'Menunggu' },
                    { id: 'completed', label: 'Selesai' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSettlementFilter(item.id)}
                    aria-pressed={settlementFilter === item.id}
                    className={
                      settlementFilter === item.id
                        ? 'cursor-pointer rounded-md bg-card px-3 py-1 text-xs font-semibold text-primary shadow-xs'
                        : 'cursor-pointer rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground'
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {loading && !settlementData ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : !settlementData || settlementData.data.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                Belum ada data settlement sesuai filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5">No. PR</th>
                      <th className="px-4 py-2.5">Pemohon</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Estimasi</th>
                      <th className="px-4 py-2.5 text-right">Aktual</th>
                      <th className="px-4 py-2.5 text-right">Selisih</th>
                      <th className="px-5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {settlementData.data.map((row) => (
                      <tr key={row.id} className="hover:bg-secondary/35">
                        <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                          {row.request_number}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {row.requester?.name ?? 'Gudang'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            variant={row.status === 'completed' ? 'success' : 'warning'}
                            label={row.status === 'completed' ? 'Selesai' : 'Menunggu'}
                          />
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                          {formatRupiah(row.estimated_total)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                          {formatRupiah(row.actual_total)}
                        </td>
                        <td className="px-4 py-3 text-right text-xs font-medium tabular-nums">
                          <span
                            className={
                              row.difference < 0 ? 'text-destructive' : 'text-status-success'
                            }
                          >
                            {row.difference_label} {formatRupiah(Math.abs(row.difference))}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Button
                            type="button"
                            variant={row.status === 'pending_settlement' ? 'default' : 'outline'}
                            size="sm"
                            onClick={() => setReviewSettlementId(row.id)}
                            className={
                              row.status === 'pending_settlement'
                                ? 'h-7 cursor-pointer rounded bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-brand-hover'
                                : 'h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-secondary'
                            }
                          >
                            {canDecide && row.status === 'pending_settlement' ? 'Verifikasi' : 'Detail'}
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
      ) : null}

      <PurchaseRequestReviewModal
        prId={reviewPrId}
        onClose={() => setReviewPrId(null)}
        onCompleted={handleActionCompleted}
      />
      <SettlementReviewModal
        prId={reviewSettlementId}
        onClose={() => setReviewSettlementId(null)}
        onCompleted={handleActionCompleted}
      />
    </div>
  )
}
