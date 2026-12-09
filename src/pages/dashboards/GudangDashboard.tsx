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
  fetchPurchaseRequests,
  fetchSettlements,
  isRequestCanceled,
  type PurchaseRequestRow,
  type SettlementRow,
} from '@/lib/dashboardApi'
import { formatRupiah, formatShortDateTime } from '@/lib/format'

const GUDANG_TABS: readonly WorkspaceTabItem[] = [
  { id: 'purchase-requests', label: 'Purchase Request' },
  { id: 'settlements', label: 'Settlement Pembelian' },
]

type PrStatusFilter = 'all' | 'pending' | 'approved' | 'rejected'

const PR_STATUS_META: Record<
  PurchaseRequestRow['status'],
  { label: string; variant: StatusBadgeVariant }
> = {
  pending: { label: 'Menunggu', variant: 'warning' },
  approved: { label: 'Disetujui', variant: 'success' },
  rejected: { label: 'Ditolak', variant: 'error' },
}

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />

export default function GudangDashboard() {
  const [activeTab, setActiveTab] = useUrlTab(GUDANG_TABS)
  const [prFilter, setPrFilter] = useState<PrStatusFilter>('all')
  const [refreshTick, setRefreshTick] = useState(0)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [requests, setRequests] = useState<PurchaseRequestRow[]>([])
  const [selectedPrId, setSelectedPrId] = useState<number | null>(null)
  const [settlements, setSettlements] = useState<SettlementRow[]>([])

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    const load =
      activeTab === 'purchase-requests'
        ? fetchPurchaseRequests({ status: prFilter, per_page: 25 }, controller.signal).then(
            (res) => {
              if (controller.signal.aborted) return
              setRequests(res.data)
              setSelectedPrId((prev) =>
                prev && res.data.some((r) => r.id === prev) ? prev : (res.data[0]?.id ?? null),
              )
            },
          )
        : fetchSettlements({ per_page: 25 }, controller.signal).then((res) => {
            if (!controller.signal.aborted) setSettlements(res.data)
          })

    load
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage('Gagal memuat data gudang dari server.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [activeTab, prFilter, refreshTick])

  const selectedRequest = useMemo(
    () => requests.find((item) => item.id === selectedPrId) ?? null,
    [requests, selectedPrId],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operasional gudang"
        subtitle="Pantau pengajuan pembelian bahan baku dan status penyelesaian settlement."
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
        tabs={GUDANG_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Workspace gudang"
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

      {activeTab === 'purchase-requests' ? (
        <div
          role="tabpanel"
          id="tabpanel-purchase-requests"
          aria-labelledby="tab-purchase-requests"
          className="grid gap-6 lg:grid-cols-12"
        >
          <section className="flex min-h-[320px] flex-col overflow-hidden rounded-lg border border-border bg-card lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Daftar Purchase Request</h2>
              <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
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
                    className={
                      prFilter === item.id
                        ? 'cursor-pointer rounded-sm bg-card px-2.5 py-1 font-medium text-foreground'
                        : 'cursor-pointer rounded-sm px-2.5 py-1 text-muted-foreground hover:text-foreground'
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {loading && requests.length === 0 ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : requests.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">
                Belum ada pengajuan bahan baku pada filter ini.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {requests.map((pr) => {
                  const meta = PR_STATUS_META[pr.status]
                  const isSelected = pr.id === selectedPrId
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      onClick={() => setSelectedPrId(pr.id)}
                      className={
                        isSelected
                          ? 'flex w-full cursor-pointer items-center justify-between gap-4 bg-secondary/75 px-5 py-3.5 text-left transition-colors'
                          : 'flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-secondary/40'
                      }
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold tabular-nums text-foreground">
                            {pr.request_number}
                          </span>
                          <StatusBadge variant={meta.variant} label={meta.label} />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {pr.requester?.name ?? 'Gudang'} ({pr.items_count} item)
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                        {formatRupiah(pr.estimated_total)}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-lg border border-border bg-card lg:col-span-5">
            <div className="border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Detail pengajuan</h2>
            </div>
            {selectedRequest ? (
              <dl className="space-y-3 p-5 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Nomor</dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    {selectedRequest.request_number}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Pemohon</dt>
                  <dd className="text-foreground">{selectedRequest.requester?.name ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Jumlah item</dt>
                  <dd className="tabular-nums text-foreground">{selectedRequest.items_count}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Estimasi total</dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    {formatRupiah(selectedRequest.estimated_total)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Dibuat</dt>
                  <dd className="text-xs tabular-nums text-ink-muted">
                    {formatShortDateTime(selectedRequest.created_at)}
                  </dd>
                </div>
                {selectedRequest.note ? (
                  <div className="border-t border-border pt-3">
                    <dt className="text-xs text-muted-foreground">Catatan</dt>
                    <dd className="mt-1 text-foreground">{selectedRequest.note}</dd>
                  </div>
                ) : null}
              </dl>
            ) : (
              <p className="p-6 text-sm text-muted-foreground">
                Pilih satu pengajuan di sebelah kiri untuk melihat rincian.
              </p>
            )}
          </section>
        </div>
      ) : null}

      {activeTab === 'settlements' ? (
        <section
          role="tabpanel"
          id="tabpanel-settlements"
          aria-labelledby="tab-settlements"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Daftar Settlement Pembelian</h2>
          </div>
          {loading && settlements.length === 0 ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : settlements.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              Belum ada settlement pembelian yang perlu ditindaklanjuti.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5">No. Request</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-5 py-2.5 text-right">Estimasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {settlements.map((item) => (
                    <tr key={item.id} className="hover:bg-secondary/35">
                      <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                        {item.request_number}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          variant="neutral"
                          label={item.settlement_status ?? item.status ?? 'Menunggu'}
                        />
                      </td>
                      <td className="px-5 py-3 text-right font-medium tabular-nums text-foreground">
                        {item.estimated_total !== undefined
                          ? formatRupiah(item.estimated_total)
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </div>
  )
}
