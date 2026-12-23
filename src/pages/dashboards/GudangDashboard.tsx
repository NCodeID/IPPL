import { useCallback, useEffect, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import Plus from 'lucide-react/icons/plus'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import Trash2 from 'lucide-react/icons/trash-2'
import X from 'lucide-react/icons/x'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge, type StatusBadgeVariant } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import {
  adjustIngredientStock,
  createPurchaseRequest,
  fetchIngredients,
  fetchPurchaseRequestDetail,
  fetchSettlementDetail,
  fetchSettlementList,
  submitPurchaseRequestSettlement,
  type IngredientItem,
  type PurchaseRequestDetail,
  type SettlementDetail,
  type SettlementListItem,
} from '@/lib/adminApi'
import {
  fetchPurchaseRequests,
  isRequestCanceled,
  type PurchaseRequestRow,
} from '@/lib/dashboardApi'
import { formatNumber, formatRupiah, formatShortDateTime } from '@/lib/format'

const GUDANG_TABS: readonly WorkspaceTabItem[] = [
  { id: 'purchase-requests', label: 'Purchase Request' },
  { id: 'settlements', label: 'Settlement Pembelian' },
  { id: 'ingredients', label: 'Stok Bahan Baku' },
]

type PrStatusFilter = 'all' | 'pending' | 'approved' | 'rejected'
type SettlementStatusFilter = 'all' | 'pending_settlement' | 'completed'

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
  const [settlementFilter, setSettlementFilter] = useState<SettlementStatusFilter>('all')
  const [refreshTick, setRefreshTick] = useState(0)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [requests, setRequests] = useState<PurchaseRequestRow[]>([])
  const [selectedPrId, setSelectedPrId] = useState<number | null>(null)
  const [prDetail, setPrDetail] = useState<PurchaseRequestDetail | null>(null)
  const [prDetailLoading, setPrDetailLoading] = useState(false)

  const [settlements, setSettlements] = useState<SettlementListItem[]>([])
  const [selectedSettlementId, setSelectedSettlementId] = useState<number | null>(null)
  const [settlementDetail, setSettlementDetail] = useState<SettlementDetail | null>(null)
  const [settlementDetailLoading, setSettlementDetailLoading] = useState(false)

  const [ingredients, setIngredients] = useState<IngredientItem[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [stockBusy, setStockBusy] = useState(false)

  // Create PR modal
  const [createPrOpen, setCreatePrOpen] = useState(false)
  const [prNote, setPrNote] = useState('')
  const [prRows, setPrRows] = useState<{ ingredient_id: number; estimated_quantity: string; estimated_price: string }[]>([])
  const [prSaving, setPrSaving] = useState(false)

  // Submit settlement modal
  const [submitSettleOpen, setSubmitSettleOpen] = useState(false)
  const [settleNote, setSettleNote] = useState('')
  const [settleRows, setSettleRows] = useState<{ id: number; name: string; actual_quantity: string; actual_price: string }[]>([])
  const [settleSaving, setSettleSaving] = useState(false)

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
        : activeTab === 'settlements'
          ? fetchSettlementList({ status: settlementFilter, per_page: 25 }, controller.signal).then(
              (res) => {
                if (controller.signal.aborted) return
                setSettlements(res.data)
                setSelectedSettlementId((prev) =>
                  prev && res.data.some((s) => s.id === prev) ? prev : (res.data[0]?.id ?? null),
                )
              },
            )
          : fetchIngredients({ per_page: 100 }, controller.signal).then((res) => {
              if (!controller.signal.aborted) setIngredients(res.data)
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
  }, [activeTab, prFilter, settlementFilter, refreshTick])

  useEffect(() => {
    if (activeTab !== 'purchase-requests' || selectedPrId === null) {
      setPrDetail(null)
      return
    }
    const controller = new AbortController()
    setPrDetailLoading(true)

    fetchPurchaseRequestDetail(selectedPrId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) setPrDetail(detail)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setPrDetail(null)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPrDetailLoading(false)
      })

    return () => controller.abort()
  }, [activeTab, selectedPrId, refreshTick])

  useEffect(() => {
    if (activeTab !== 'settlements' || selectedSettlementId === null) {
      setSettlementDetail(null)
      return
    }
    const controller = new AbortController()
    setSettlementDetailLoading(true)

    fetchSettlementDetail(selectedSettlementId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) setSettlementDetail(detail)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setSettlementDetail(null)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSettlementDetailLoading(false)
      })

    return () => controller.abort()
  }, [activeTab, selectedSettlementId, refreshTick])

  const openCreatePr = async () => {
    setCreatePrOpen(true)
    setErrorMessage(null)
    try {
      const ingRes = ingredients.length > 0 ? { data: ingredients } : await fetchIngredients({ per_page: 100 })
      setIngredients(ingRes.data)
      if (prRows.length === 0 && ingRes.data.length > 0) {
        const first = ingRes.data[0]
        setPrRows([
          {
            ingredient_id: first.id,
            estimated_quantity: '1',
            estimated_price: String(first.unit_cost),
          },
        ])
      }
    } catch {
      setErrorMessage('Gagal memuat daftar bahan baku.')
    }
  }

  const handleCreatePr = async (event: React.FormEvent) => {
    event.preventDefault()
    if (prSaving || prRows.length === 0) return
    setPrSaving(true)
    setErrorMessage(null)
    setNotice(null)
    try {
      const items = prRows.map((r) => ({
        ingredient_id: r.ingredient_id,
        estimated_quantity: Number.parseFloat(r.estimated_quantity) || 1,
        estimated_price: Number.parseInt(r.estimated_price, 10) || 0,
      }))
      const res = await createPurchaseRequest({
        ...(prNote.trim() ? { note: prNote.trim() } : {}),
        items,
      })
      setNotice(`${res.message} (${res.data.request_number})`)
      setCreatePrOpen(false)
      setPrNote('')
      setPrRows([])
      triggerRefresh()
    } catch {
      setErrorMessage('Gagal membuat purchase request.')
    } finally {
      setPrSaving(false)
    }
  }

  const openSubmitSettlement = (detail: PurchaseRequestDetail) => {
    setSettleNote(detail.note ?? '')
    setSettleRows(
      detail.items.map((item) => ({
        id: item.id,
        name: item.ingredient?.name ?? 'Bahan',
        actual_quantity: String(item.actual_quantity ?? item.estimated_quantity),
        actual_price: String(item.actual_price ?? item.estimated_price),
      })),
    )
    setSubmitSettleOpen(true)
  }

  const handleSubmitSettlement = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!prDetail || settleSaving) return
    setSettleSaving(true)
    setErrorMessage(null)
    setNotice(null)
    try {
      const res = await submitPurchaseRequestSettlement(prDetail.id, {
        ...(settleNote.trim() ? { note: settleNote.trim() } : {}),
        items: settleRows.map((r) => ({
          id: r.id,
          actual_quantity: Number.parseFloat(r.actual_quantity) || 0,
          actual_price: Number.parseInt(r.actual_price, 10) || 0,
        })),
      })
      setNotice(res.message)
      setSubmitSettleOpen(false)
      triggerRefresh()
    } catch {
      setErrorMessage('Gagal mengirim realisasi settlement.')
    } finally {
      setSettleSaving(false)
    }
  }

  const handleAdjustStock = async (ing: IngredientItem, delta: number) => {
    if (stockBusy) return
    setStockBusy(true)
    setErrorMessage(null)
    try {
      const res = await adjustIngredientStock(ing.id, delta)
      setIngredients((prev) => prev.map((item) => (item.id === ing.id ? res.data : item)))
    } catch {
      setErrorMessage('Gagal menyesuaikan stok bahan baku.')
    } finally {
      setStockBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operasional gudang"
        subtitle="Pantau pengajuan pembelian bahan baku dan rincian penyelesaian settlement."
        actions={
          <>
            {activeTab === 'purchase-requests' ? (
              <Button
                type="button"
                size="sm"
                onClick={() => void openCreatePr()}
                className="h-8 cursor-pointer gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Buat PR</span>
              </Button>
            ) : null}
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
        tabs={GUDANG_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Workspace gudang"
      />

      {notice ? (
        <div className="rounded-lg border border-status-success/30 bg-status-success-bg px-4 py-2.5 text-xs font-medium text-status-success">
          {notice}
        </div>
      ) : null}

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
            {prDetailLoading ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : prDetail ? (
              <div className="space-y-4 p-5 text-sm">
                <dl className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted-foreground">Nomor</dt>
                    <dd className="flex items-center gap-2 font-semibold tabular-nums text-foreground">
                      <span>{prDetail.request_number}</span>
                      <StatusBadge
                        variant={PR_STATUS_META[prDetail.status].variant}
                        label={PR_STATUS_META[prDetail.status].label}
                      />
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Pemohon</dt>
                    <dd className="text-foreground">{prDetail.requester?.name ?? '—'}</dd>
                  </div>
                  {prDetail.approver ? (
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Penyetuju</dt>
                      <dd className="text-foreground">{prDetail.approver.name}</dd>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Dibuat</dt>
                    <dd className="text-xs tabular-nums text-ink-muted">
                      {formatShortDateTime(prDetail.created_at)}
                    </dd>
                  </div>
                  {prDetail.approved_at ? (
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Diproses pada</dt>
                      <dd className="text-xs tabular-nums text-ink-muted">
                        {formatShortDateTime(prDetail.approved_at)}
                      </dd>
                    </div>
                  ) : null}
                  {prDetail.note ? (
                    <div className="rounded-md bg-secondary/45 px-3 py-2 text-xs">
                      <span className="text-muted-foreground">Catatan: </span>
                      <span className="text-foreground">{prDetail.note}</span>
                    </div>
                  ) : null}
                </dl>

                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-secondary/45 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Bahan baku</th>
                        <th className="px-2 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {prDetail.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-3 py-2 font-medium text-foreground">
                            {item.ingredient?.name ?? 'Bahan'}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                            {formatNumber(item.estimated_quantity)}{' '}
                            {item.ingredient?.unit_code ?? item.ingredient?.unit ?? ''}
                          </td>
                          <td className="px-3 py-2 text-right font-medium tabular-nums text-foreground">
                            {formatRupiah(item.estimated_subtotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t border-border bg-secondary/30">
                      <tr>
                        <td colSpan={2} className="px-3 py-2 font-semibold text-foreground">
                          Total estimasi
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-foreground">
                          {formatRupiah(prDetail.estimated_total)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {prDetail.status === 'approved' ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => openSubmitSettlement(prDetail)}
                    className="h-9 w-full cursor-pointer rounded-md bg-primary text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                  >
                    Input Realisasi / Settlement
                  </Button>
                ) : null}
              </div>
            ) : (
              <p className="p-6 text-sm text-muted-foreground">
                Pilih satu pengajuan di sebelah kiri untuk melihat rincian item.
              </p>
            )}
          </section>
        </div>
      ) : null}

      {activeTab === 'settlements' ? (
        <div
          role="tabpanel"
          id="tabpanel-settlements"
          aria-labelledby="tab-settlements"
          className="grid gap-6 lg:grid-cols-12"
        >
          <section className="flex min-h-[320px] flex-col overflow-hidden rounded-lg border border-border bg-card lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">
                Daftar Settlement Pembelian
              </h2>
              <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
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
                    className={
                      settlementFilter === item.id
                        ? 'cursor-pointer rounded-sm bg-card px-2.5 py-1 font-medium text-foreground'
                        : 'cursor-pointer rounded-sm px-2.5 py-1 text-muted-foreground hover:text-foreground'
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {loading && settlements.length === 0 ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : settlements.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">
                Belum ada settlement pembelian pada filter ini.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {settlements.map((item) => {
                  const isSelected = item.id === selectedSettlementId
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedSettlementId(item.id)}
                      className={
                        isSelected
                          ? 'flex w-full cursor-pointer items-center justify-between gap-4 bg-secondary/75 px-5 py-3.5 text-left transition-colors'
                          : 'flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-secondary/40'
                      }
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold tabular-nums text-foreground">
                            {item.request_number}
                          </span>
                          <StatusBadge
                            variant={item.status === 'completed' ? 'success' : 'warning'}
                            label={item.status === 'completed' ? 'Selesai' : 'Menunggu'}
                          />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {item.requester?.name ?? 'Gudang'} • {item.difference_label}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                        {formatRupiah(item.actual_total)}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-lg border border-border bg-card lg:col-span-5">
            <div className="border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Detail settlement</h2>
            </div>
            {settlementDetailLoading ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : settlementDetail ? (
              <div className="space-y-4 p-5 text-sm">
                <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-secondary/35 p-3 text-xs">
                  <div>
                    <p className="text-muted-foreground">Estimasi</p>
                    <p className="mt-0.5 font-semibold tabular-nums text-foreground">
                      {formatRupiah(settlementDetail.reconciliation.estimated_total)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Aktual</p>
                    <p className="mt-0.5 font-semibold tabular-nums text-foreground">
                      {formatRupiah(settlementDetail.reconciliation.actual_total)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Selisih</p>
                    <p className="mt-0.5 font-semibold tabular-nums text-primary">
                      {settlementDetail.reconciliation.difference_label}
                    </p>
                  </div>
                </div>

                <dl className="space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Nomor</dt>
                    <dd className="font-semibold tabular-nums text-foreground">
                      {settlementDetail.request_number}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Pemohon</dt>
                    <dd className="text-foreground">{settlementDetail.requester?.name ?? '—'}</dd>
                  </div>
                  {settlementDetail.approver ? (
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Penyetuju</dt>
                      <dd className="text-foreground">{settlementDetail.approver.name}</dd>
                    </div>
                  ) : null}
                </dl>

                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-secondary/45 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Bahan baku</th>
                        <th className="px-2 py-2 text-right">Est.</th>
                        <th className="px-3 py-2 text-right">Aktual</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {settlementDetail.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-3 py-2 font-medium text-foreground">
                            {item.ingredient?.name ?? 'Bahan'}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                            {formatRupiah(item.estimated_subtotal)}
                          </td>
                          <td className="px-3 py-2 text-right font-medium tabular-nums text-foreground">
                            {item.actual_subtotal !== null
                              ? formatRupiah(item.actual_subtotal)
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <p className="p-6 text-sm text-muted-foreground">
                Pilih satu settlement di sebelah kiri untuk melihat rincian rekonsiliasi.
              </p>
            )}
          </section>
        </div>
      ) : null}

      {activeTab === 'ingredients' ? (
        <section
          role="tabpanel"
          id="tabpanel-ingredients"
          aria-labelledby="tab-ingredients"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Stok Bahan Baku</h2>
          </div>
          {loading && ingredients.length === 0 ? (
            <div className="space-y-2 p-5">
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5">Bahan</th>
                    <th className="px-4 py-2.5 text-right">Harga/satuan</th>
                    <th className="px-4 py-2.5 text-right">Stok</th>
                    <th className="px-5 py-2.5 text-right">Penyesuaian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {ingredients.map((ing) => (
                    <tr key={ing.id} className="hover:bg-secondary/35">
                      <td className="px-5 py-3 font-medium text-foreground">{ing.name}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {formatRupiah(ing.unit_cost)} / {ing.unit?.code ?? ''}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                        {formatNumber(ing.stock)} {ing.unit?.code ?? ''}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={stockBusy}
                            onClick={() => void handleAdjustStock(ing, -1)}
                            className="h-7 cursor-pointer px-2 text-xs"
                          >
                            -1
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={stockBusy}
                            onClick={() => void handleAdjustStock(ing, 1)}
                            className="h-7 cursor-pointer px-2 text-xs"
                          >
                            +1
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {createPrOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !prSaving && setCreatePrOpen(false)}
        >
          <form
            onSubmit={handleCreatePr}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-xl border border-border bg-card p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">Buat Purchase Request</h2>
              <button
                type="button"
                onClick={() => setCreatePrOpen(false)}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-secondary"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {prRows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={row.ingredient_id}
                    onChange={(e) => {
                      const id = Number(e.target.value)
                      const ing = ingredients.find((i) => i.id === id)
                      setPrRows((prev) =>
                        prev.map((r, i) =>
                          i === idx
                            ? {
                                ...r,
                                ingredient_id: id,
                                estimated_price: ing ? String(ing.unit_cost) : r.estimated_price,
                              }
                            : r,
                        ),
                      )
                    }}
                    className="h-8 flex-1 rounded-md border border-input bg-card px-2 text-xs"
                  >
                    {ingredients.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name} ({ing.unit?.code ?? ''})
                      </option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={row.estimated_quantity}
                    onChange={(e) =>
                      setPrRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, estimated_quantity: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Qty"
                    className="h-8 w-20 bg-card text-xs"
                  />
                  <Input
                    type="number"
                    min={0}
                    value={row.estimated_price}
                    onChange={(e) =>
                      setPrRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, estimated_price: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Harga"
                    className="h-8 w-24 bg-card text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setPrRows((prev) => prev.filter((_, i) => i !== idx))}
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-status-error-bg hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={ingredients.length === 0}
                onClick={() =>
                  setPrRows((prev) => [
                    ...prev,
                    {
                      ingredient_id: ingredients[0]?.id ?? 0,
                      estimated_quantity: '1',
                      estimated_price: String(ingredients[0]?.unit_cost ?? 0),
                    },
                  ])
                }
                className="h-8 cursor-pointer gap-1 text-xs"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Tambah item</span>
              </Button>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Catatan (opsional)</Label>
              <Input
                value={prNote}
                onChange={(e) => setPrNote(e.target.value)}
                placeholder="cth. Restock mingguan dapur"
                className="h-9 bg-card text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreatePrOpen(false)}
                className="h-9 cursor-pointer px-4 text-xs"
              >
                Batal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={prSaving || prRows.length === 0}
                className="h-9 cursor-pointer bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                {prSaving ? 'Mengirim...' : 'Kirim PR'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {submitSettleOpen && prDetail ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !settleSaving && setSubmitSettleOpen(false)}
        >
          <form
            onSubmit={handleSubmitSettlement}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-xl border border-border bg-card p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">
                Input Realisasi — {prDetail.request_number}
              </h2>
              <button
                type="button"
                onClick={() => setSubmitSettleOpen(false)}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-secondary"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {settleRows.map((row, idx) => (
                <div key={row.id} className="flex items-center gap-2 text-xs">
                  <span className="flex-1 truncate font-medium text-foreground">{row.name}</span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={row.actual_quantity}
                    onChange={(e) =>
                      setSettleRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, actual_quantity: e.target.value } : r,
                        ),
                      )
                    }
                    className="h-8 w-20 bg-card text-xs"
                  />
                  <Input
                    type="number"
                    min={0}
                    value={row.actual_price}
                    onChange={(e) =>
                      setSettleRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, actual_price: e.target.value } : r,
                        ),
                      )
                    }
                    className="h-8 w-24 bg-card text-xs"
                  />
                </div>
              ))}
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Catatan nota (opsional)</Label>
              <Input
                value={settleNote}
                onChange={(e) => setSettleNote(e.target.value)}
                className="h-9 bg-card text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSubmitSettleOpen(false)}
                className="h-9 cursor-pointer px-4 text-xs"
              >
                Batal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={settleSaving}
                className="h-9 cursor-pointer bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                {settleSaving ? 'Mengirim...' : 'Kirim Settlement'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  )
}
