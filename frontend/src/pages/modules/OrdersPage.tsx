import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import Pencil from 'lucide-react/icons/pencil'
import Plus from 'lucide-react/icons/plus'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import Trash2 from 'lucide-react/icons/trash-2'
import { EditDialog } from '@/components/EditDialog'
import { OrderDetailModal } from '@/components/kasir/OrderDetailModal'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import { createTable, deleteTable, updateTable } from '@/lib/adminApi'
import {
  fetchCashierCheckout,
  fetchOrderMonitor,
  fetchTables,
  isRequestCanceled,
  type CashierCheckoutResponse,
  type OrderMonitorRow,
  type TableItem,
} from '@/lib/dashboardApi'
import { formatNumber, formatRupiah, formatShortTime } from '@/lib/format'
import { extractApiErrorMessage } from '@/lib/kasirApi'
import { getOrderStatusMeta } from '@/lib/orderStatus'
import { matchesSearch } from '@/lib/search'

const ORDERS_TABS: readonly WorkspaceTabItem[] = [
  { id: 'monitor', label: 'Monitor pesanan' },
  { id: 'tables', label: 'Kelola meja' },
]

type MonitorStatusFilter = 'all' | 'pending' | 'cooking' | 'ready' | 'served' | 'completed'

const STATUS_FILTERS: readonly { id: MonitorStatusFilter; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'pending', label: 'Menunggu' },
  { id: 'cooking', label: 'Dimasak' },
  { id: 'ready', label: 'Siap antar' },
  { id: 'served', label: 'Siap bayar' },
  { id: 'completed', label: 'Selesai' },
]

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />

