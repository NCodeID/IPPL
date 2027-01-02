import { useEffect, useState } from 'react'
import TrendingDown from 'lucide-react/icons/trending-down'
import TrendingUp from 'lucide-react/icons/trending-up'
import X from 'lucide-react/icons/x'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { fetchBestSellerDetail, type BestSellerDetail } from '@/lib/adminApi'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { formatNumber, formatRupiah, type ReportPeriod } from '@/lib/format'
import { extractApiErrorMessage } from '@/lib/kasirApi'

interface BestSellerDetailModalProps {
  productId: number | null
  period: ReportPeriod
  onClose: () => void
}

const closeIcon = <X className="size-4" aria-hidden="true" />
const trendUpIcon = <TrendingUp className="size-3.5 shrink-0" aria-hidden="true" />
const trendDownIcon = <TrendingDown className="size-3.5 shrink-0" aria-hidden="true" />

export function BestSellerDetailModal({
  productId,
  period,
  onClose,
}: BestSellerDetailModalProps) {
  const [detail, setDetail] = useState<BestSellerDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const { period: preset, start_date, end_date } = period

  useEffect(() => {
    if (productId === null) {
      setDetail(null)
      setErrorMessage(null)
      return
    }

    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    fetchBestSellerDetail(productId, { period: preset, start_date, end_date }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setDetail(data)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat analitik produk.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [productId, preset, start_date, end_date])

  useEffect(() => {
    if (productId === null) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [productId, onClose])

  if (productId === null) return null

  const avgDelta = detail?.sales.average_daily_change_percent ?? null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bestseller-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="bestseller-modal-title" className="text-base font-semibold text-foreground">
                {detail ? detail.product.name : 'Analitik Menu'}
              </h2>
              {detail?.badge ? <StatusBadge variant="brand" label={detail.badge} /> : null}
            </div>
            {detail ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {detail.product.category ?? 'Tanpa kategori'} • Harga{' '}
                {formatRupiah(detail.product.price)}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup analitik menu"
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            {closeIcon}
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : errorMessage ? (
            <div className="rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-sm text-destructive">
              {errorMessage}
            </div>
          ) : detail ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-border bg-secondary/25 p-3">
                  <p className="text-[11px] font-medium text-muted-foreground">Terjual</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                    {formatNumber(detail.sales.total_quantity)}
                  </p>
                  <p className="text-[11px] tabular-nums text-ink-muted">
                    {detail.sales.quantity_percent}% volume
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-secondary/25 p-3">
                  <p className="text-[11px] font-medium text-muted-foreground">Pendapatan</p>
                  <p className="mt-1 text-base font-semibold tabular-nums text-foreground">
                    {formatRupiah(detail.sales.total_revenue)}
                  </p>
                  <p className="text-[11px] tabular-nums text-ink-muted">
                    {detail.sales.revenue_percent}% omzet
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-secondary/25 p-3">
                  <p className="text-[11px] font-medium text-muted-foreground">Rata-rata/hari</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                    {detail.sales.average_daily}
                  </p>
                  {avgDelta !== null ? (
                    <span
                      className={
                        avgDelta >= 0
                          ? 'inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums text-status-success'
                          : 'inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums text-destructive'
                      }
                    >
                      {avgDelta >= 0 ? trendUpIcon : trendDownIcon}
                      {avgDelta >= 0 ? '+' : ''}
                      {avgDelta}%
                    </span>
                  ) : (
                    <p className="text-[11px] text-ink-muted">porsi/hari</p>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-border p-4">
                <h3 className="text-xs font-semibold text-foreground">Profitabilitas per porsi</h3>
                <dl className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Harga Jual</dt>
                    <dd className="font-medium tabular-nums text-foreground">
                      {formatRupiah(detail.profitability.price)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">
                      HPP ({detail.profitability.cost_ratio}%)
                    </dt>
                    <dd className="font-medium tabular-nums text-foreground">
                      {formatRupiah(detail.profitability.hpp)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 text-sm font-semibold">
                    <dt className="text-foreground">Laba Kotor</dt>
                    <dd className="tabular-nums text-status-success">
                      {formatRupiah(detail.profitability.gross_profit)} (
                      {detail.profitability.margin_percent}%)
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-lg border border-border p-4">
                <h3 className="text-xs font-semibold text-foreground">Distribusi jam sibuk</h3>
                <div className="mt-3 space-y-2.5">
                  {detail.peak_hours.map((slot) => (
                    <div key={slot.slot} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">{slot.label}</span>
                        <span className="font-medium tabular-nums text-foreground">
                          {formatNumber(slot.quantity)} porsi ({slot.percent}%)
                        </span>
                      </div>
                      <div
                        className="h-2 overflow-hidden rounded-full bg-secondary"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-primary transition-[width] duration-300"
                          style={{ width: `${Math.min(100, Math.max(0, slot.percent))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>

        <div className="flex justify-end border-t border-border px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-9 cursor-pointer rounded-md border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-secondary"
          >
            Tutup
          </Button>
        </div>
      </div>
    </div>
  )
}
