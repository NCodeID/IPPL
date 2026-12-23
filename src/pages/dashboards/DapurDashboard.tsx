import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import CheckCircle2 from 'lucide-react/icons/check-circle-2'
import Clock from 'lucide-react/icons/clock'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import Utensils from 'lucide-react/icons/utensils'
import X from 'lucide-react/icons/x'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { Button } from '@/components/ui/button'
import {
  acceptKitchenOrder,
  fetchKitchenOrders,
  isRequestCanceled,
  markKitchenOrderReady,
  type KitchenOrderTicket,
} from '@/lib/dashboardApi'

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const clockIcon = <Clock className="size-3.5 shrink-0" aria-hidden="true" />

type StatusFilter = 'all' | 'pending' | 'cooking'
type ChannelFilter = 'all' | 'dine_in' | 'takeaway'

const OVERDUE_SECONDS = 15 * 60

function getElapsedSeconds(createdAt: string | null, nowMs: number): number {
  if (!createdAt) return 0
  const ts = Date.parse(createdAt)
  if (Number.isNaN(ts)) return 0
  return Math.max(0, Math.floor((nowMs - ts) / 1000))
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export default function DapurDashboard() {
  const [tickets, setTickets] = useState<KitchenOrderTicket[]>([])
  const [loading, setLoading] = useState(true)
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all')
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null)
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({})

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  // Live 1-second kitchen clock & ticket elapsed timers
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    fetchKitchenOrders({ per_page: 50 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setTickets(res.data)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage('Gagal memuat antrean dapur dari server.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [refreshTick])

  useEffect(() => {
    if (!autoRefresh) return
    const timer = window.setInterval(() => {
      if (document.hidden || busyOrderId !== null) return
      triggerRefresh()
    }, 15_000)

    return () => window.clearInterval(timer)
  }, [autoRefresh, busyOrderId, triggerRefresh])

  const pendingCount = useMemo(
    () => tickets.filter((t) => t.status === 'pending').length,
    [tickets],
  )
  const cookingCount = useMemo(
    () => tickets.filter((t) => t.status === 'cooking').length,
    [tickets],
  )

  const prepSummary = useMemo(() => {
    const map = new Map<
      number,
      { productId: number; name: string; totalQty: number; pendingQty: number; cookingQty: number }
    >()
    for (const ticket of tickets) {
      for (const item of ticket.items) {
        const pid = item.product.id
        const existing = map.get(pid) ?? {
          productId: pid,
          name: item.product.name ?? 'Menu',
          totalQty: 0,
          pendingQty: 0,
          cookingQty: 0,
        }
        existing.totalQty += item.quantity
        if (ticket.status === 'pending') existing.pendingQty += item.quantity
        else if (ticket.status === 'cooking') existing.cookingQty += item.quantity
        map.set(pid, existing)
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty)
  }, [tickets])

  const totalPortions = useMemo(
    () => prepSummary.reduce((sum, item) => sum + item.totalQty, 0),
    [prepSummary],
  )

  const selectedProductName = useMemo(
    () => prepSummary.find((p) => p.productId === selectedProductId)?.name ?? null,
    [prepSummary, selectedProductId],
  )

  const filteredTickets = useMemo(() => {
    return tickets.filter((ticket) => {
      if (statusFilter !== 'all' && ticket.status !== statusFilter) return false
      if (channelFilter !== 'all' && ticket.order_type !== channelFilter) return false
      if (
        selectedProductId !== null &&
        !ticket.items.some((item) => item.product.id === selectedProductId)
      ) {
        return false
      }
      return true
    })
  }, [tickets, statusFilter, channelFilter, selectedProductId])

  const toggleItemChecked = (key: string) => {
    setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  async function handleAccept(ticket: KitchenOrderTicket) {
    setBusyOrderId(ticket.id)
    setErrorMessage(null)
    try {
      await acceptKitchenOrder(ticket.id)
      toast.success(`${ticket.order_number} mulai dimasak.`)
      triggerRefresh()
    } catch {
      const msg = 'Gagal menerima pesanan. Muat ulang antrean lalu coba lagi.'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setBusyOrderId(null)
    }
  }

  async function handleReady(ticket: KitchenOrderTicket) {
    setBusyOrderId(ticket.id)
    setErrorMessage(null)
    try {
      await markKitchenOrderReady(ticket.id)
      setCheckedItems((prev) => {
        const next = { ...prev }
        for (const key of Object.keys(next)) {
          if (key.startsWith(`${ticket.id}-`)) delete next[key]
        }
        return next
      })
      toast.success(`${ticket.order_number} siap disajikan.`)
      triggerRefresh()
    } catch {
      const msg = 'Gagal menandai pesanan siap. Muat ulang antrean lalu coba lagi.'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setBusyOrderId(null)
    }
  }

  const clockLabel = new Date(nowMs).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })

  return (
    <div className="space-y-5">
      <PageHeader
        title="Antrean dapur"
        subtitle="Pantau tiket masuk sesuai urutan, tandai porsi yang selesai, lalu kirim ke runner."
        actions={
          <>
            <span className="hidden rounded-lg border border-border bg-card px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-foreground sm:inline-flex">
              {clockLabel}
            </span>
            <button
              type="button"
              onClick={() => setAutoRefresh((prev) => !prev)}
              aria-pressed={autoRefresh}
              className={
                autoRefresh
                  ? 'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary/30 bg-secondary px-2.5 text-xs font-medium text-primary'
                  : 'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground'
              }
            >
              <span
                className={
                  autoRefresh
                    ? 'size-2 animate-pulse rounded-full bg-status-success'
                    : 'size-2 rounded-full bg-muted-foreground/40'
                }
              />
              <span>Auto 15d</span>
            </button>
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

      {/* KDS Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
            {(
              [
                { id: 'all', label: `Semua (${tickets.length})` },
                { id: 'pending', label: `Baru (${pendingCount})` },
                { id: 'cooking', label: `Dimasak (${cookingCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={
                  statusFilter === tab.id
                    ? 'cursor-pointer rounded-sm bg-primary px-2.5 py-1 font-semibold text-primary-foreground'
                    : 'cursor-pointer rounded-sm px-2.5 py-1 font-medium text-muted-foreground hover:text-foreground'
                }
              >
                {tab.label}
              </button>
            ))}
          </div>

          {selectedProductId !== null && selectedProductName ? (
            <button
              type="button"
              onClick={() => setSelectedProductId(null)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-primary/30 bg-secondary px-2.5 py-1 text-xs font-medium text-primary hover:bg-secondary/80"
            >
              <span>Menu: {selectedProductName}</span>
              <X className="size-3" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'dine_in', label: 'Dine-in' },
              { id: 'takeaway', label: 'Takeaway' },
            ] as const
          ).map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setChannelFilter(ch.id)}
              className={
                channelFilter === ch.id
                  ? 'cursor-pointer rounded-sm bg-card px-2.5 py-1 font-semibold text-foreground shadow-xs'
                  : 'cursor-pointer rounded-sm px-2.5 py-1 font-medium text-muted-foreground hover:text-foreground'
              }
            >
              {ch.label}
            </button>
          ))}
        </div>
      </div>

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

      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Left/Center: FIFO Ticket Grid */}
        <section className="lg:col-span-9">
          {loading && tickets.length === 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <Skeleton className="h-56 w-full" />
              <Skeleton className="h-56 w-full" />
              <Skeleton className="h-56 w-full" />
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-border bg-card p-10 text-center">
              <div className="flex size-12 items-center justify-center rounded-full bg-secondary text-primary">
                <Utensils className="size-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-base font-semibold text-foreground">
                Dapur bersih — belum ada pesanan aktif
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                Pesanan baru dari kasir atau runner akan masuk otomatis setiap 15 detik.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredTickets.map((ticket) => {
                const isBusy = busyOrderId === ticket.id
                const isCooking = ticket.status === 'cooking'
                const elapsed = getElapsedSeconds(ticket.created_at, nowMs)
                const isOverdue = elapsed >= OVERDUE_SECONDS

                const headerBg = isOverdue
                  ? 'bg-[#B91C1C] text-white'
                  : isCooking
                    ? 'bg-[#B45309] text-white'
                    : 'bg-primary text-primary-foreground'

                const statusLabel = isOverdue ? 'Terlambat' : isCooking ? 'Dimasak' : 'Baru'

                const doneCount = isCooking
                  ? ticket.items.filter(
                      (item, idx) => checkedItems[`${ticket.id}-${item.product.id ?? idx}`],
                    ).length
                  : 0

                return (
                  <article
                    key={ticket.id}
                    className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs"
                  >
                    <header className={`${headerBg} px-4 py-3`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-bold tracking-tight">
                          {ticket.table ? `Meja ${ticket.table.number}` : 'Takeaway'}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-black/20 px-2 py-0.5 font-mono text-xs font-bold tabular-nums">
                          {clockIcon}
                          {formatElapsed(elapsed)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-xs opacity-90">
                        <span className="truncate tabular-nums">
                          {ticket.order_number} · {ticket.customer_name}
                        </span>
                        <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                          {statusLabel}
                        </span>
                      </div>
                    </header>

                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div className="space-y-2.5">
                        {isCooking ? (
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span>Ketuk menu selesai</span>
                            <span className="font-semibold tabular-nums text-foreground">
                              {doneCount}/{ticket.items.length} siap
                            </span>
                          </div>
                        ) : null}

                        <ul className="divide-y divide-border/70">
                          {ticket.items.map((item, idx) => {
                            const itemKey = `${ticket.id}-${item.product.id ?? idx}`
                            const isChecked = isCooking && Boolean(checkedItems[itemKey])
                            return (
                              <li key={itemKey} className="py-1.5 first:pt-0 last:pb-0">
                                {isCooking ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleItemChecked(itemKey)}
                                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded px-1 py-0.5 text-left text-sm transition-colors hover:bg-secondary/50"
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <CheckCircle2
                                        className={
                                          isChecked
                                            ? 'size-4 shrink-0 text-status-success'
                                            : 'size-4 shrink-0 text-muted-foreground/40'
                                        }
                                        aria-hidden="true"
                                      />
                                      <span
                                        className={
                                          isChecked
                                            ? 'truncate text-muted-foreground line-through'
                                            : 'truncate font-medium text-foreground'
                                        }
                                      >
                                        {item.product.name ?? 'Menu'}
                                      </span>
                                    </span>
                                    <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-xs font-bold tabular-nums text-primary">
                                      {item.quantity}x
                                    </span>
                                  </button>
                                ) : (
                                  <div className="flex items-center justify-between gap-2 text-sm">
                                    <span className="truncate font-medium text-foreground">
                                      {item.product.name ?? 'Menu'}
                                    </span>
                                    <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-xs font-bold tabular-nums text-primary">
                                      {item.quantity}x
                                    </span>
                                  </div>
                                )}
                              </li>
                            )
                          })}
                        </ul>

                        {ticket.note ? (
                          <p className="rounded-md bg-status-warning-bg px-2.5 py-1.5 text-xs font-medium text-status-warning">
                            Catatan: {ticket.note}
                          </p>
                        ) : null}
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void (isCooking ? handleReady(ticket) : handleAccept(ticket))
                        }
                        className={
                          isCooking
                            ? 'h-9 w-full cursor-pointer rounded-md bg-[#1B6B4A] text-xs font-semibold text-white hover:bg-[#15563B]'
                            : 'h-9 w-full cursor-pointer rounded-md bg-primary text-xs font-semibold text-primary-foreground hover:bg-brand-hover'
                        }
                      >
                        {isBusy
                          ? 'Memproses…'
                          : isCooking
                            ? 'Tandai Siap Antar'
                            : 'Mulai Masak'}
                      </Button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        {/* Right Rail: All-Day Prep Count (Rekap Menu) */}
        <aside className="overflow-hidden rounded-xl border border-border bg-card lg:sticky lg:top-6 lg:col-span-3">
          <div className="flex items-center justify-between border-b border-border bg-secondary/45 px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">Rekap menu</h2>
            <span className="rounded-full bg-card px-2 py-0.5 text-xs font-semibold tabular-nums text-primary">
              {totalPortions} porsi
            </span>
          </div>

          {prepSummary.length === 0 ? (
            <p className="p-4 text-xs text-muted-foreground">
              Belum ada menu yang perlu disiapkan.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {prepSummary.map((item) => {
                const active = selectedProductId === item.productId
                return (
                  <button
                    key={item.productId}
                    type="button"
                    onClick={() =>
                      setSelectedProductId((prev) =>
                        prev === item.productId ? null : item.productId,
                      )
                    }
                    className={
                      active
                        ? 'flex w-full cursor-pointer items-center justify-between gap-2 bg-secondary/80 px-4 py-2.5 text-left'
                        : 'flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-secondary/40'
                    }
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-foreground">{item.name}</p>
                      <p className="text-[11px] tabular-nums text-muted-foreground">
                        {item.pendingQty} baru · {item.cookingQty} dimasak
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold tabular-nums text-primary">
                      {item.totalQty}x
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
