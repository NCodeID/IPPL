import { useCallback, useEffect, useMemo, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import Clock from 'lucide-react/icons/clock'
import RefreshCw from 'lucide-react/icons/refresh-cw'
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
import { extractApiErrorMessage } from '@/lib/kasirApi'
import { formatShortTime } from '@/lib/format'

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const clockIcon = <Clock className="size-3.5 shrink-0" aria-hidden="true" />

export default function DapurDashboard() {
  const [tickets, setTickets] = useState<KitchenOrderTicket[]>([])
  const [loading, setLoading] = useState(true)
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    fetchKitchenOrders({ per_page: 50 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setTickets(res.data)
          setLastUpdatedAt(new Date())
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

  const pendingTickets = useMemo(
    () => tickets.filter((ticket) => ticket.status === 'pending'),
    [tickets],
  )
  const cookingTickets = useMemo(
    () => tickets.filter((ticket) => ticket.status === 'cooking'),
    [tickets],
  )

  async function handleAccept(orderId: number) {
    setBusyOrderId(orderId)
    setErrorMessage(null)
    try {
      await acceptKitchenOrder(orderId)
      triggerRefresh()
    } catch (err) {
      setErrorMessage(
        extractApiErrorMessage(err, 'Gagal menerima pesanan. Muat ulang antrean lalu coba lagi.'),
      )
    } finally {
      setBusyOrderId(null)
    }
  }

  async function handleReady(orderId: number) {
    setBusyOrderId(orderId)
    setErrorMessage(null)
    try {
      await markKitchenOrderReady(orderId)
      triggerRefresh()
    } catch (err) {
      setErrorMessage(
        extractApiErrorMessage(
          err,
          'Gagal menandai pesanan siap. Muat ulang antrean lalu coba lagi.',
        ),
      )
    } finally {
      setBusyOrderId(null)
    }
  }

  const renderTicketCard = (
    ticket: KitchenOrderTicket,
    actionLabel: string,
    onAction: () => void,
  ) => {
    const isBusy = busyOrderId === ticket.id
    return (
      <article
        key={ticket.id}
        className="space-y-3 rounded-md border border-border bg-background/50 p-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-semibold tabular-nums text-foreground">
              {ticket.order_number}
            </p>
            <p className="text-xs text-muted-foreground">
              {ticket.table ? `Meja ${ticket.table.number}` : 'Takeaway'} — {ticket.customer_name}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs tabular-nums text-ink-muted">
            {clockIcon}
            {formatShortTime(ticket.created_at)}
          </span>
        </div>

        <ul className="space-y-1 border-t border-border pt-2.5 text-sm">
          {ticket.items.map((item, idx) => (
            <li key={`${ticket.id}-${idx}`} className="flex justify-between gap-2">
              <span className="text-foreground">{item.product.name ?? 'Menu'}</span>
              <span className="font-semibold tabular-nums text-primary">{item.quantity}x</span>
            </li>
          ))}
        </ul>

        {ticket.note ? (
          <p className="rounded-sm bg-status-warning-bg px-2.5 py-1.5 text-xs text-status-warning">
            Catatan: {ticket.note}
          </p>
        ) : null}

        <Button
          type="button"
          size="sm"
          disabled={isBusy}
          onClick={onAction}
          className="h-9 w-full cursor-pointer rounded-md bg-primary text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
        >
          {isBusy ? 'Memproses…' : actionLabel}
        </Button>
      </article>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Antrean dapur"
        subtitle="Terima pesanan baru dan tandai hidangan yang sudah siap disajikan."
        actions={
          <>
            <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium tabular-nums text-primary">
              {tickets.length} pesanan aktif
            </span>
            {lastUpdatedAt ? (
              <span className="hidden text-xs tabular-nums text-muted-foreground sm:inline">
                {lastUpdatedAt.toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            ) : null}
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

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="flex min-h-[380px] flex-col overflow-hidden rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between bg-primary px-4 py-3 text-primary-foreground">
            <h2 className="text-sm font-semibold">Pesanan masuk</h2>
            <span className="rounded-full bg-sidebar-accent px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-mint">
              {pendingTickets.length}
            </span>
          </div>
          {loading && tickets.length === 0 ? (
            <div className="space-y-3 p-4">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : pendingTickets.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <p className="text-sm font-medium text-foreground">Tidak ada pesanan masuk</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Pesanan baru dari kasir atau runner akan tampil otomatis di kolom ini.
              </p>
            </div>
          ) : (
            <div className="space-y-3 p-4">
              {pendingTickets.map((ticket) =>
                renderTicketCard(ticket, 'Mulai masak', () => void handleAccept(ticket.id)),
              )}
            </div>
          )}
        </section>

        <section className="flex min-h-[380px] flex-col overflow-hidden rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between bg-status-warning px-4 py-3 text-white">
            <h2 className="text-sm font-semibold">Sedang dimasak</h2>
            <span className="rounded-full bg-black/15 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-white">
              {cookingTickets.length}
            </span>
          </div>
          {loading && tickets.length === 0 ? (
            <div className="space-y-3 p-4">
              <Skeleton className="h-28 w-full" />
            </div>
          ) : cookingTickets.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <p className="text-sm font-medium text-foreground">Belum ada yang dimasak</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Klik &ldquo;Mulai masak&rdquo; pada pesanan masuk untuk memindahkannya ke sini.
              </p>
            </div>
          ) : (
            <div className="space-y-3 p-4">
              {cookingTickets.map((ticket) =>
                renderTicketCard(ticket, 'Tandai siap', () => void handleReady(ticket.id)),
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