export default function OrdersPage() {
  const [activeTab, setActiveTab] = useUrlTab(ORDERS_TABS)
  const [refreshTick, setRefreshTick] = useState(0)

  const [statusFilter, setStatusFilter] = useState<MonitorStatusFilter>('all')
  const [monitorLoading, setMonitorLoading] = useState(true)
  const [monitorError, setMonitorError] = useState<string | null>(null)
  const [unpaidData, setUnpaidData] = useState<CashierCheckoutResponse | null>(null)
  const [completedOrders, setCompletedOrders] = useState<OrderMonitorRow[]>([])

  const [detailOrderId, setDetailOrderId] = useState<number | null>(null)
  const [orderSearch, setOrderSearch] = useState('')
  const [tableSearch, setTableSearch] = useState('')

  const [tables, setTables] = useState<TableItem[]>([])
  const [tablesLoading, setTablesLoading] = useState(false)
  const [newTableNumber, setNewTableNumber] = useState('')
  const [newTableCapacity, setNewTableCapacity] = useState('4')
  const [tableBusy, setTableBusy] = useState(false)
  const [tableNotice, setTableNotice] = useState<string | null>(null)
  const [tableError, setTableError] = useState<string | null>(null)
  const [confirmDeleteTable, setConfirmDeleteTable] = useState<TableItem | null>(null)
  const [editingTable, setEditingTable] = useState<TableItem | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    if (activeTab !== 'monitor') return
    const controller = new AbortController()
    setMonitorLoading(true)
    setMonitorError(null)

    const load =
      statusFilter === 'completed'
        ? fetchOrderMonitor({ status: 'completed', per_page: 50 }, controller.signal).then(
            (res) => {
              if (!controller.signal.aborted) setCompletedOrders(res.data)
            },
          )
        : fetchCashierCheckout({ view: 'all_unpaid', per_page: 50 }, controller.signal).then(
            (res) => {
              if (!controller.signal.aborted) setUnpaidData(res)
            },
          )

    load
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setMonitorError(extractApiErrorMessage(err, 'Gagal memuat daftar pesanan aktif.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setMonitorLoading(false)
      })

    return () => controller.abort()
  }, [activeTab, statusFilter, refreshTick])

  useEffect(() => {
    if (activeTab !== 'tables') return
    const controller = new AbortController()
    setTablesLoading(true)
    setTableError(null)
    fetchTables({ per_page: 100, include_inactive: 1 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setTables(res.data)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setTableError(extractApiErrorMessage(err, 'Gagal memuat daftar meja.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTablesLoading(false)
      })
    return () => controller.abort()
  }, [activeTab, refreshTick])

  // Silent 15-second sync for the order monitor while visible and no detail modal is open.
  useEffect(() => {
    if (activeTab !== 'monitor') return
    const timer = window.setInterval(() => {
      if (document.hidden || detailOrderId !== null) return
      triggerRefresh()
    }, 15_000)

    return () => window.clearInterval(timer)
  }, [activeTab, detailOrderId, triggerRefresh])

  const handleCreateTable = async (event: React.FormEvent) => {
    event.preventDefault()
    if (tableBusy) return
    const num = Number.parseInt(newTableNumber, 10)
    const cap = Number.parseInt(newTableCapacity, 10)
    if (!num || num < 1 || !cap || cap < 1) return
    setTableBusy(true)
    setTableError(null)
    setTableNotice(null)
    try {
      const res = await createTable({ number: num, capacity: cap })
      setTableNotice(res.message)
      toast.success(res.message)
      setNewTableNumber('')
      triggerRefresh()
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Gagal menambahkan meja.')
      setTableError(msg)
      toast.error(msg)
    } finally {
      setTableBusy(false)
    }
  }

  const handleUpdateTableCapacity = async (table: TableItem, delta: number) => {
    const nextCap = Math.max(1, table.capacity + delta)
    if (tableBusy || nextCap === table.capacity) return
    setTableBusy(true)
    setTableError(null)
    try {
      const res = await updateTable(table.id, { capacity: nextCap })
      setTables((prev) => prev.map((t) => (t.id === table.id ? res.data : t)))
    } catch (err) {
      setTableError(extractApiErrorMessage(err, 'Gagal memperbarui kapasitas meja.'))
    } finally {
      setTableBusy(false)
    }
  }

  const handleDeleteTable = async (table: TableItem) => {
    if (tableBusy) return
    setTableBusy(true)
    setTableError(null)
    setTableNotice(null)
    try {
      const res = await deleteTable(table.id)
      setTableNotice(res.message)
      toast.success(res.message)
      triggerRefresh()
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Gagal menghapus meja.')
      setTableError(msg)
      toast.error(msg)
    } finally {
      setTableBusy(false)
    }
  }

  const filteredOrders = useMemo(() => {
    const rows = unpaidData?.data ?? []
    return rows.filter(
      (row) =>
        (statusFilter === 'all' || row.status === statusFilter) &&
        matchesSearch(
          orderSearch,
          row.order_number,
          row.customer_name,
          row.table ? `meja ${row.table.number}` : 'takeaway',
        ),
    )
  }, [unpaidData, statusFilter, orderSearch])

  const visibleCompleted = completedOrders.filter((order) =>
    matchesSearch(
      orderSearch,
      order.order_number,
      order.customer_name,
      order.table_number === null ? 'takeaway' : `meja ${order.table_number}`,
    ),
  )
  const visibleTables = tables.filter((t) => matchesSearch(tableSearch, `meja ${t.number}`))

  const isBusy = activeTab === 'monitor' ? monitorLoading : tablesLoading

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pesanan & Meja"
        subtitle="Pantau antrean pesanan aktif dan kelola meja restoran."
        actions={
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
        }
      />

      <WorkspaceTabs
        tabs={ORDERS_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab pesanan dan meja"
      />

      {activeTab === 'monitor' ? (
        <div
          role="tabpanel"
          id="tabpanel-monitor"
          aria-labelledby="tab-monitor"
          className="space-y-4"
        >
          {monitorError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-sm text-destructive"
            >
              <div className="flex items-center gap-2">
                {alertIcon}
                <span>{monitorError}</span>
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
            aria-label="Ringkasan pesanan aktif"
            className="grid divide-y divide-border overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0"
          >
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Total belum lunas</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {formatNumber(unpaidData?.summary.all_unpaid.count ?? 0)}
              </p>
              <p className="mt-1 text-xs tabular-nums text-ink-muted">
                Estimasi {formatRupiah(unpaidData?.summary.all_unpaid.preview_total ?? 0)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Siap bayar</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-status-success">
                {formatNumber(unpaidData?.summary.served.count ?? 0)}
              </p>
              <p className="mt-1 text-xs tabular-nums text-ink-muted">
                Estimasi {formatRupiah(unpaidData?.summary.served.preview_total ?? 0)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Siap diproses kasir</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-primary">
                {formatNumber(unpaidData?.summary.ready_to_initiate.count ?? 0)}
              </p>
              <p className="mt-1 text-xs tabular-nums text-ink-muted">
                Estimasi {formatRupiah(unpaidData?.summary.ready_to_initiate.preview_total ?? 0)}
              </p>
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">
                Antrean pesanan aktif ({filteredOrders.length})
              </h2>
              <Input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Cari no. order, pelanggan, atau meja..."
                aria-label="Cari pesanan"
                className="h-9 max-w-xs bg-card text-sm"
              />
              <div
                role="group"
                aria-label="Filter status pesanan"
                className="inline-flex flex-wrap items-center rounded-lg border border-border bg-secondary/60 p-0.5"
              >
                {STATUS_FILTERS.map((filter) => {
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

            {monitorLoading && !unpaidData ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : statusFilter === 'completed' ? (
              visibleCompleted.length === 0 ? (
                <div className="px-5 py-12 text-center text-sm text-muted-foreground">
                  Belum ada pesanan selesai.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                      <tr>
                        <th className="px-5 py-2.5">Order</th>
                        <th className="px-4 py-2.5">Tipe &amp; Meja</th>
                        <th className="px-4 py-2.5">Pelanggan</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Waktu</th>
                        <th className="px-5 py-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {visibleCompleted.map((order) => (
                        <tr key={order.id} className="transition-colors hover:bg-secondary/35">
                          <td className="px-5 py-3 font-semibold tabular-nums text-foreground">
                            {order.order_number}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {order.table_number !== null
                              ? `Meja ${order.table_number}`
                              : 'Takeaway'}
                          </td>
                          <td className="px-4 py-3 text-foreground">{order.customer_name}</td>
                          <td className="px-4 py-3">
                            <StatusBadge variant="success" label="Selesai" />
                          </td>
                          <td className="px-4 py-3 text-right text-xs tabular-nums text-ink-muted">
                            {formatShortTime(order.created_at)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setDetailOrderId(order.id)}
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
              )
            ) : filteredOrders.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                Tidak ada pesanan aktif sesuai filter saat ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5">No. Order</th>
                      <th className="px-4 py-2.5">Meja / Tipe</th>
                      <th className="px-4 py-2.5">Pelanggan</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Estimasi</th>
                      <th className="px-4 py-2.5 text-right">Masuk</th>
                      <th className="px-5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredOrders.map((order) => {
                      const statusMeta = getOrderStatusMeta(order.status)
                      return (
                        <tr key={order.id} className="hover:bg-secondary/35">
                          <td className="px-5 py-3 font-medium tabular-nums text-foreground">
                            {order.order_number}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {order.table ? `Meja ${order.table.number}` : 'Takeaway'}
                          </td>
                          <td className="px-4 py-3 text-foreground">
                            {order.customer_name ?? '—'}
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
        </div>
      ) : null}

      {activeTab === 'tables' ? (
        <section
          role="tabpanel"
          id="tabpanel-tables"
          aria-labelledby="tab-tables"
          className="space-y-4"
        >
          {tableNotice ? (
            <div className="rounded-lg border border-status-success/30 bg-status-success-bg px-4 py-2.5 text-xs font-medium text-status-success">
              {tableNotice}
            </div>
          ) : null}
          {tableError ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-xs text-destructive"
            >
              {tableError}
            </div>
          ) : null}

          <Input
            type="search"
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
            placeholder="Cari nomor meja..."
            aria-label="Cari meja"
            className="h-9 max-w-xs bg-card text-sm"
          />

          <form
            onSubmit={handleCreateTable}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-4"
          >
            <Input
              required
              type="number"
              min={1}
              value={newTableNumber}
              onChange={(e) => setNewTableNumber(e.target.value)}
              placeholder="Nomor meja (cth. 7)"
              aria-label="Nomor meja baru"
              className="h-9 w-40 bg-card text-sm"
            />
            <Input
              required
              type="number"
              min={1}
              max={50}
              value={newTableCapacity}
              onChange={(e) => setNewTableCapacity(e.target.value)}
              placeholder="Kapasitas"
              aria-label="Kapasitas meja baru"
              className="h-9 w-28 bg-card text-sm"
            />
            <Button
              type="submit"
              size="sm"
              disabled={tableBusy || !newTableNumber}
              className="h-9 cursor-pointer gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Tambah Meja</span>
            </Button>
          </form>

          <div className="overflow-hidden rounded-lg border border-border bg-card">
            {tablesLoading && tables.length === 0 ? (
              <div className="space-y-2 p-5">
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5">Meja</th>
                      <th className="px-4 py-2.5">Kapasitas</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visibleTables.map((t) => (
                      <tr key={t.id} className="hover:bg-secondary/35">
                        <td className="px-5 py-3 font-semibold tabular-nums text-foreground">
                          Meja {t.number}
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums text-foreground">
                          {t.capacity} orang
                        </td>
                        <td className="px-4 py-3">
                          {t.is_active ? (
                            <StatusBadge
                              variant={t.status === 'available' ? 'success' : 'warning'}
                              label={t.status === 'available' ? 'Tersedia' : 'Terisi'}
                            />
                          ) : (
                            <StatusBadge variant="neutral" label="Nonaktif" />
                          )}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={tableBusy}
                              onClick={() => void handleUpdateTableCapacity(t, -1)}
                              className="h-7 cursor-pointer px-2 text-xs"
                            >
                              -1
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={tableBusy}
                              onClick={() => void handleUpdateTableCapacity(t, 1)}
                              className="h-7 cursor-pointer px-2 text-xs"
                            >
                              +1
                            </Button>
                            <button
                              type="button"
                              disabled={tableBusy}
                              onClick={() => setEditingTable(t)}
                              aria-label={`Ubah meja ${t.number}`}
                              className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground"
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={tableBusy}
                              onClick={() => setConfirmDeleteTable(t)}
                              aria-label={`Hapus meja ${t.number}`}
                              className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-card text-muted-foreground hover:bg-status-error-bg hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      ) : null}

      <OrderDetailModal orderId={detailOrderId} onClose={() => setDetailOrderId(null)} />

      {editingTable ? (
        <EditDialog
          title={`Ubah Meja ${editingTable.number}`}
          onClose={() => setEditingTable(null)}
          fields={[
            {
              key: 'number',
              label: 'Nomor meja',
              value: String(editingTable.number),
              type: 'number',
              required: true,
              min: 1,
            },
            {
              key: 'capacity',
              label: 'Kapasitas (orang)',
              value: String(editingTable.capacity),
              type: 'number',
              required: true,
              min: 1,
              max: 50,
            },
            {
              key: 'is_active',
              label: 'Meja aktif',
              value: editingTable.is_active,
              type: 'checkbox',
            },
          ]}
          onSave={async (values) => {
            const res = await updateTable(editingTable.id, {
              number: Number(values.number),
              capacity: Number(values.capacity),
              is_active: values.is_active === true,
            })
            triggerRefresh()
            return res.message
          }}
        />
      ) : null}

      <AlertDialog
        open={confirmDeleteTable !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteTable(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus Meja {confirmDeleteTable?.number}?</AlertDialogTitle>
            <AlertDialogDescription>
              Meja yang memiliki riwayat pesanan akan dinonaktifkan; meja tanpa riwayat akan dihapus
              permanen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (confirmDeleteTable) void handleDeleteTable(confirmDeleteTable)
                setConfirmDeleteTable(null)
              }}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
